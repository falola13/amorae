package notifications

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/push"
)

// letterReminderDays is how long before a birthday its letter is asked after:
// time enough still to write it.
const letterReminderDays = 3

// BirthdayCandidate is one person with a birthday saved, and the partner who
// might write to them. ForImportantDates only ever tells the partner about the
// day; these are the two things it doesn't say.
type BirthdayCandidate struct {
	UserID uuid.UUID
	Name   string
	// Zero when there is no partner.
	PartnerID   uuid.UUID
	PartnerName string
	// The couple's zone.
	Timezone string
	// Month and day are what matter; the year is a placeholder.
	Date time.Time
	// The dates, from today on, that the partner has a letter waiting to open.
	LetterDates  []time.Time
	Prefs        Preferences
	PartnerPrefs Preferences
}

// hasLetter reports whether one is written for that birthday.
func (c BirthdayCandidate) hasLetter(on time.Time) bool {
	for _, d := range c.LetterDates {
		if d.Format(time.DateOnly) == on.Format(time.DateOnly) {
			return true
		}
	}
	return false
}

// ForBirthday is what is due this pass: the birthday person's own greeting on
// the day, or the partner's reminder a few days before while there is no
// letter. Both wait for the morning and stay due for the rest of it.
func ForBirthday(c BirthdayCandidate, now time.Time) []Notification {
	zone := zoneOrUTC(c.Timezone)
	local := now.In(zone)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, zone)
	if local.Before(today.Add(reminderMorning * time.Hour)) {
		return nil
	}

	var due []Notification
	if OccursOn(c.Date, today) && c.Prefs.ImportantDates {
		body := "Your day is waiting in Amorae."
		if c.hasLetter(today) {
			body = firstName(c.PartnerName) + " left you a letter."
		}
		due = append(due, Notification{
			UserID: c.UserID,
			Kind:   KindBirthdayToday,
			Key:    today.Format(time.DateOnly),
			Message: push.Message{
				Title: "Happy birthday",
				Body:  body,
				Path:  "/together/birthday",
				Tag:   KindBirthdayToday,
			},
		})
	}

	on := today.AddDate(0, 0, letterReminderDays)
	if c.PartnerID != uuid.Nil && OccursOn(c.Date, on) && !c.hasLetter(on) && c.PartnerPrefs.ImportantDates {
		due = append(due, Notification{
			UserID: c.PartnerID,
			Kind:   KindBirthdayLetterReminder,
			Key:    on.Format(time.DateOnly),
			Message: push.Message{
				Title: fmt.Sprintf("%s’s birthday is in %d days", firstName(c.Name), letterReminderDays),
				Body:  "Write a letter that opens on the day.",
				Path:  "/together/birthday/letter",
				Tag:   KindBirthdayLetterReminder,
			},
		})
	}
	return due
}

func firstName(displayName string) string {
	if parts := strings.Fields(displayName); len(parts) > 0 {
		return parts[0]
	}
	return displayName
}

// Birthdays is everyone in a live couple who has saved a birthday, with their
// partner if there is one. Which day it is gets decided in Go (ForBirthday),
// so leap years are handled in one place.
func (r *PostgresRepository) Birthdays(ctx context.Context, now time.Time) ([]BirthdayCandidate, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT u.id, u.display_name,
		       COALESCE(other.id, '00000000-0000-0000-0000-000000000000'::uuid),
		       COALESCE(other.display_name, ''),
		       c.timezone,
		       make_date(2000, u.birth_month, u.birth_day),
		       ARRAY(SELECT l.opens_on FROM birthday_letters l
		              WHERE l.couple_id = c.id AND l.recipient_id = u.id AND l.author_id = other.id
		                AND l.opens_on >= ($1 AT TIME ZONE c.timezone)::date),
		       COALESCE(p.important_dates, true), COALESCE(op.important_dates, true)
		FROM couples c
		JOIN couple_members m ON m.couple_id = c.id AND m.ended_at IS NULL
		JOIN users u ON u.id = m.user_id
		LEFT JOIN couple_members om ON om.couple_id = c.id AND om.ended_at IS NULL AND om.user_id <> u.id
		LEFT JOIN users other ON other.id = om.user_id
		LEFT JOIN notification_preferences p ON p.user_id = u.id
		LEFT JOIN notification_preferences op ON op.user_id = other.id
		WHERE c.dissolved_at IS NULL AND u.birth_month IS NOT NULL
	`, now)
	if err != nil {
		return nil, fmt.Errorf("finding birthdays: %w", err)
	}
	defer rows.Close()

	var out []BirthdayCandidate
	for rows.Next() {
		var c BirthdayCandidate
		if err := rows.Scan(&c.UserID, &c.Name, &c.PartnerID, &c.PartnerName, &c.Timezone,
			&c.Date, &c.LetterDates, &c.Prefs.ImportantDates, &c.PartnerPrefs.ImportantDates); err != nil {
			return nil, fmt.Errorf("scanning a birthday: %w", err)
		}
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("finding birthdays: %w", err)
	}
	return out, nil
}
