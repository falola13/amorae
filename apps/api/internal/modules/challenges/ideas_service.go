package challenges

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/ai"
)

// BriefFacts is what the repository knows that an idea is written from; the
// service adds the target category and turns it into a Brief.
type BriefFacts struct {
	Today            time.Time
	History          []PastChallenge
	LetGo            []string
	Goals            []string
	RecentCategories []string
	FaithWelcome     bool
}

// IdeaCouple is a couple as the schedule sees them.
type IdeaCouple struct {
	ID       uuid.UUID
	Timezone string
	// Whether anyone in it still wants ideas (challenge_ideas).
	WantsIdeas bool
	// Whether an idea is already waiting for them.
	HasOpen bool
	// Whether one of the app's ideas is going or waiting for a yes.
	AIRunning bool
}

// IdeasRepository is what ideas need of storage, on top of what challenges
// themselves need: taking an idea starts a challenge.
type IdeasRepository interface {
	Repository
	CurrentSuggestion(ctx context.Context, coupleID, userID uuid.UUID, now time.Time) (Suggestion, error)
	OpenSuggestion(ctx context.Context, coupleID, id uuid.UUID, now time.Time) (Suggestion, error)
	AskedToday(ctx context.Context, coupleID uuid.UUID, now time.Time) (int, error)
	BriefFacts(ctx context.Context, coupleID uuid.UUID, now time.Time) (BriefFacts, error)
	SaveSuggestion(ctx context.Context, s Suggestion, perDay int) error
	RewordSuggestion(ctx context.Context, coupleID, id uuid.UUID, idea Idea, now time.Time) (Suggestion, error)
	DismissSuggestion(ctx context.Context, coupleID, userID, id uuid.UUID, now time.Time) error

	ExpireSuggestions(ctx context.Context, now time.Time) error
	UnscheduledCouples(ctx context.Context, now time.Time) ([]IdeaCouple, error)
	DueCouples(ctx context.Context, now time.Time) ([]IdeaCouple, error)
	ScheduleIdea(ctx context.Context, coupleID uuid.UUID, at, now time.Time) error
	NextIdeaDue(ctx context.Context) (time.Time, error)
}

// Ideas suggests challenges: on demand, and now and then on its own (Run).
type Ideas struct {
	repo    IdeasRepository
	couples Couples
	// nil when there is no model: ideas are then unavailable, and the
	// schedule does nothing.
	model   Model
	allowed ai.Permission
	now     func() time.Time
	poker   Poker
	log     *slog.Logger

	// rng is shared by requests and the worker's pass; a *rand.Rand is not
	// safe to share without a lock.
	mu  sync.Mutex
	rng *rand.Rand
}

func NewIdeas(repo IdeasRepository, couples Couples, model Model, allowed ai.Permission, now func() time.Time, poker Poker, log *slog.Logger, rng *rand.Rand) *Ideas {
	if rng == nil {
		rng = rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64()))
	}
	return &Ideas{repo: repo, couples: couples, model: model, allowed: allowed, now: now, poker: poker, log: log, rng: rng}
}

func (i *Ideas) random(f func(r *rand.Rand)) {
	i.mu.Lock()
	defer i.mu.Unlock()
	f(i.rng)
}

// Current is the idea waiting for this person, if there is one.
func (i *Ideas) Current(ctx context.Context, userID uuid.UUID) (Suggestion, bool, error) {
	coupleID, err := i.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Suggestion{}, false, err
	}
	s, err := i.repo.CurrentSuggestion(ctx, coupleID, userID, i.now())
	if errors.Is(err, ErrNoSuggestion) {
		return Suggestion{}, false, nil
	}
	if err != nil {
		return Suggestion{}, false, err
	}
	return s, true, nil
}

// Ask writes an idea now, in place of any waiting. A few a day, so asking is
// a way to find one that fits, not a feed to scroll.
func (i *Ideas) Ask(ctx context.Context, userID uuid.UUID) (Suggestion, error) {
	coupleID, err := i.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Suggestion{}, err
	}
	if i.model == nil {
		return Suggestion{}, ErrIdeasUnavailable
	}
	if err := i.allowed.Check(ctx, coupleID); err != nil {
		return Suggestion{}, err
	}
	now := i.now()
	asked, err := i.repo.AskedToday(ctx, coupleID, now)
	if err != nil {
		return Suggestion{}, err
	}
	if asked >= IdeasPerDay {
		return Suggestion{}, ErrIdeasToday
	}
	return i.suggest(ctx, coupleID, SourceAsked, now)
}

