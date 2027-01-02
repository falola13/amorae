package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"strconv"
	"time"
)

// post sends one request and returns the whole reply, or a classified Error.
func post(ctx context.Context, client *http.Client, url, contentType string, header http.Header, body io.Reader) ([]byte, string, error) {
	res, err := open(ctx, client, url, contentType, header, body)
	if err != nil {
		return nil, "", err
	}
	defer func() { _ = res.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxReply))
	if err != nil {
		return nil, "", network(ctx, err)
	}
	return raw, res.Header.Get("Content-Type"), nil
}

func open(ctx context.Context, client *http.Client, url, contentType string, header http.Header, body io.Reader) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, body)
	if err != nil {
		return nil, &Error{Fault: Unfit}
	}
	req.Header = header.Clone()
	req.Header.Set("Content-Type", contentType)
	res, err := client.Do(req)
	if err != nil {
		return nil, network(ctx, err)
	}
	if res.StatusCode == http.StatusOK {
		return res, nil
	}
	defer func() { _ = res.Body.Close() }()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	return nil, status(res, raw)
}

func postJSON(ctx context.Context, client *http.Client, url string, header http.Header, body any) ([]byte, string, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, "", &Error{Fault: Unfit}
	}
	return post(ctx, client, url, "application/json", header, bytes.NewReader(raw))
}

// network is a request with no answer. The cause is dropped: Go's own error
// quotes the address, and the kind is all anyone acts on.
func network(ctx context.Context, err error) error {
	var timeout net.Error
	switch {
	case errors.Is(ctx.Err(), context.Canceled):
		return context.Canceled
	case ctx.Err() != nil, errors.As(err, &timeout) && timeout.Timeout():
		return &Error{Fault: Slow}
	}
	return &Error{Fault: Down}
}

// cloudflareSpent is its code for the day's free neurons being gone.
const cloudflareSpent = 3036

func status(res *http.Response, raw []byte) error {
	e := &Error{Status: res.StatusCode}
	switch {
	case res.StatusCode == http.StatusTooManyRequests:
		e.Fault = Busy
		var body struct {
			Errors []struct {
				Code int `json:"code"`
			} `json:"errors"`
		}
		if json.Unmarshal(raw, &body) == nil {
			for _, x := range body.Errors {
				if x.Code == cloudflareSpent {
					e.Fault = Spent
				}
			}
		}
		if s, err := strconv.ParseFloat(res.Header.Get("Retry-After"), 64); err == nil && s > 0 {
			e.RetryAfter = time.Duration(s * float64(time.Second))
		}
	case res.StatusCode == http.StatusPaymentRequired:
		e.Fault = Spent
	case res.StatusCode == http.StatusUnauthorized, res.StatusCode == http.StatusForbidden:
		e.Fault = Denied
	case res.StatusCode >= 500:
		e.Fault = Down
	default:
		e.Fault = Unfit
	}
	return e
}

func bearer(key string) http.Header {
	h := http.Header{}
	if key != "" {
		h.Set("Authorization", "Bearer "+key)
	}
	return h
}
