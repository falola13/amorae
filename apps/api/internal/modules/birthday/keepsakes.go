package birthday

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/photos"
)

// Two things either end of the day: the photographs the partner puts in the
// opening, and the wish the birthday person makes to close it.

const (
	// MaxPhotos is as many as the opening has music for (score-long.m4a
	// in apps/web/public/occasion).
	MaxPhotos = 24
	// photoWidth is ample for a print on a phone, and quick to arrive.
	photoWidth = 1200

	// maxCaptionRunes is what fits under a print on a phone, in two lines.
	maxCaptionRunes = 60

	maxWishRunes = 600
	// wishGrace is how far past midnight the day still counts for a wish: a
	// candle lit at five to twelve goes out, and is written about, after it.
	wishGrace = 3 * time.Hour
)

var (
	ErrPhotoNotFound = apperr.NotFound("not_found", "We couldn’t find that photo.")
	ErrNoPhotos      = apperr.Invalid("photos_unavailable", "Photos aren’t set up on this server yet.")

	errPhotoLimit = apperr.Conflict("limit_reached", fmt.Sprintf("That’s all %d photos the opening can hold.", MaxPhotos))
	errNotToday   = apperr.Conflict("not_today", "A wish is made on the day itself.")
)

// Photo is one photograph for one birthday's opening.
type Photo struct {
	ID          uuid.UUID
	CoupleID    uuid.UUID
	AuthorID    uuid.UUID
	RecipientID uuid.UUID
	Birthday    time.Time
	// Empty until the upload has finished.
	PhotoID string
	// A few words under it. Most have none.
	Caption string
	// The one the opening ends on. At most one of a birthday's.
	Closing   bool
	UpdatedAt time.Time
}

// Wish is made once a birthday. Text may be empty: made, and not told.
type Wish struct {
	Birthday  time.Time
	Text      string
	CreatedAt time.Time
}

// Pictures is nil when Cloudinary isn't configured.
type Pictures interface {
	Ticket(publicID string, at time.Time) (photos.Ticket, error)
	Sized(publicID string, version int64, width int) (string, error)
	Destroy(ctx context.Context, publicID string) error
}

// PhotoURL is generated per request. Whoever asks has already been let see
// the photo: a sealed one never leaves the service.
func (s *Service) PhotoURL(p Photo) string {
	if s.pictures == nil || p.PhotoID == "" {
		return ""
	}
	url, err := s.pictures.Sized(p.PhotoID, p.UpdatedAt.Unix(), photoWidth)
	if err != nil {
		return ""
	}
	return url
}

// AddPhoto makes room for one photograph and permits its upload. It is in
// nobody's view until AttachPhoto says the upload finished.
func (s *Service) AddPhoto(ctx context.Context, userID uuid.UUID) (Photo, photos.Ticket, error) {
	if s.pictures == nil {
		return Photo{}, photos.Ticket{}, ErrNoPhotos
	}
	h, o, err := s.writing(ctx, userID)
	if err != nil {
		return Photo{}, photos.Ticket{}, err
	}
	have, err := s.photosBy(ctx, h, userID, o)
	if err != nil {
		return Photo{}, photos.Ticket{}, err
	}
	if len(have) >= MaxPhotos {
		return Photo{}, photos.Ticket{}, errPhotoLimit
	}
	now := s.now()
	p, err := s.repo.AddPhoto(ctx, Photo{
		CoupleID: h.coupleID, AuthorID: userID, RecipientID: h.partner.ID, Birthday: o.On,
	}, now)
	if err != nil {
		return Photo{}, photos.Ticket{}, err
	}
	ticket, err := s.pictures.Ticket(photos.BirthdayPublicID(h.coupleID, p.ID), now)
	if err != nil {
		return Photo{}, photos.Ticket{}, err
	}
	return p, ticket, nil
}

