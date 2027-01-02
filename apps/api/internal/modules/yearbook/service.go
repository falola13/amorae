package yearbook

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
)

// Repository is what this service needs of storage. Every range is from
// `from` up to, not including, `to`, on the couple's own calendar.
type Repository interface {
	Timezone(ctx context.Context, coupleID uuid.UUID) (string, error)
	Years(ctx context.Context, coupleID uuid.UUID) ([]int, error)
	Months(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Month, error)
	Counts(ctx context.Context, coupleID uuid.UUID, from, to, today time.Time) (Counts, error)
	First(ctx context.Context, coupleID uuid.UUID, from, to, today time.Time) (*First, error)
	Questions(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Question, error)
	Notes(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Note, error)
	Journal(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Entry, error)
	Answered(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Answered, error)
	Photos(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Photo, error)
	Kept(ctx context.Context, coupleID uuid.UUID, year int) (*Kept, error)
	Keep(ctx context.Context, coupleID uuid.UUID, year int, k Kept, at time.Time) (Kept, error)
}

type Couples interface {
	CoupleFor(ctx context.Context, userID uuid.UUID) (uuid.UUID, error)
}

// Pictures resolves a stored photo id to an address no wider than asked.
type Pictures interface {
	Sized(publicID string, version int64, width int) (string, error)
}

// A phone held upright, at twice its points. Wide enough to look at, small
// enough to arrive while the story is playing.
const photoWidth = 1080

type Service struct {
	repo    Repository
	couples Couples
	// nil when Cloudinary isn't configured.
	pictures Pictures
	// nil when no model is configured: the rules choose.
	model   Model
	allowed ai.Permission
	now     func() time.Time
	log     *slog.Logger
}

func NewService(repo Repository, couples Couples, pictures Pictures, model Model, allowed ai.Permission, now func() time.Time, log *slog.Logger) *Service {
	return &Service{repo: repo, couples: couples, pictures: pictures, model: model, allowed: allowed, now: now, log: log}
}

type home struct {
	coupleID uuid.UUID
	today    time.Time
	// Every open year, newest first.
	years []int
}

func (s *Service) home(ctx context.Context, userID uuid.UUID) (home, error) {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return home{}, err
	}
	timezone, err := s.repo.Timezone(ctx, coupleID)
	if err != nil {
		return home{}, err
	}
	h := home{coupleID: coupleID, today: anniversary.LocalToday(s.now(), timezone), years: []int{}}
	all, err := s.repo.Years(ctx, coupleID)
	if err != nil {
		return home{}, err
	}
	latest := Latest(h.today)
	for _, y := range all {
		if y <= latest {
			h.years = append(h.years, y)
		}
	}
	return h, nil
}

func day(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

// Years is every year this couple can open, newest first. Asking it costs
// nothing: no model is involved.
func (s *Service) Years(ctx context.Context, userID uuid.UUID) ([]Summary, error) {
	h, err := s.home(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]Summary, 0, len(h.years))
	for _, y := range h.years {
		out = append(out, Summary{Year: y, Over: h.today.After(day(y, time.December, 31))})
	}
	return out, nil
}

// Get is one year's book. It is the same for both of them.
func (s *Service) Get(ctx context.Context, userID uuid.UUID, year int) (Book, error) {
	h, err := s.home(ctx, userID)
	if err != nil {
		return Book{}, err
	}
	if !slices.Contains(h.years, year) {
		return Book{}, ErrNotOpen
	}
	from, to, last := day(year, time.January, 1), day(year+1, time.January, 1), day(year, time.December, 31)

	counts, err := s.repo.Counts(ctx, h.coupleID, from, to, h.today)
	if err != nil {
		return Book{}, err
	}
	if !counts.Any() {
		return Book{}, ErrNotOpen
	}
	b := Book{Year: year, Years: h.years, From: from, To: last, Over: h.today.After(last), Counts: counts}

	months, err := s.repo.Months(ctx, h.coupleID, from, to)
	if err != nil {
		return Book{}, err
	}
	b.Months = months
	for _, m := range months {
		b.Counts.Days += m.Days
	}
	if len(months) > 0 {
		b.Busiest = &months[0]
	}
	if b.First, err = s.repo.First(ctx, h.coupleID, from, to, h.today); err != nil {
		return Book{}, err
	}

	var c Candidates
	if c.Questions, err = s.repo.Questions(ctx, h.coupleID, from, to); err != nil {
		return Book{}, err
	}
	if c.Notes, err = s.repo.Notes(ctx, h.coupleID, from, to); err != nil {
		return Book{}, err
	}
	if c.Journal, err = s.repo.Journal(ctx, h.coupleID, from, to); err != nil {
		return Book{}, err
	}
	picked := Picked(c, s.picks(ctx, h, year, last, c))
	b.Questions, b.Notes, b.Journal = picked.Questions, picked.Notes, picked.Journal

	answered, err := s.repo.Answered(ctx, h.coupleID, from, to)
	if err != nil {
		return Book{}, err
	}
	b.Answered = Across(answered, ShownAnswered)

	photos, err := s.repo.Photos(ctx, h.coupleID, from, to)
	if err != nil {
		return Book{}, err
	}
	b.Photos = Across(photos, ShownPhotos)
	return b, nil
}

// picks is which lines the book shows: the stored ones while they stand,
// otherwise chosen now and kept. Nothing in here can fail the book: a model
// that is down or a pick that cannot be stored leaves the rules' choice.
func (s *Service) picks(ctx context.Context, h home, year int, last time.Time, c Candidates) Picks {
	model := s.model
	if model != nil {
		if err := s.allowed.Check(ctx, h.coupleID); err != nil {
			if !errors.Is(err, ai.ErrNotAgreed) {
				s.log.WarnContext(ctx, "could not tell whether the model may choose", "error", err)
			}
			model = nil
		}
	}
	kept, err := s.repo.Kept(ctx, h.coupleID, year)
	if err != nil {
		s.log.WarnContext(ctx, "the year's picks could not be read", "error", err)
	}
	if kept != nil && kept.Fresh(h.today, last, model != nil) {
		// Lines written since are let in by the rules; a line since deleted
		// is passed over when the picks are read.
		return Choose(c, kept.Picks)
	}

	var wanted Picks
	source := SourceRules
	if model != nil && !c.Empty() {
		if wanted, err = ask(ctx, model, c); err != nil {
			s.log.WarnContext(ctx, "the model did not choose the year's lines", "error", err)
			wanted = Picks{}
		} else {
			source = SourceModel
		}
	}
	chosen := Kept{Picks: Choose(c, wanted), Source: source, MadeOn: h.today}
	stands, err := s.repo.Keep(context.WithoutCancel(ctx), h.coupleID, year, chosen, s.now())
	if err != nil {
		s.log.WarnContext(ctx, "the year's picks could not be kept", "error", err)
		return chosen.Picks
	}
	return Choose(c, stands.Picks)
}

// PhotoURL is where a photograph is shown from, or "" when photos aren't
// configured on this server. Reaching a Photo at all already went through
// the couple's own query.
func (s *Service) PhotoURL(p Photo) string {
	if s.pictures == nil || p.PhotoID == "" {
		return ""
	}
	url, err := s.pictures.Sized(p.PhotoID, p.Version.Unix(), photoWidth)
	if err != nil {
		return ""
	}
	return url
}
