package questions

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// Repository is what this service needs of storage.
type Repository interface {
	Timezone(ctx context.Context, coupleID uuid.UUID) (string, error)
	AnswersOn(ctx context.Context, coupleID uuid.UUID, day time.Time) ([]Answer, error)
	Keep(ctx context.Context, a Answer, guess *string, at time.Time) (Answer, error)
	KeepVerdict(ctx context.Context, answerID uuid.UUID, verdict, note string) error
	// Before is every answer on the most recent `days` days that have one,
	// strictly earlier than `before`, newest day first.
	Before(ctx context.Context, coupleID uuid.UUID, before time.Time, days int) ([]Answer, error)
	// LastAsked maps each question this couple has answered, on a day strictly
	// before `before`, to the latest such day.
	LastAsked(ctx context.Context, coupleID uuid.UUID, before time.Time) (map[string]time.Time, error)
}

type Couples interface {
	CoupleFor(ctx context.Context, userID uuid.UUID) (uuid.UUID, error)
}

// Poker asks the notifications worker for a pass now, so the other partner
// hears an answer is waiting without waiting for the next cron tick.
type Poker interface{ Poke() }

// Round is one guess put beside the answer it was aiming at.
type Round struct {
	Question string
	Answer   string
	Guess    string
}

// Reading is how close one guess came: one of the three verdicts and a line
// saying why, in the second person ("you both landed on the same evening").
type Reading struct {
	Verdict string
	Note    string
}

// Judge reads guesses. It is optional: with no judge the game still plays,
// the two answers simply sit side by side with nothing said about them.
// Whatever implements it sends the couple's words to someone else's
// computer, so it is only ever reached from Service.Judge, which a person
// has to ask for.
type Judge interface {
	Read(ctx context.Context, rounds []Round) ([]Reading, error)
}

const (
	DefaultLimit = 20
	MaxLimit     = 50
)

type Service struct {
	repo    Repository
	couples Couples
	now     func() time.Time
	poker   Poker
	bank    []string
	judge   Judge
	allowed ai.Permission
	log     *slog.Logger
}

// NewService takes judge nil when nothing is configured to read guesses,
// which is the default and keeps every word the couple writes on this side
// of the network.
func NewService(repo Repository, couples Couples, now func() time.Time, poker Poker, judge Judge, allowed ai.Permission, log *slog.Logger) *Service {
	return &Service{repo: repo, couples: couples, now: now, poker: poker, bank: bank, judge: judge, allowed: allowed, log: log}
}

func (s *Service) today(ctx context.Context, userID uuid.UUID) (coupleID uuid.UUID, day time.Time, err error) {
	coupleID, err = s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	zone, err := s.repo.Timezone(ctx, coupleID)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	return coupleID, LocalToday(s.now(), zone), nil
}

// Today is today's question and what the caller is allowed to see of it.
func (s *Service) Today(ctx context.Context, userID uuid.UUID) (Entry, error) {
	coupleID, day, err := s.today(ctx, userID)
	if err != nil {
		return Entry{}, err
	}
	answers, err := s.repo.AnswersOn(ctx, coupleID, day)
	if err != nil {
		return Entry{}, err
	}
	question, lastAsked, err := s.questionFor(ctx, coupleID, day, answers)
	if err != nil {
		return Entry{}, err
	}
	e := assemble(userID, day, question, answers)
	if s.judge != nil && len(waitingOnJudge(e)) > 0 {
		err := s.allowed.Check(ctx, coupleID)
		if err != nil && !errors.Is(err, ai.ErrNotAgreed) {
			s.log.Error("could not tell whether guesses may be read", "err", err)
		}
		e.CanJudge, e.JudgeNeedsYes = err == nil, errors.Is(err, ai.ErrNotAgreed)
	}
	if prev, ok := lastAsked[question]; ok {
		earlier, err := s.repo.AnswersOn(ctx, coupleID, prev)
		if err != nil {
			return Entry{}, err
		}
		p := assemble(userID, prev, question, earlier)
		// Only a time you both answered is worth looking back on.
		if p.Mine != nil && p.Theirs != nil {
			e.Previous = &p
		}
	}
	return e, nil
}

// questionFor is the couple's question for the day. Once either has answered,
// it is the one stored with that answer, so both stay on it all day; before
// that it is the first unused question in the couple's order. lastAsked is
// what was used before today.
func (s *Service) questionFor(ctx context.Context, coupleID uuid.UUID, day time.Time, answers []Answer) (string, map[string]time.Time, error) {
	lastAsked, err := s.repo.LastAsked(ctx, coupleID, day)
	if err != nil {
		return "", nil, err
	}
	if len(answers) > 0 {
		return answers[0].Question, lastAsked, nil
	}
	return Pick(s.bank, coupleID, lastAsked), lastAsked, nil
}

