package notifications

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/push"
)

// surpriseGrace is how late an opening may still be told: after longer down
// than this it is stale, and they find it in the app.
const surpriseGrace = 6 * time.Hour

// SurpriseCandidate is one birthday note or moment not yet told about.
// Reasons are never candidates; the day's own greeting covers them.
type SurpriseCandidate struct {
	ID          uuid.UUID
	RecipientID uuid.UUID
	// "note" or "moment".
	Kind        string
	PartnerName string
	// A calendar date.
	Birthday time.Time
	OpensAt  time.Time
	// The couple's zone.
	Timezone string
	Prefs    Preferences
}

// ForSurprise is the push for one that has just opened. It never carries the
// text: a lock screen is not private.
func ForSurprise(c SurpriseCandidate, now time.Time) (Notification, bool) {
	if !c.Prefs.ImportantDates || now.Before(c.OpensAt) || !now.Before(c.OpensAt.Add(surpriseGrace)) {
		return Notification{}, false
	}
	var message push.Message
	switch c.Kind {
	case "note":
		local := c.OpensAt.In(zoneOrUTC(c.Timezone))
		opened := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
		body := "Tomorrow is your birthday."
		if days := int(c.Birthday.Sub(opened).Hours() / 24); days > 1 {
			body = fmt.Sprintf("%d days to your birthday.", days)
		}
		message = push.Message{Title: "A note from " + firstName(c.PartnerName), Body: body, Path: "/"}
	case "moment":
		message = push.Message{
			Title: firstName(c.PartnerName),
			Body:  "Something just opened for you.",
			Path:  "/together/birthday",
		}
	default:
		return Notification{}, false
	}
	// Its own tag, so one moment never silently replaces another on the screen.
	message.Tag = KindBirthdaySurprise + ":" + c.ID.String()
	return Notification{UserID: c.RecipientID, Kind: KindBirthdaySurprise, Key: c.ID.String(), Message: message}, true
}

// sendSurprises tells each recipient what has just opened. No budget is read:
// neither quiet hours, the daily cap nor any spacing holds these back. Each is
// marked after its one attempt; one that errored is left for the next pass.
func (w *Worker) sendSurprises(ctx context.Context, now time.Time, looked *seen) (int, error) {
	candidates, err := w.repo.Surprises(ctx, now)
	if err != nil {
		return 0, err
	}
	looked.surprises = candidates

	sent := 0
	for _, c := range candidates {
		if c.OpensAt.After(now) {
			continue
		}
		if n, ok := ForSurprise(c, now); ok {
			delivered, err := w.deliver(ctx, n, now)
			if err != nil {
				w.log.Error("sending a notification", "kind", n.Kind, "user", n.UserID, "error", err)
				looked.retry = true
				continue
			}
			if delivered {
				sent++
			}
		}
		if err := w.repo.MarkSurpriseNotified(ctx, c.ID, now); err != nil {
			w.log.Error("marking a surprise notified", "error", err)
			looked.retry = true
		}
	}
	return sent, nil
}

// Surprises is the untold notes and moments that have opened recently enough
// to tell, or will open before the next pass is bound to run. Only between two
// people who are still a couple.
func (r *PostgresRepository) Surprises(ctx context.Context, now time.Time) ([]SurpriseCandidate, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT s.id, s.recipient_id, s.kind, a.display_name, s.birthday, s.opens_at, c.timezone,
		       COALESCE(p.important_dates, true)
		FROM birthday_surprises s
		JOIN couples c ON c.id = s.couple_id
		JOIN couple_members rm ON rm.couple_id = c.id AND rm.user_id = s.recipient_id AND rm.ended_at IS NULL
		JOIN couple_members am ON am.couple_id = c.id AND am.user_id = s.author_id AND am.ended_at IS NULL
		JOIN users a ON a.id = s.author_id
		JOIN users r ON r.id = s.recipient_id
		LEFT JOIN notification_preferences p ON p.user_id = s.recipient_id
		WHERE s.notified_at IS NULL AND s.kind IN ('note', 'moment')
		  -- Only for the birthday they still have: if the date was changed
		  -- after these were written, they no longer ping.
		  AND (
		    (EXTRACT(MONTH FROM s.birthday) = r.birth_month AND EXTRACT(DAY FROM s.birthday) = r.birth_day)
		    OR (r.birth_month = 2 AND r.birth_day = 29 AND EXTRACT(MONTH FROM s.birthday) IN (2, 3))
		  )
		  AND s.opens_at > $1 AND s.opens_at <= $2
		ORDER BY s.opens_at
	`, now.Add(-surpriseGrace), now.Add(safetyInterval))
	if err != nil {
		return nil, fmt.Errorf("loading birthday surprises: %w", err)
	}
	defer rows.Close()

	var out []SurpriseCandidate
	for rows.Next() {
		var s SurpriseCandidate
		if err := rows.Scan(&s.ID, &s.RecipientID, &s.Kind, &s.PartnerName, &s.Birthday, &s.OpensAt,
			&s.Timezone, &s.Prefs.ImportantDates); err != nil {
			return nil, fmt.Errorf("scanning a birthday surprise: %w", err)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading birthday surprises: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) MarkSurpriseNotified(ctx context.Context, id uuid.UUID, at time.Time) error {
	if _, err := r.db.Q(ctx).Exec(ctx,
		`UPDATE birthday_surprises SET notified_at = $2 WHERE id = $1`, id, at); err != nil {
		return fmt.Errorf("marking a surprise notified: %w", err)
	}
	return nil
}
