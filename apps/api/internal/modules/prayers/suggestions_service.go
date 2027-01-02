package prayers

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/ai"
)

// SuggestionRepository is what suggestions need of storage.
type SuggestionRepository interface {
	SpendSuggestion(ctx context.Context, coupleID uuid.UUID, day time.Time, limit int) (bool, error)
	RefundSuggestion(ctx context.Context, coupleID uuid.UUID, day time.Time) error
	SuggestionFacts(ctx context.Context, coupleID, asker uuid.UUID, today, weekStart, now time.Time) (SuggestionFacts, error)
}

// Suggestions drafts prayer points for the week from what the couple has
// shared. It writes nothing of its own: what comes back is only offered.
type Suggestions struct {
	repo    SuggestionRepository
	couples Couples
	// nil when there is no model: suggestions are then unavailable.
	model   Model
	allowed ai.Permission
	now     func() time.Time
	log     *slog.Logger
}

func NewSuggestions(repo SuggestionRepository, couples Couples, model Model, allowed ai.Permission, now func() time.Time, log *slog.Logger) *Suggestions {
	return &Suggestions{repo: repo, couples: couples, model: model, allowed: allowed, now: now, log: log}
}

// Suggest writes a set of points for this couple and this week, shaped by
// the person's own words if they gave any.
func (s *Suggestions) Suggest(ctx context.Context, userID uuid.UUID, request string) ([]PointIdea, error) {
	ask, err := ValidateSuggestionAsk(request)
	if err != nil {
		return nil, err
	}
	cc, err := s.couples.ForPrayers(ctx, userID)
	if err != nil {
		return nil, err
	}
	if cc.Partner(userID) == (uuid.UUID{}) {
		return nil, ErrWaitingForPartner
	}
	if s.model == nil {
		return nil, ErrSuggestionsUnavailable
	}
	if err := s.allowed.Check(ctx, cc.CoupleID); err != nil {
		return nil, err
	}

	now := s.now()
	today := StartOfDay(now, cc.Location)
	ok, err := s.repo.SpendSuggestion(ctx, cc.CoupleID, today, SuggestionsPerDay)
	if err != nil {
		return nil, err
	}
	if !ok {
		// Their day turns over at their own midnight.
		y, m, d := now.In(cc.Location).Date()
		return nil, errSuggestionsToday(time.Date(y, m, d+1, 0, 0, 0, 0, cc.Location).Sub(now))
	}

	points, err := s.write(ctx, cc, userID, today, now, ask)
	if err != nil {
		// Nothing came of it, so it should not cost them one of the day's.
		if rerr := s.repo.RefundSuggestion(context.WithoutCancel(ctx), cc.CoupleID, today); rerr != nil {
			s.log.Warn("could not give back a suggestion", "error", rerr)
		}
		return nil, err
	}
	return points, nil
}

func (s *Suggestions) write(ctx context.Context, cc CoupleContext, userID uuid.UUID, today, now time.Time, ask string) ([]PointIdea, error) {
	facts, err := s.repo.SuggestionFacts(ctx, cc.CoupleID, userID, today, StartOfWeek(now, cc.Location), now)
	if err != nil {
		return nil, err
	}
	points, err := writePoints(ctx, s.model, SuggestionBrief{
		Today: today, Season: Season(today),
		ThisWeek: facts.ThisWeek, RecentWeeks: facts.RecentWeeks, Answered: facts.Answered,
		Requests: facts.Requests, Events: facts.Events, Goals: facts.Goals, Challenges: facts.Challenges,
		Ask: ask,
	})
	if err != nil {
		s.log.Warn("no prayer suggestions this time", "error", err)
		return nil, err
	}
	return points, nil
}
