package ai

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
)

// cloudflare is Workers AI over REST. Its text and embeddings speak OpenAI's
// shape; pictures and sound have one of their own.
type cloudflare struct {
	*openAI
	run string
}

func newCloudflare(base, token string, client *http.Client) Provider {
	return &cloudflare{openAI: &openAI{base: base + "/v1", key: token, client: client}, run: base + "/run/"}
}

func (p *cloudflare) Do(ctx context.Context, m Model, req Request) (Result, error) {
	var body map[string]any
	switch req.Capability {
	case DrawImage:
		body = map[string]any{"prompt": req.Text, "steps": 4}
	case Speak:
		body = map[string]any{"text": req.Text, "speaker": voice(m, req)}
	case Transcribe:
		if req.Audio == nil {
			return Result{}, &Error{Fault: Unfit}
		}
		body = map[string]any{"audio": base64.StdEncoding.EncodeToString(req.Audio.Data)}
	default:
		return p.openAI.Do(ctx, m, req)
	}
	raw, kind, err := postJSON(ctx, p.client, p.run+m.ID, bearer(p.key), body)
	if err != nil {
		return Result{}, err
	}
	bad := &Error{Fault: Unfit, Status: http.StatusOK}
	if req.Capability == Speak && !strings.HasPrefix(kind, "application/json") {
		return sound(raw)
	}
	var out struct {
		Success bool `json:"success"`
		Result  struct {
			Image string  `json:"image"`
			Audio string  `json:"audio"`
			Text  *string `json:"text"`
		} `json:"result"`
	}
	if json.Unmarshal(raw, &out) != nil || !out.Success {
		return Result{}, bad
	}
	switch req.Capability {
	case Speak:
		data, err := base64.StdEncoding.DecodeString(out.Result.Audio)
		if err != nil {
			return Result{}, bad
		}
		return sound(data)
	case DrawImage:
		data, err := base64.StdEncoding.DecodeString(out.Result.Image)
		mime := http.DetectContentType(data)
		if err != nil || !strings.HasPrefix(mime, "image/") {
			return Result{}, bad
		}
		return Result{File: &Blob{MIME: mime, Data: data}}, nil
	}
	if out.Result.Text == nil {
		return Result{}, bad
	}
	return Result{Text: strings.TrimSpace(*out.Result.Text)}, nil
}
