package studio

import (
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"time"

	"github.com/google/uuid"
)

const (
	AssetPending = "pending"
	AssetReady   = "ready"

	// pendingFor is how long an upload may take before its place is given up.
	pendingFor = 24 * time.Hour
)

// Asset is one photograph. Key never leaves the server.
type Asset struct {
	ID        uuid.UUID
	State     string
	Key       string
	Version   int64
	MIME      string
	Bytes     int64
	Width     int
	Height    int
	CreatedAt time.Time
}

// UploadTicket lets the browser put one file at one address, once.
type UploadTicket struct {
	UploadURL string            `json:"upload_url"`
	Fields    map[string]string `json:"fields"`
}

// StoredFile is what the image provider says about a file it holds.
type StoredFile struct {
	Version int64
	Format  string
	Bytes   int64
	Width   int
	Height  int
}

// Media is a private picture, ready to be copied to whoever may see it.
type Media struct {
	Body io.ReadCloser
	MIME string
	// -1 when the provider does not say.
	Bytes int64
}

// ErrFileMissing is a Storage's answer for a file that is not there.
var ErrFileMissing = errors.New("studio: no such file")

// Storage is the image provider. Files are private: Open is the only way to
// read one, and it runs on the server.
type Storage interface {
	// Ticket signs one upload to key, which it must refuse to overwrite.
	Ticket(key string, at time.Time) (UploadTicket, error)
	// Lookup asks the provider itself what arrived.
	Lookup(ctx context.Context, key string) (StoredFile, error)
	Open(ctx context.Context, key string, version int64, width int) (Media, error)
	Destroy(ctx context.Context, key string) error
}

var (
	imageTypes   = []string{"image/jpeg", "image/png", "image/webp"}
	imageFormats = []string{"jpg", "jpeg", "png", "webp"}
	// Widths are fixed so nobody can make the provider render a size per pixel.
	mediaWidths = []int{480, 1200, 2000}
)

const defaultMediaWidth = 1200

// Reserve takes a place for one upload before any file moves.
func (s *Service) Reserve(ctx context.Context, userID, id uuid.UUID, mime string, bytes int64) (Asset, UploadTicket, error) {
	if err := s.canEdit(); err != nil {
		return Asset{}, UploadTicket{}, err
	}
	if s.storage == nil {
		return Asset{}, UploadTicket{}, ErrMediaUnavailable
	}
	if !slices.Contains(imageTypes, mime) || bytes <= 0 {
		return Asset{}, UploadTicket{}, ErrAssetRejected
	}
	if bytes > int64(s.registry.Limits.ImageBytes) {
		return Asset{}, UploadTicket{}, ErrAssetTooLarge
	}
	now := s.now()
	a := Asset{ID: uuid.New(), State: AssetPending, MIME: mime, Bytes: bytes, CreatedAt: now}
	err := s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		used, err := s.repo.MediaUse(ctx, userID, id, now.Add(-pendingFor))
		if err != nil {
			return err
		}
		l := s.registry.Limits
		if used.Pending >= l.PendingImages || used.Pending+used.Ready >= l.Images || used.UserBytes+bytes > int64(l.UserImageBytes) {
			return ErrQuota
		}
		a.Key = fmt.Sprintf("amorae/%s/studio/%s/%s", e.CoupleID, e.ID, a.ID)
		return s.repo.AddAsset(ctx, e.ID, userID, a)
	})
	if err != nil {
		return Asset{}, UploadTicket{}, err
	}
	ticket, err := s.storage.Ticket(a.Key, now)
	if err != nil {
		return Asset{}, UploadTicket{}, fmt.Errorf("signing a studio upload: %w", err)
	}
	return a, ticket, nil
}

// Confirm marks an upload ready on the provider's word, never the browser's.
func (s *Service) Confirm(ctx context.Context, userID, id, assetID uuid.UUID) (Asset, error) {
	if err := s.canEdit(); err != nil {
		return Asset{}, err
	}
	a, err := s.ownAsset(ctx, userID, id, assetID)
	if err != nil || a.State == AssetReady {
		return a, err
	}
	if s.storage == nil {
		return Asset{}, ErrMediaUnavailable
	}
	file, err := s.storage.Lookup(ctx, a.Key)
	if errors.Is(err, ErrFileMissing) {
		return Asset{}, ErrAssetNotReady
	}
	if err != nil {
		s.log.ErrorContext(ctx, "checking a studio upload", "error", err)
		return Asset{}, ErrMediaUnavailable
	}
	good := slices.Contains(imageFormats, file.Format) && file.Width > 0 && file.Height > 0 &&
		// Never more than was counted against their allowance.
		file.Bytes > 0 && file.Bytes <= a.Bytes
	err = s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		if !good {
			return s.repo.DeleteAsset(ctx, e.ID, assetID)
		}
		a, err = s.repo.ReadyAsset(ctx, e.ID, assetID, file, s.now())
		return err
	})
	if err != nil {
		return Asset{}, err
	}
	if !good {
		return Asset{}, ErrAssetRejected
	}
	return a, nil
}

