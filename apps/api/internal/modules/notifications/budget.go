package notifications

import "time"

// Perishable reports whether a notification is worthless once its moment has
// passed: a nudge about today is, something a partner did is not. It decides
// what happens when one cannot be sent now — a perishable one is skipped and
// forgotten, because the next tick finds it no longer due, and the rest wait
// for the window to open.
//
// Only kinds the budget governs reach this. The two reminders were listed
// here until AskedFor began exempting them earlier, and leaving them would
// have left a rule that can never fire for somebody to later believe.
func Perishable(kind string) bool {
	switch kind {
	case KindChallenge, KindPrayerRequest, KindQuestionAnswered, KindChallengeIdea:
		return true
	default:
		return false
	}
}

// AskedFor reports whether this is a notification somebody timed by hand: a
// reminder on an event they planned, the daily prayer reminder whose hour they
// set, or a birthday surprise their partner set to open at that moment.
//
// Those are not the app interrupting them, so neither the cap nor quiet hours
// applies. A ceiling meant to stop the app becoming background noise should
// never eat the one thing somebody explicitly asked to be told, and an
// eleven o'clock reminder for an eleven o'clock plan is wanted at eleven or
// not at all.
func AskedFor(kind string) bool {
	switch kind {
	case KindEventReminder, KindPrayerReminder, KindBirthdaySurprise:
		return true
	default:
		return false
	}
}

// InboxOnly reports whether a kind is written to the person's inbox and never
// pushed. It is news they will see when they next look, not worth a buzz, so
// it is outside the budget altogether and never counts towards it.
func InboxOnly(kind string) bool {
	switch kind {
	case KindChallengeAccepted, KindChallengeDeclined:
		return true
	default:
		return false
	}
}

// inboxOnlyKinds is InboxOnly as a list, for the queries that count pushes.
var inboxOnlyKinds = []string{KindChallengeAccepted, KindChallengeDeclined}

// ideaQuietGap is how long after any push an idea keeps quiet. An idea is the
// one notification nobody is waiting for, so it never lands on top of
// another; it is simply not sent, and the card is still there in the app.
const ideaQuietGap = 3 * time.Hour

// Quiet reports whether now falls inside a person's quiet hours, read in
// their own zone. A window that wraps midnight is the normal case.
func Quiet(p Preferences, zone *time.Location, now time.Time) bool {
	if p.QuietFrom == "" || p.QuietTo == "" {
		return false
	}
	from, okFrom := minutesOfDay(p.QuietFrom)
	to, okTo := minutesOfDay(p.QuietTo)
	if !okFrom || !okTo || from == to {
		return false
	}
	local := now.In(zone)
	at := local.Hour()*60 + local.Minute()
	if from < to {
		return at >= from && at < to
	}
	return at >= from || at < to
}

// DayStart is the person's local midnight, the point a daily cap counts from.
func DayStart(zone *time.Location, now time.Time) time.Time {
	local := now.In(zone)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, zone)
}

// OverCap reports whether this person has already had their day's worth.
func OverCap(p Preferences, sentToday int) bool {
	return p.DailyCap > 0 && sentToday >= p.DailyCap
}

func minutesOfDay(hhmm string) (int, bool) {
	if !clockTime.MatchString(hhmm) {
		return 0, false
	}
	hour := int(hhmm[0]-'0')*10 + int(hhmm[1]-'0')
	minute := int(hhmm[3]-'0')*10 + int(hhmm[4]-'0')
	return hour*60 + minute, true
}
