package assist

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Some help reads what the two of them have already written, and not only
// what one of them types for it: ideas for challenges, ideas for prayer
// points, how close a guess came, the year's highlights. The words belong to
// both, so both have to agree, and either can stop it.

// SharedConsents keeps who in a couple has agreed to which notice.
type SharedConsents interface {
	// Agreed is the notice each person in the couple agreed to, or "".
	Agreed(ctx context.Context, coupleID uuid.UUID) (map[uuid.UUID]string, error)
	Agree(ctx context.Context, coupleID, userID uuid.UUID, notice string, at time.Time) error
	Withdraw(ctx context.Context, coupleID, userID uuid.UUID) error
}

type Couples interface {
	CoupleFor(ctx context.Context, userID uuid.UUID) (uuid.UUID, error)
}

type Shared struct {
	couples  Couples
	consents SharedConsents
	sentTo   []string
	now      func() time.Time
}

// NewShared takes sentTo empty when nothing is sent anywhere, and there is
// then nothing to agree to.
func NewShared(couples Couples, consents SharedConsents, sentTo []string, now func() time.Time) *Shared {
	return &Shared{couples: couples, consents: consents, sentTo: sentTo, now: now}
}

func (s *Shared) notice() string { return "shared 1: " + strings.Join(s.sentTo, ", ") }

// Allowed is the ai.Permission.
func (s *Shared) Allowed(ctx context.Context, coupleID uuid.UUID) (bool, error) {
	if len(s.sentTo) == 0 {
		return true, nil
	}
	agreed, err := s.consents.Agreed(ctx, coupleID)
	// Two, because one person alone can't answer for whoever joins them.
	if err != nil || len(agreed) != 2 {
		return false, err
	}
	for _, notice := range agreed {
		if notice != s.notice() {
			return false, nil
		}
	}
	return true, nil
}

// SharedStatus is who has said yes, as one of them sees it.
type SharedStatus struct {
	On      bool     `json:"on"`
	Mine    bool     `json:"mine"`
	Partner bool     `json:"partner"`
	Notice  string   `json:"notice"`
	SentTo  []string `json:"sent_to"`
}

func (s *Shared) Status(ctx context.Context, userID uuid.UUID) (SharedStatus, error) {
	if len(s.sentTo) == 0 {
		return SharedStatus{SentTo: []string{}}, nil
	}
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return SharedStatus{}, err
	}
	agreed, err := s.consents.Agreed(ctx, coupleID)
	if err != nil {
		return SharedStatus{}, err
	}
	out := SharedStatus{On: true, Notice: s.notice(), SentTo: s.sentTo}
	for id, notice := range agreed {
		yes := notice == s.notice()
		if id == userID {
			out.Mine = yes
		} else {
			out.Partner = yes
		}
	}
	return out, nil
}

// Agree records this person's yes, to the notice they were shown.
func (s *Shared) Agree(ctx context.Context, userID uuid.UUID, notice string) error {
	if len(s.sentTo) == 0 || notice != s.notice() {
		return ErrNoticeChanged
	}
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return err
	}
	return s.consents.Agree(ctx, coupleID, userID, notice, s.now())
}

// Withdraw stops it for both of them.
func (s *Shared) Withdraw(ctx context.Context, userID uuid.UUID) error {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return err
	}
	return s.consents.Withdraw(ctx, coupleID, userID)
}