func (s *Service) Assets(ctx context.Context, userID, id uuid.UUID) ([]Asset, error) {
	e, err := s.own(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	return s.repo.Assets(ctx, e.ID)
}

func (s *Service) ownAsset(ctx context.Context, userID, id, assetID uuid.UUID) (Asset, error) {
	all, err := s.Assets(ctx, userID, id)
	if err != nil {
		return Asset{}, err
	}
	for _, a := range all {
		if a.ID == assetID {
			return a, nil
		}
	}
	return Asset{}, ErrNotFound
}

func (s *Service) DeleteAsset(ctx context.Context, userID, id, assetID uuid.UUID) error {
	if err := s.canEdit(); err != nil {
		return err
	}
	return s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		used, err := s.repo.AssetInUse(ctx, e.ID, assetID)
		if err != nil {
			return err
		}
		if used {
			return ErrAssetReferenced
		}
		return s.repo.DeleteAsset(ctx, e.ID, assetID)
	})
}

// OpenMedia streams a photograph to its creator, or to the recipient once a
// chapter that shows it has opened. Checked on every read.
func (s *Service) OpenMedia(ctx context.Context, userID, id, assetID uuid.UUID, width int) (Media, error) {
	space, err := s.space(ctx, userID)
	if err != nil {
		return Media{}, err
	}
	if width == 0 {
		width = defaultMediaWidth
	}
	if !slices.Contains(mediaWidths, width) {
		return Media{}, ErrNotFound
	}
	a, err := s.repo.VisibleAsset(ctx, space, userID, id, assetID, s.now())
	if err != nil {
		return Media{}, err
	}
	if s.storage == nil {
		return Media{}, ErrMediaUnavailable
	}
	m, err := s.storage.Open(ctx, a.Key, a.Version, width)
	if err != nil {
		s.log.ErrorContext(ctx, "reading a studio photo", "error", err)
		return Media{}, ErrMediaUnavailable
	}
	if !slices.Contains(imageTypes, m.MIME) || m.Bytes > int64(s.registry.Limits.ImageBytes) {
		_ = m.Body.Close()
		return Media{}, ErrMediaUnavailable
	}
	return m, nil
}

const (
	cleanupBatch = 10
	cleanupLease = 10 * time.Minute
	cleanupEvery = 6 * time.Hour
)

// Cleanup is the worker's chore: give up uploads that never finished, and
// delete files nothing shows any more.
type Cleanup struct {
	repo    CleanupRepository
	storage Storage
	metrics Metrics
}

// CleanupRepository is the little of the store the chore may touch.
type CleanupRepository interface {
	ExpirePending(ctx context.Context, before time.Time) error
	// ClaimDeletions hands out files nobody else is deleting until lease.
	ClaimDeletions(ctx context.Context, now, lease time.Time, limit int) ([]Deletion, error)
	DeletionDone(ctx context.Context, key string) error
	DeletionFailed(ctx context.Context, key, reason string, next time.Time) error
	NextDeletion(ctx context.Context) (*time.Time, error)
}

type Deletion struct {
	Key      string
	Attempts int
	// A duplicate still shows this file, so only the ledger entry goes.
	StillUsed bool
}

func NewCleanup(repo CleanupRepository, storage Storage, metrics Metrics) *Cleanup {
	return &Cleanup{repo: repo, storage: storage, metrics: metrics}
}

func (c *Cleanup) Run(ctx context.Context, now time.Time) (time.Time, error) {
	later := now.Add(cleanupEvery)
	if err := c.repo.ExpirePending(ctx, now.Add(-pendingFor)); err != nil {
		return later, err
	}
	if c.storage == nil {
		return later, nil
	}
	claimed, err := c.repo.ClaimDeletions(ctx, now, now.Add(cleanupLease), cleanupBatch)
	if err != nil {
		return later, err
	}
	for _, d := range claimed {
		if !d.StillUsed {
			if err := c.storage.Destroy(ctx, d.Key); err != nil {
				c.metrics.StudioCleanupFailed()
				wait := min(time.Hour<<min(d.Attempts, 6), 48*time.Hour)
				if err := c.repo.DeletionFailed(ctx, d.Key, "provider_error", now.Add(wait)); err != nil {
					return later, err
				}
				continue
			}
		}
		if err := c.repo.DeletionDone(ctx, d.Key); err != nil {
			return later, err
		}
	}
	next, err := c.repo.NextDeletion(ctx)
	if err != nil || next == nil || next.After(later) {
		return later, err
	}
	return *next, nil
}
