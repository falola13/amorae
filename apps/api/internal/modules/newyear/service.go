package newyear

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
)

type Repository interface {
	Timezone(ctx context.Context, coupleID uuid.UUID) (string, error)
	Letters(ctx context.Context, coupleID uuid.UUID) ([]Letter, error)
	Keep(ctx context.Context, l Letter, at time.Time) (Letter, error)
}

type Couples interface {
	CoupleFor(ctx context.Context, userID uuid.UUID) (uuid.UUID, error)
}

// Poker asks the notifications worker for a pass now, so the other partner
// hears a letter is waiting without waiting for the next cron tick.
type Poker interface{ Poke() }

type Service struct {
	repo    Repository
	couples Couples
	now     func() time.Time
	poker   Poker
}

func NewService(repo Repository, couples Couples, now func() time.Time, poker Poker) *Service {
	return &Service{repo: repo, couples: couples, now: now, poker: poker}
}

func (s *Service) today(ctx context.Context, userID uuid.UUID) (uuid.UUID, time.Time, error) {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	timezone, err := s.repo.Timezone(ctx, coupleID)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	return coupleID, anniversary.LocalToday(s.now(), timezone), nil
}

func (s *Service) Get(ctx context.Context, userID uuid.UUID) (View, error) {
	coupleID, today, err := s.today(ctx, userID)
	if err != nil {
		return View{}, err
	}
	letters, err := s.repo.Letters(ctx, coupleID)
	if err != nil {
		return View{}, err
	}
	var season *Season
	if current, ok := Current(today); ok {
		season = &current
	}
	return assemble(userID, season, today, letters), nil
}

// Write keeps this person's letter for the new year, or replaces it.
func (s *Service) Write(ctx context.Context, userID uuid.UUID, text string) (Letter, error) {
	// A letter is a letter: the anniversary's bounds are this one's too.
	clean, err := anniversary.ValidateLetter(text)
	if err != nil {
		return Letter{}, err
	}
	coupleID, today, err := s.today(ctx, userID)
	if err != nil {
		return Letter{}, err
	}
	season, ok := Current(today)
	if !ok {
		return Letter{}, ErrNotNow
	}
	l, err := s.repo.Keep(ctx, Letter{
		CoupleID: coupleID,
		AuthorID: userID,
		OpensOn:  season.OpensOn,
		Text:     clean,
	}, s.now())
	if err != nil {
		return Letter{}, err
	}
	// Only the first keeping is announced (notifications reads created_at),
	// so poking on a rewrite costs a pass and sends nothing.
	if s.poker != nil {
		s.poker.Poke()
	}
	return l, nil
}
