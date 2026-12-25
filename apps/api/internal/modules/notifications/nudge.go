package notifications

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/push"
)

// KindNudge is one partner saying they are thinking about the other, with no
// message to write and nothing to reply to.
const KindNudge = "nudge"

// StyleCheers is a nudge sent from the anniversary page: a raised glass.
const StyleCheers = "cheers"

// StyleBirthday is the same glass raised from the birthday page.
const StyleBirthday = "birthday"

// NudgeDay is what it takes to know which day the recipient is having.
type NudgeDay struct {
	// The couple's zone, which is where their days start and end.
	Timezone string
	// Their birthday and the couple's start date; nil when unsaved.
	Birthday *time.Time
	Started  *time.Time
}

// toastFor settles which glass is raised. The server decides by the calendar,
// not the sender's screen: "Happy birthday" only goes out on their birthday,
// and a plain cheers on a day that is both stays the anniversary's.
func toastFor(style string, d NudgeDay, now time.Time) string {
	today := now.In(zoneOrUTC(d.Timezone))
	birthday := d.Birthday != nil && OccursOn(*d.Birthday, today)
	anniversary := d.Started != nil && OccursOn(*d.Started, today)
	switch {
	case style == StyleBirthday && birthday:
		return StyleBirthday
	case style == StyleCheers && birthday && !anniversary:
		return StyleBirthday
	case style == StyleCheers:
		return StyleCheers
	}
	return ""
}

func nudgeMessage(senderName, style string) push.Message {
	if style == StyleBirthday {
		return push.Message{
			Title: "🥂 " + senderName + " raised a glass to you",
			Body:  "Happy birthday.",
			Path:  "/together/birthday",
			Tag:   KindNudge,
		}
	}
	if style == StyleCheers {
		return push.Message{
			Title: "🥂 " + senderName + " raised a glass to you",
			Body:  "Happy anniversary.",
			Path:  "/together/our-day",
			Tag:   KindNudge,
		}
	}
	return push.Message{
		Title: "From " + senderName,
		Body:  "Thinking about you.",
		Path:  "/",
		Tag:   KindNudge,
	}
}

// nudgesPerDay is how many one person may send. Enough to be spontaneous,
// few enough that it cannot become a stream.
const nudgesPerDay = 3

var (
	ErrNoPartner = apperr.Conflict("waiting_for_partner",
		"There’s nobody to nudge yet.")
	ErrNudgesSpent = apperr.Conflict("nudges_spent",
		"You’ve sent all of today’s. There’ll be more tomorrow.")
	ErrTheyAreResting = apperr.Conflict("their_quiet_hours",
		"It’s quiet hours where they are. Try again in the morning.")
	ErrNudgesOff = apperr.Conflict("nudges_off",
		"They’ve turned these off.")
	ErrTheyHaveHadEnough = apperr.Conflict("their_day_is_full",
		"They’ve had their notifications for today. Try again tomorrow.")
)

// Nudge tells the other partner that this one is thinking about them, and
// says how many of today's are left, so the sender learns the limit before
// meeting it rather than on the refusal.
//
// Sent now rather than on the next tick: five minutes late is a different
// thought. And refused rather than queued when it would land badly — being
// told they are asleep is a kinder answer than a notification at 3am, or
// than silence that looks like it worked.
//
// A nudge has a style: plain ("thinking about you"), or StyleCheers, a glass
// raised on their anniversary or birthday. Same allowance, same quiet hours — a cheers
// is still one partner reaching the other's lock screen.
func (s *Service) Nudge(ctx context.Context, senderID uuid.UUID, style string) (int, error) {
	partnerID, senderName, err := s.repo.NudgeTarget(ctx, senderID)
	if err != nil {
		return 0, err
	}
	if partnerID == uuid.Nil {
		return 0, ErrNoPartner
	}

	// Their switch, not ours: told plainly rather than sent into nothing.
	prefs, _, err := s.repo.PreferencesFor(ctx, partnerID)
	if err != nil {
		return 0, err
	}
	if !prefs.Nudges {
		return 0, ErrNudgesOff
	}

	now := s.now()
	budget, err := s.repo.BudgetFor(ctx, partnerID, now)
	if err != nil {
		return 0, err
	}
	zone, zerr := time.LoadLocation(budget.Timezone)
	if zerr != nil {
		zone = time.UTC
	}
	if Quiet(budget.Prefs, zone, now) {
		return 0, ErrTheyAreResting
	}
	if OverCap(budget.Prefs, budget.SentToday) {
		return 0, ErrTheyHaveHadEnough
	}

	// The day's allowance, counted where the person receiving it is, since
	// the rows belong to them.
	midnight := DayStart(zone, now)
	spent, err := s.repo.CountSends(ctx, partnerID, KindNudge, midnight)
	if err != nil {
		return 0, err
	}
	if spent >= nudgesPerDay {
		return 0, ErrNudgesSpent
	}

	if style != "" {
		day, err := s.repo.NudgeDay(ctx, partnerID)
		if err != nil {
			return 0, err
		}
		style = toastFor(style, day, now)
	}

	n := Notification{
		UserID:  partnerID,
		Kind:    KindNudge,
		Key:     fmt.Sprintf("%s:%d", now.In(zone).Format(time.DateOnly), spent+1),
		Message: nudgeMessage(senderName, style),
	}
	// Nothing listening is not a failure to report: the thought was sent,
	// and whether a browser was subscribed is not the sender's business.
	if _, err := Deliver(ctx, s.repo, s.sender, s.log, n, now); err != nil {
		return 0, err
	}
	return nudgesPerDay - (spent + 1), nil
}
