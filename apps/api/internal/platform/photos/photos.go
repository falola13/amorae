// Package photos holds the pictures attached to memories.
//
// The browser uploads straight to Cloudinary rather than through this API.
// A 10MB photo travelling through a free container host — to be forwarded
// somewhere else — is bandwidth and memory spent to no purpose, on the tier
// least able to spare either. So the API's whole job here is to say, in a
// form Cloudinary will believe, "this person may put one file, at exactly
// this name, for the next hour".
//
// The name is not negotiable and never comes from the request. The server
// derives it from the couple and the memory, so a signed ticket can only
// ever write to that memory's own photo — there is no field for a client to
// point somewhere else.
package photos

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"time"

	"github.com/cloudinary/cloudinary-go/v2"
	cldapi "github.com/cloudinary/cloudinary-go/v2/api"
	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/cloudinary/cloudinary-go/v2/asset"
	"github.com/cloudinary/cloudinary-go/v2/config"
	"github.com/google/uuid"
)

// ErrNotConfigured is what every call answers when there are no credentials.
// Photos are the one feature that needs an account somewhere else, so the
// app runs without them rather than refusing to start.
var ErrNotConfigured = errors.New("photos: Cloudinary is not configured")

// Ticket is everything the browser needs to upload one file, and nothing more.
//
// Fields is the form exactly as Cloudinary must receive it, so the browser
// appends the file and sends what it was given. It is deliberately not a set
// of named values for the client to reassemble: the signature covers a
// precise list, and a client rebuilding that list is a client that can get it
// subtly wrong — for which Cloudinary's only answer is "Invalid Signature".
type Ticket struct {
	UploadURL string            `json:"upload_url"`
	Fields    map[string]string `json:"fields"`
}

type Store struct {
	cloudName string
	apiKey    string
	apiSecret string
}

// New returns nil when Cloudinary is not configured, and every caller checks.
func New(cloudName, apiKey, apiSecret string) *Store {
	if cloudName == "" || apiKey == "" || apiSecret == "" {
		return nil
	}
	return &Store{cloudName: cloudName, apiKey: apiKey, apiSecret: apiSecret}
}

// PublicID is where a memory's photo lives, derived and never supplied.
//
// Scoped by couple so one couple's id can never address another's, and by
// memory so re-uploading replaces the picture rather than accumulating
// pictures nobody can see.
func PublicID(coupleID, memoryID uuid.UUID) string {
	return fmt.Sprintf("amorae/%s/memories/%s", coupleID, memoryID)
}

// BirthdayPublicID is where a photograph for a birthday's opening lives.
func BirthdayPublicID(coupleID, photoID uuid.UUID) string {
	return fmt.Sprintf("amorae/%s/birthdays/%s", coupleID, photoID)
}

// Ticket signs permission to upload one file to one name.
//
// Cloudinary's rule: sign every parameter that will be sent except file,
// cloud_name, resource_type and api_key. The SDK does the sorting, encoding
// and hashing, because that is exactly the sort of detail that is wrong in a
// way nothing fails loudly about.
func (s *Store) Ticket(publicID string, at time.Time) (Ticket, error) {
	// Signed: everything that will be sent except file, cloud_name,
	// resource_type and api_key, which Cloudinary never signs.
	return s.sign(map[string]string{
		"public_id": publicID,
		"timestamp": strconv.FormatInt(at.Unix(), 10),
		// Not readable from a guessed URL; delivery needs the signature that
		// URL below produces.
		"type": "authenticated",
		// Replace rather than add: a second upload to the same memory is a
		// correction, not a collection.
		"overwrite":       "true",
		"invalidate":      "true",
		"unique_filename": "false",
	})
}

func (s *Store) sign(signed map[string]string) (Ticket, error) {
	if s == nil {
		return Ticket{}, ErrNotConfigured
	}
	params := url.Values{}
	for k, v := range signed {
		params.Set(k, v)
	}
	// SignParameters is the SDK's own default: SHA-1, sorted, the secret
	// appended. Their algorithm rather than a reading of their documentation.
	sig, err := cldapi.SignParameters(params, s.apiSecret)
	if err != nil {
		return Ticket{}, fmt.Errorf("signing upload: %w", err)
	}

	fields := make(map[string]string, len(signed)+2)
	for k, v := range signed {
		fields[k] = v
	}
	fields["api_key"] = s.apiKey
	fields["signature"] = sig

	return Ticket{
		UploadURL: fmt.Sprintf("https://api.cloudinary.com/v1_1/%s/image/upload", s.cloudName),
		Fields:    fields,
	}, nil
}

// Destroy deletes a picture from Cloudinary. A file that has already gone is
// not an error, so an interrupted removal can be retried.
func (s *Store) Destroy(ctx context.Context, publicID string) error {
	if s == nil {
		return ErrNotConfigured
	}
	cld, err := cloudinary.NewFromParams(s.cloudName, s.apiKey, s.apiSecret)
	if err != nil {
		return fmt.Errorf("configuring deletion: %w", err)
	}
	res, err := cld.Upload.Destroy(ctx, uploader.DestroyParams{
		PublicID: publicID,
		// Part of which asset this names, so it must match the upload.
		Type: "authenticated",
		// Cloudinary drops cached CDN copies in its own time, not now.
		Invalidate: cldapi.Bool(true),
	})
	if err != nil {
		return fmt.Errorf("deleting photo: %w", err)
	}
	// The SDK returns refusals in the body, not as an error.
	if res.Error.Message != "" {
		return fmt.Errorf("deleting photo: %s", res.Error.Message)
	}
	if res.Result != "ok" && res.Result != "not found" {
		return fmt.Errorf("deleting photo: %s", res.Result)
	}
	return nil
}

// URL is a delivery address for an authenticated asset, at a given version.
//
// Authenticated assets cannot be fetched by guessing a URL: the path carries
// a signature over the transformation and the name. This app hands one out
// only to a signed-in member of the couple the memory belongs to.
//
// Q-06 asked for short-lived signed URLs. These are signed but do not expire
// — expiring tokens are not part of Cloudinary's free plan — so the honest
// description is an unguessable address given only to the two people who may
// see it. Worth revisiting if this ever leaves the two of them.
//
// f_auto and q_auto re-encode on delivery, which also drops whatever EXIF and
// GPS the camera wrote into the original (Q-06 again).
func (s *Store) URL(publicID string, version int64) (string, error) {
	return s.deliver(publicID, version, "f_auto,q_auto")
}

// Sized is URL, no wider than width: for a photograph that has to arrive on
// time rather than be looked at closely.
func (s *Store) Sized(publicID string, version int64, width int) (string, error) {
	return s.deliver(publicID, version, fmt.Sprintf("c_limit,w_%d,f_auto,q_auto", width))
}

func (s *Store) deliver(publicID string, version int64, transformation string) (string, error) {
	if s == nil {
		return "", ErrNotConfigured
	}
	conf, err := config.NewFromParams(s.cloudName, s.apiKey, s.apiSecret)
	if err != nil {
		return "", fmt.Errorf("configuring delivery: %w", err)
	}
	conf.URL.SignURL = true

	img, err := asset.Image(publicID, conf)
	if err != nil {
		return "", fmt.Errorf("building photo url: %w", err)
	}
	img.DeliveryType = cldapi.Authenticated
	img.Transformation = transformation
	// Every photo for a memory shares one name, so without this the CDN keeps
	// serving the picture before it. Not covered by the signature.
	img.Version = int(version)

	out, err := img.String()
	if err != nil {
		return "", fmt.Errorf("building photo url: %w", err)
	}
	return out, nil
}