// Answer keeps the caller's answer to today's question, or rewrites it. Only
// today can be answered: a day that has passed is closed.
//
// guess is what they think the other will say, and nil means they said
// nothing about it. It can only be written while their partner's answer is
// still sealed — which is what makes the game worth playing, since at the
// moment this is sent the caller cannot have read the thing being guessed at.
func (s *Service) Answer(ctx context.Context, userID uuid.UUID, text string, guess *string) (Entry, error) {
	clean, err := ValidateAnswer(text)
	if err != nil {
		return Entry{}, err
	}
	coupleID, day, err := s.today(ctx, userID)
	if err != nil {
		return Entry{}, err
	}
	answers, err := s.repo.AnswersOn(ctx, coupleID, day)
	if err != nil {
		return Entry{}, err
	}
	if guess != nil {
		if !assemble(userID, day, "", answers).CanGuess {
			return Entry{}, apperr.Validation(map[string]string{
				"guess": "Both answers are already open. A guess has to come before that.",
			})
		}
		cleanGuess, err := ValidateGuess(*guess)
		if err != nil {
			return Entry{}, err
		}
		// An empty guess is "I would rather not play", not "forget the one I
		// wrote": nil is the only way to leave what is stored alone, and the
		// column is never cleared.
		if cleanGuess == "" {
			guess = nil
		} else {
			guess = &cleanGuess
		}
	}
	question, _, err := s.questionFor(ctx, coupleID, day, answers)
	if err != nil {
		return Entry{}, err
	}
	if _, err := s.repo.Keep(ctx, Answer{
		CoupleID: coupleID,
		AuthorID: userID,
		AskedOn:  day,
		Question: question,
		Text:     clean,
	}, guess, s.now()); err != nil {
		return Entry{}, err
	}
	// Only the first answer is announced (the worker reads created_at), so a
	// poke on a rewrite costs a pass and sends nothing.
	if s.poker != nil {
		s.poker.Poke()
	}
	return s.Today(ctx, userID)
}

// Judge reads whichever of today's guesses have not been read yet and keeps
// what it is told. Both are read at once, so whoever asks second finds the
// answer already waiting rather than paying for the same call twice.
//
// A judge that fails is not an error the couple should see: the game is the
// two answers side by side, and the reading is a flourish on top. The day is
// returned either way, with CanJudge still true so it can be asked again.
func (s *Service) Judge(ctx context.Context, userID uuid.UUID) (Entry, error) {
	e, err := s.Today(ctx, userID)
	if err != nil {
		return Entry{}, err
	}
	if !e.CanJudge {
		return e, nil
	}
	waiting := waitingOnJudge(e)
	if len(waiting) == 0 {
		return e, nil
	}
	rounds := make([]Round, 0, len(waiting))
	for _, a := range waiting {
		// The guess is read against the *other* person's answer: that is the
		// thing it was aiming at. Nothing else goes — no names, no ids.
		other := e.Theirs
		if a == e.Theirs {
			other = e.Mine
		}
		rounds = append(rounds, Round{Question: e.Question, Answer: other.Text, Guess: a.Guess})
	}
	readings, err := s.judge.Read(ctx, rounds)
	if err != nil {
		// The couple is told nothing: the day comes back unread, which is a
		// state the UI already has. Whoever runs this is told, because a
		// wrong model name or a dead key looks exactly like a quiet day.
		s.log.Error("no reading today", "err", err)
		return e, nil
	}
	if len(readings) != len(rounds) {
		s.log.Error("no reading today", "err", "the model read the wrong number of rounds",
			"asked", len(rounds), "got", len(readings))
		return e, nil
	}
	for i, r := range readings {
		if !KnownVerdict(r.Verdict) {
			continue
		}
		if err := s.repo.KeepVerdict(ctx, waiting[i].ID, r.Verdict, r.Note); err != nil {
			return Entry{}, err
		}
	}
	return s.Today(ctx, userID)
}

// Page is a run of past days, newest first. Next is the day to pass as
// "before" for the following page, or nil at the end.
type Page struct {
	Entries []Entry
	Next    *time.Time
}

// Past lists earlier days, each sealed by the same rule as today's.
func (s *Service) Past(ctx context.Context, userID uuid.UUID, before *time.Time, limit int) (Page, error) {
	if limit < 1 {
		limit = DefaultLimit
	}
	if limit > MaxLimit {
		limit = MaxLimit
	}
	coupleID, today, err := s.today(ctx, userID)
	if err != nil {
		return Page{}, err
	}
	// Today is read through Today, never the archive.
	cutoff := today
	if before != nil && before.Before(today) {
		cutoff = *before
	}
	// One extra day tells us whether there is another page.
	answers, err := s.repo.Before(ctx, coupleID, cutoff, limit+1)
	if err != nil {
		return Page{}, err
	}
	var order []time.Time
	byDay := map[time.Time][]Answer{}
	for _, a := range answers {
		if _, seen := byDay[a.AskedOn]; !seen {
			order = append(order, a.AskedOn)
		}
		byDay[a.AskedOn] = append(byDay[a.AskedOn], a)
	}
	page := Page{Entries: []Entry{}}
	for i, day := range order {
		if i == limit {
			next := order[limit-1]
			page.Next = &next
			break
		}
		page.Entries = append(page.Entries, assemble(userID, day, "", byDay[day]))
	}
	return page, nil
}
