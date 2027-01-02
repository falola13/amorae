package photos

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/cloudinary/cloudinary-go/v2"
	cldapi "github.com/cloudinary/cloudinary-go/v2/api"
	"github.com/cloudinary/cloudinary-go/v2/api/admin"
)

// This file is for pictures whose address must never reach a browser. The
// signed URLs above do not expire, so anything that has to stay secret until
// its hour is read here, on the server, and streamed to whoever may see it.

// ErrMissing is Find's answer for a file that is not there.
var ErrMissing = errors.New("photos: no such file")

// File is what Cloudinary says about a file it holds.
type File struct {
	Version int64
	Format  string
	Bytes   int64
	Width   int
	Height  int
}

// OnceTicket is Ticket for a file that may never be replaced: a second upload
// to the same name is refused, and so is anything that is not a photograph.
func (s *Store) OnceTicket(publicID string, at time.Time) (Ticket, error) {
	return s.sign(map[string]string{
		"public_id":       publicID,
		"timestamp":       strconv.FormatInt(at.Unix(), 10),
		"type":            "authenticated",
		"overwrite":       "false",
		"unique_filename": "false",
		"allowed_formats": "jpg,png,webp",
	})
}

// Find asks Cloudinary what it holds at a name, rather than believing the
// browser that says it put something there.
func (s *Store) Find(ctx context.Context, publicID string) (File, error) {
	if s == nil {
		return File{}, ErrNotConfigured
	}
	cld, err := cloudinary.NewFromParams(s.cloudName, s.apiKey, s.apiSecret)
	if err != nil {
		return File{}, fmt.Errorf("configuring a lookup: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, readTimeout)
	defer cancel()
	res, err := cld.Admin.Asset(ctx, admin.AssetParams{
		AssetType: cldapi.Image, DeliveryType: cldapi.Authenticated, PublicID: publicID,
	})
	if err != nil {
		return File{}, fmt.Errorf("looking up a photo: %w", err)
	}
	// The SDK returns refusals in the body, not as an error.
	if m := res.Error.Message; m != "" {
		if strings.Contains(strings.ToLower(m), "not found") {
			return File{}, ErrMissing
		}
		return File{}, fmt.Errorf("looking up a photo: %s", m)
	}
	if res.PublicID != publicID || res.Type != string(cldapi.Authenticated) {
		return File{}, ErrMissing
	}
	return File{Version: int64(res.Version), Format: res.Format, Bytes: int64(res.Bytes), Width: res.Width, Height: res.Height}, nil
}

const readTimeout = 8 * time.Second

// Redirects are refused: the address is ours, and so is where it may lead.
var reader = &http.Client{Timeout: readTimeout, CheckRedirect: func(*http.Request, []*http.Request) error {
	return errors.New("photos: unexpected redirect")
}}

// Read streams a picture at most width wide. Re-encoded to WebP on the way,
// which also drops the EXIF and GPS a camera writes. The caller closes it.
func (s *Store) Read(ctx context.Context, publicID string, version int64, width int) (body io.ReadCloser, mime string, size int64, err error) {
	address, err := s.deliver(publicID, version, fmt.Sprintf("c_limit,w_%d,f_webp,q_auto", width))
	if err != nil {
		return nil, "", 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, "", 0, errors.New("photos: building the request")
	}
	resp, err := reader.Do(req)
	if err != nil {
		// A url.Error prints the address, and the address is the secret.
		var at *url.Error
		if errors.As(err, &at) {
			err = at.Err
		}
		return nil, "", 0, fmt.Errorf("reading a photo: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		_ = resp.Body.Close()
		return nil, "", 0, fmt.Errorf("reading a photo: HTTP %d", resp.StatusCode)
	}
	return resp.Body, resp.Header.Get("Content-Type"), resp.ContentLength, nil
}
