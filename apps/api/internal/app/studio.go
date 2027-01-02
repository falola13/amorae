package app

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/couples"
	"github.com/falola13/amorae/apps/api/internal/modules/events"
	"github.com/falola13/amorae/apps/api/internal/modules/studio"
	"github.com/falola13/amorae/apps/api/internal/modules/user"
	"github.com/falola13/amorae/apps/api/internal/platform/photos"
)

// The adapters Studio is given. It imports none of these packages itself.

type studioCouples struct {
	couples *couples.Service
}

func (a studioCouples) Space(ctx context.Context, userID uuid.UUID) (studio.Space, error) {
	mine, err := a.couples.GetMine(ctx, userID)
	if err != nil {
		return studio.Space{}, err
	}
	out := studio.Space{CoupleID: mine.Couple.ID, Timezone: mine.Couple.Timezone}
	if out.Timezone == "" {
		out.Timezone = user.DefaultTimezone
	}
	for _, m := range mine.Members {
		if m.ID != userID {
			out.PartnerID = m.ID
		}
	}
	return out, nil
}

// studioEvents reads an event's date and nothing else of it. Who may read the
// event is the events service's own rule.
type studioEvents struct {
	events  *events.Service
	couples studioCouples
}

func (a studioEvents) ReadAnchor(ctx context.Context, viewerID, eventID uuid.UUID) (studio.Anchor, error) {
	e, err := a.events.Get(ctx, viewerID, eventID)
	if err != nil {
		return studio.Anchor{}, err
	}
	space, err := a.couples.Space(ctx, viewerID)
	if err != nil {
		return studio.Anchor{}, err
	}
	return studio.Anchor{Date: e.Date.Format(time.DateOnly), StartTime: e.StartTime, Timezone: space.Timezone}, nil
}

type studioStorage struct {
	store *photos.Store
}

// StudioStorage is Cloudinary as Studio sees it, or nil without an account.
// The worker builds one too, to delete what nothing shows any more.
func StudioStorage(store *photos.Store) studio.Storage {
	if store == nil {
		return nil
	}
	return studioStorage{store}
}

func (a studioStorage) Ticket(key string, at time.Time) (studio.UploadTicket, error) {
	t, err := a.store.OnceTicket(key, at)
	return studio.UploadTicket{UploadURL: t.UploadURL, Fields: t.Fields}, err
}

func (a studioStorage) Lookup(ctx context.Context, key string) (studio.StoredFile, error) {
	f, err := a.store.Find(ctx, key)
	if errors.Is(err, photos.ErrMissing) {
		return studio.StoredFile{}, studio.ErrFileMissing
	}
	return studio.StoredFile(f), err
}

func (a studioStorage) Open(ctx context.Context, key string, version int64, width int) (studio.Media, error) {
	body, mime, size, err := a.store.Read(ctx, key, version, width)
	return studio.Media{Body: body, MIME: mime, Bytes: size}, err
}

func (a studioStorage) Destroy(ctx context.Context, key string) error {
	return a.store.Destroy(ctx, key)
}