// AttachPhoto takes no name from the request: a ticket could only have
// written to the one derived here.
func (s *Service) AttachPhoto(ctx context.Context, userID, id uuid.UUID) (Photo, error) {
	p, err := s.ownPhoto(ctx, userID, id)
	if err != nil {
		return Photo{}, err
	}
	return s.repo.AttachPhoto(ctx, p.ID, photos.BirthdayPublicID(p.CoupleID, p.ID), s.now())
}

// RemovePhoto deletes the file first: the row is the only record of it.
func (s *Service) RemovePhoto(ctx context.Context, userID, id uuid.UUID) error {
	p, err := s.ownPhoto(ctx, userID, id)
	if err != nil {
		return err
	}
	if s.pictures != nil && p.PhotoID != "" {
		if err := s.pictures.Destroy(ctx, p.PhotoID); err != nil {
			return err
		}
	}
	return s.repo.RemovePhoto(ctx, p.ID)
}

// CaptionPhoto writes under a photograph, or with no words wipes it clean.
// It is one line: whatever breaks it had are closed up.
func (s *Service) CaptionPhoto(ctx context.Context, userID, id uuid.UUID, text string) (Photo, error) {
	text = strings.Join(strings.Fields(text), " ")
	if utf8.RuneCountInString(text) > maxCaptionRunes {
		return Photo{}, apperr.Validation(map[string]string{
			"text": fmt.Sprintf("Keep it to %d characters, so it fits under the photo.", maxCaptionRunes),
		})
	}
	p, err := s.ownPhoto(ctx, userID, id)
	if err != nil {
		return Photo{}, err
	}
	return s.repo.CaptionPhoto(ctx, p.ID, text)
}

// ClosePhoto makes this the photograph the opening ends on, in place of
// whichever was, or with closing false leaves the order as they were chosen.
func (s *Service) ClosePhoto(ctx context.Context, userID, id uuid.UUID, closing bool) (Photo, error) {
	p, err := s.ownPhoto(ctx, userID, id)
	if err != nil {
		return Photo{}, err
	}
	if err := s.repo.ClosePhoto(ctx, p, closing); err != nil {
		return Photo{}, err
	}
	p.Closing = closing
	return p, nil
}

func (s *Service) ownPhoto(ctx context.Context, userID, id uuid.UUID) (Photo, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return Photo{}, err
	}
	p, err := s.repo.Photo(ctx, h.coupleID, id)
	if err != nil {
		return Photo{}, err
	}
	// Someone else's is answered like one that isn't there.
	if p.AuthorID != userID {
		return Photo{}, ErrPhotoNotFound
	}
	return p, nil
}

func (s *Service) photosBy(ctx context.Context, h household, authorID uuid.UUID, o Occasion) ([]Photo, error) {
	all, err := s.repo.Photos(ctx, h.coupleID, h.partner.ID, o.On)
	if err != nil {
		return nil, err
	}
	out := []Photo{}
	for _, p := range all {
		if p.AuthorID == authorID {
			out = append(out, p)
		}
	}
	return out, nil
}

// MakeWish keeps the wish for today's birthday. The candle goes out before
// anything is written, so a wish may be made without words and given them
// later that night. Once it has them they stand: a second try gets them back.
func (s *Service) MakeWish(ctx context.Context, userID uuid.UUID, text string) (Wish, error) {
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) > maxWishRunes {
		return Wish{}, apperr.Validation(map[string]string{
			"text": fmt.Sprintf("Keep it under %d characters.", maxWishRunes),
		})
	}
	h, err := s.household(ctx, userID)
	if err != nil {
		return Wish{}, err
	}
	if h.me == nil {
		return Wish{}, errNotToday
	}
	today := anniversary.LocalToday(s.now().Add(-wishGrace), h.zone.String())
	o, ok := Next(*h.me, today)
	if !ok || o.DaysUntil != 0 {
		o, ok = Next(*h.me, h.today)
	}
	if !ok || o.DaysUntil != 0 {
		return Wish{}, errNotToday
	}
	return s.repo.MakeWish(ctx, userID, Wish{Birthday: o.On, Text: text}, s.now())
}