// suggest writes one idea for the couple and keeps it.
func (i *Ideas) suggest(ctx context.Context, coupleID uuid.UUID, source string, now time.Time) (Suggestion, error) {
	facts, err := i.repo.BriefFacts(ctx, coupleID, now)
	if err != nil {
		return Suggestion{}, err
	}
	b := Brief{Today: facts.Today, History: facts.History, LetGo: facts.LetGo, Goals: facts.Goals, FaithWelcome: facts.FaithWelcome}
	i.random(func(r *rand.Rand) { b.Target = TargetCategory(facts.RecentCategories, facts.FaithWelcome, r) })

	idea, err := writeIdea(ctx, i.model, ideaMessages(b), fitsBrief(b))
	if err != nil {
		i.log.Warn("no idea this time", "source", source, "error", err)
		return Suggestion{}, err
	}
	id, err := uuid.NewV7()
	if err != nil {
		return Suggestion{}, fmt.Errorf("generating idea id: %w", err)
	}
	s := Suggestion{
		Idea: idea, ID: id, CoupleID: coupleID, Source: source, TweaksLeft: IdeaTweaks,
		CreatedAt: now, ExpiresAt: now.Add(IdeaLifetime),
	}
	if err := i.repo.SaveSuggestion(ctx, s, IdeasPerDay); err != nil {
		return Suggestion{}, err
	}
	return s, nil
}

// fitsBrief is what an idea must be beyond well-formed: nothing of faith
// where faith content is not welcome.
func fitsBrief(b Brief) func(Idea) error {
	return func(idea Idea) error {
		if !b.FaithWelcome && (idea.Category == IdeaPrayer || idea.Category == IdeaFaith) {
			return errors.New("category: faith content is not welcome, so use another category.")
		}
		return nil
	}
}

// Tweak asks for the idea to be changed in the way somebody described, using
// up one of its changes. Same id, new words.
func (i *Ideas) Tweak(ctx context.Context, userID, id uuid.UUID, request string) (Suggestion, error) {
	coupleID, err := i.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Suggestion{}, err
	}
	request, err = ValidateTweak(request)
	if err != nil {
		return Suggestion{}, err
	}
	now := i.now()
	s, err := i.repo.OpenSuggestion(ctx, coupleID, id, now)
	if err != nil {
		return Suggestion{}, err
	}
	if s.TweaksLeft <= 0 {
		return Suggestion{}, ErrNoTweaksLeft
	}
	if i.model == nil {
		return Suggestion{}, ErrIdeasUnavailable
	}
	if err := i.allowed.Check(ctx, coupleID); err != nil {
		return Suggestion{}, err
	}
	facts, err := i.repo.BriefFacts(ctx, coupleID, now)
	if err != nil {
		return Suggestion{}, err
	}
	b := Brief{Today: facts.Today, History: facts.History, LetGo: facts.LetGo, Goals: facts.Goals,
		FaithWelcome: facts.FaithWelcome, Target: s.Category}
	idea, err := writeIdea(ctx, i.model, tweakMessages(b, s.Idea, request), fitsBrief(b))
	if err != nil {
		i.log.Warn("could not change an idea", "error", err)
		return Suggestion{}, err
	}
	return i.repo.RewordSuggestion(ctx, coupleID, id, idea, now)
}

// Dismiss is this person's "not this one".
func (i *Ideas) Dismiss(ctx context.Context, userID, id uuid.UUID) error {
	coupleID, err := i.couples.CoupleFor(ctx, userID)
	if err != nil {
		return err
	}
	return i.repo.DismissSuggestion(ctx, coupleID, userID, id, i.now())
}

