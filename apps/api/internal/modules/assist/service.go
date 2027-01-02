package assist

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/ai"
)

// Somebody is watching a spinner, and the form works without this.
const deadline = 8 * time.Second

// Person is who is asking. The names are here only to be taken out of what
// they typed.
type Person struct {
	CoupleID      uuid.UUID
	Name, Partner string
	Location      *time.Location
}

type People interface {
	Person(ctx context.Context, userID uuid.UUID) (Person, error)
}

// Allowance counts a person's uses of one kind of help for one of their days. Take is false once
// the limit is reached.
type Allowance interface {
	Used(ctx context.Context, coupleID, userID uuid.UUID, kind string, day time.Time) (int, error)
	Take(ctx context.Context, coupleID, userID uuid.UUID, kind string, day time.Time, limit int) (bool, error)
}

// Consents keeps who has agreed to which notice.
type Consents interface {
	// Agreed is the notice they agreed to, or "".
	Agreed(ctx context.Context, userID uuid.UUID) (string, error)
	Agree(ctx context.Context, userID uuid.UUID, notice string, at time.Time) error
	Withdraw(ctx context.Context, userID uuid.UUID) error
}

// Artist draws a picture from a description. ai.Artist is one.
type Artist interface {
	Draw(ctx context.Context, prompt string) (ai.Blob, error)
}

// Helpers are the models behind each kind of help. Any may be nil, which
// turns that one off.
type Helpers struct {
	Forms    Model
	Words    Model
	Pictures Artist
	// SentTo is who they belong to, by name.
	SentTo []string
}

type Service struct {
	people   People
	allowed  Allowance
	consents Consents
	help     Helpers
	options  Options
	now      func() time.Time
	log      *slog.Logger
}

func NewService(people People, allowed Allowance, consents Consents, help Helpers, options Options, now func() time.Time, log *slog.Logger) *Service {
	return &Service{people: people, allowed: allowed, consents: consents, help: help, options: options, now: now, log: log}
}

// notice names the wording people agree to and everyone it mentions, so that
// sending words somewhere new asks again.
func (s *Service) notice() string { return "1: " + strings.Join(s.help.SentTo, ", ") }

// Status is what help there is, and whether this person has agreed to it.
type Status struct {
	On       bool     `json:"on"`
	Words    bool     `json:"words"`
	Pictures bool     `json:"pictures"`
	Agreed   bool     `json:"agreed"`
	Notice   string   `json:"notice"`
	SentTo   []string `json:"sent_to"`
}

func (s *Service) Status(ctx context.Context, userID uuid.UUID) (Status, error) {
	out := Status{On: s.help.Forms != nil, Words: s.help.Words != nil, Pictures: s.help.Pictures != nil, SentTo: []string{}}
	if !out.On && !out.Words && !out.Pictures {
		return out, nil
	}
	out.Notice = s.notice()
	out.SentTo = append(out.SentTo, s.help.SentTo...)
	agreed, err := s.consents.Agreed(ctx, userID)
	out.Agreed = err == nil && agreed == out.Notice
	return out, err
}

// Agree records the notice they were shown. One that has changed since is
// not the one in force, so it has to be read again.
func (s *Service) Agree(ctx context.Context, userID uuid.UUID, notice string) error {
	if notice != s.notice() {
		return ErrNoticeChanged
	}
	return s.consents.Agree(ctx, userID, notice, s.now())
}

func (s *Service) Withdraw(ctx context.Context, userID uuid.UUID) error {
	return s.consents.Withdraw(ctx, userID)
}

// admit is everything that stands between a person and a model: that they
// agreed, and that they have some of today left.
func (s *Service) admit(ctx context.Context, who Person, userID uuid.UUID, kind string, limit int) (today time.Time, err error) {
	agreed, err := s.consents.Agreed(ctx, userID)
	if err != nil {
		return today, err
	}
	if agreed != s.notice() {
		return today, ErrNeedsConsent
	}
	now := s.now().In(who.Location)
	today, reset := allowanceDay(now)
	ok, err := s.allowed.Take(ctx, who.CoupleID, userID, kind, today, limit)
	if err != nil {
		return today, err
	}
	if !ok {
		return today, errToday(reset.Sub(now))
	}
	return today, nil
}

// Suggest fills in a form from one line. Every try counts, failed ones too:
// it may have reached a model all the same.
func (s *Service) Suggest(ctx context.Context, userID uuid.UUID, text string) (Idea, error) {
	who, err := s.people.Person(ctx, userID)
	if err != nil {
		return Idea{}, err
	}
	if s.help.Forms == nil {
		return Idea{}, ErrOff
	}
	line, err := CleanLine(text, who.Name, who.Partner)
	if err != nil {
		return Idea{}, err
	}

	today, err := s.admit(ctx, who, userID, "assist", PerDay)
	if err != nil {
		return Idea{}, err
	}

	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	reply, err := s.help.Forms.JSON(ctx, messages(s.options, line, today), 0.2)
	if err != nil {
		return Idea{}, s.failed(err)
	}
	idea, err := s.options.read(reply, today)
	if err != nil {
		return Idea{}, s.failed(err)
	}
	return idea, nil
}

// failed logs why, which never includes what was typed or answered.
func (s *Service) failed(cause error) error {
	if errors.Is(cause, ai.ErrRefused) {
		return ai.ErrRefused
	}
	s.log.Warn("the helper gave nothing this time", "error", cause)
	e := *ErrFailed
	e.Err = cause
	return &e
}