// Accept takes an idea, with whatever the person changed first, and makes it
// a challenge: one for them alone starts at once; one for both of them is
// proposed to the other, who says yes or not now (Service.Respond).
func (i *Ideas) Accept(ctx context.Context, userID, id uuid.UUID, in AcceptInput) (Viewer, error) {
	coupleID, err := i.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Viewer{}, err
	}
	now := i.now()
	s, err := i.repo.OpenSuggestion(ctx, coupleID, id, now)
	if err != nil {
		return Viewer{}, err
	}
	idea, err := s.Adjust(in)
	if err != nil {
		return Viewer{}, err
	}
	var startedOn *time.Time
	if in.StartedOn != nil && *in.StartedOn != "" {
		on, err := ParseDay(*in.StartedOn)
		if err != nil {
			return Viewer{}, err
		}
		today, err := i.repo.Today(ctx, coupleID, now)
		if err != nil {
			return Viewer{}, err
		}
		if err := ValidateStart(today, on); err != nil {
			return Viewer{}, err
		}
		startedOn = &on
	}
	status := StatusActive
	if idea.Kind == KindTogether {
		status = StatusProposed
	}
	spec := Spec{
		Template:    Template{Key: CustomKey, Title: idea.Title, Prompts: idea.DayTexts()},
		Kind:        idea.Kind,
		StartedOn:   startedOn,
		Status:      status,
		AI:          true,
		Suggestion:  &s.ID,
		Category:    idea.Category,
		Measure:     idea.Measure,
		Unit:        idea.Unit,
		DailyTarget: idea.DailyTarget,
	}
	cid, err := i.repo.Start(ctx, coupleID, userID, spec, now)
	if err != nil {
		return Viewer{}, err
	}
	// The other partner is asked, or told it was started.
	i.poker.Poke()
	c, err := i.repo.Get(ctx, coupleID, cid, i.now())
	if err != nil {
		return Viewer{}, err
	}
	return Viewer{Challenge: c, Me: userID}, nil
}

// Run is the schedule's turn, on the notifications worker's pass: it closes
// ideas that have run out, books a first idea for any couple new to it, and
// writes one for every couple whose moment has come. It answers when it next
// has something to do, so the worker can wake for it. A model that fails
// only moves that couple's next try a few hours on; only storage failing is
// an error.
func (i *Ideas) Run(ctx context.Context, now time.Time) (time.Time, error) {
	if i.model == nil {
		return time.Time{}, nil
	}
	if err := i.repo.ExpireSuggestions(ctx, now); err != nil {
		return time.Time{}, err
	}
	fresh, err := i.repo.UnscheduledCouples(ctx, now)
	if err != nil {
		return time.Time{}, err
	}
	for _, c := range fresh {
		var at time.Time
		i.random(func(r *rand.Rand) { at = FirstIdeaAt(now, zoneOrUTC(c.Timezone), r) })
		if err := i.repo.ScheduleIdea(ctx, c.ID, at, now); err != nil {
			return time.Time{}, err
		}
	}

	due, err := i.repo.DueCouples(ctx, now)
	if err != nil {
		return time.Time{}, err
	}
	for _, c := range due {
		if err := i.runFor(ctx, c, now); err != nil {
			return time.Time{}, err
		}
	}
	return i.repo.NextIdeaDue(ctx)
}

// runFor gives one due couple their idea if one can be given, and books the
// next moment either way.
func (i *Ideas) runFor(ctx context.Context, c IdeaCouple, now time.Time) error {
	zone := zoneOrUTC(c.Timezone)
	var next time.Time
	switch {
	case !c.WantsIdeas:
		// Neither of them wants ideas: look again at the ordinary pace, in
		// case one of them turns them back on.
		i.random(func(r *rand.Rand) { next = NextIdeaAt(now, zone, c.AIRunning, r) })
	case c.HasOpen:
		// One is already waiting; another would only replace it.
		i.random(func(r *rand.Rand) { next = RetryIdeaAt(now, zone, r) })
	default:
		if err := i.allowed.Check(ctx, c.ID); errors.Is(err, ai.ErrNotAgreed) {
			// Look again before long, in case they have both said yes by then.
			i.random(func(r *rand.Rand) { next = RetryIdeaAt(now, zone, r) })
			break
		} else if err != nil {
			return err
		}
		if _, err := i.suggest(ctx, c.ID, SourceScheduled, now); err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			i.random(func(r *rand.Rand) { next = RetryIdeaAt(now, zone, r) })
			break
		}
		i.random(func(r *rand.Rand) { next = NextIdeaAt(now, zone, c.AIRunning, r) })
	}
	return i.repo.ScheduleIdea(ctx, c.ID, next, now)
}

func zoneOrUTC(name string) *time.Location {
	zone, err := time.LoadLocation(name)
	if err != nil {
		return time.UTC
	}
	return zone
}

// Respond is the other partner's answer to a proposed challenge.
func (s *Service) Respond(ctx context.Context, userID, id uuid.UUID, accept bool) (Viewer, error) {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Viewer{}, err
	}
	if err := s.repo.Respond(ctx, coupleID, userID, id, accept, s.now()); err != nil {
		return Viewer{}, err
	}
	// The one who proposed it is told the answer.
	s.poker.Poke()
	return s.Get(ctx, userID, id)
}
