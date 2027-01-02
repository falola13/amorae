package notifications

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/push"
)

const (
	// studioGrace is how late a chapter may still be told of, like a birthday
	// surprise. Reading it never waits for any of this.
	studioGrace = 6 * time.Hour
	// studioDaily is the most of these one person gets in a day of their own.
	studioDaily = 2
)

// StudioCandidate is one Studio chapter its recipient has not been told of.
type StudioCandidate struct {
	ExperienceID uuid.UUID
	ReleaseID    uuid.UUID
	RecipientID  uuid.UUID
	OpensAt      time.Time
	Prefs        Preferences
	// How many of these they have had since their midnight.
	ToldToday int
}

// studioNotice is one push and every chapter it speaks for.
type studioNotice struct {
	Notification
	about []StudioCandidate
}

// forStudio is the push for whatever has just opened, one for each person
// however many opened. It says that something is there and nothing else: not
// who, what or how many, because a lock screen is not private.
func forStudio(candidates []StudioCandidate, now time.Time) []studioNotice {
	var out []studioNotice
	at := map[uuid.UUID]int{}
	for _, c := range candidates {
		if !c.Prefs.ImportantDates || c.ToldToday >= studioDaily ||
			now.Before(c.OpensAt) || !now.Before(c.OpensAt.Add(studioGrace)) {
			continue
		}
		i, known := at[c.RecipientID]
		if !known {
			i = len(out)
			at[c.RecipientID] = i
			out = append(out, studioNotice{})
		}
		out[i].about = append(out[i].about, c)
	}
	for i := range out {
		last := out[i].about[len(out[i].about)-1]
		path := "/together/studio/received/" + last.ExperienceID.String()
		if slices.ContainsFunc(out[i].about, func(c StudioCandidate) bool { return c.ExperienceID != last.ExperienceID }) {
			path = "/together/studio/received"
		}
		out[i].Notification = Notification{UserID: last.RecipientID, Kind: KindStudioRelease, Key: last.ReleaseID.String(),
			Message: push.Message{Title: "Amorae", Body: "Something is waiting for you in Amorae.", Path: path, Tag: KindStudioRelease}}
	}
	return out
}

// sendStudio tells people what has opened, inside their quiet hours and daily
// cap. Something held is tried again until it is too old to be news. Each is
// looked up once more just before it goes, because the couple may have parted
// or the rest been cancelled since this pass began.
func (w *Worker) sendStudio(ctx context.Context, now time.Time, looked *seen) (int, error) {
	candidates, err := w.repo.StudioReleases(ctx, now)
	if err != nil {
		return 0, err
	}
	looked.studio = candidates

	sent := 0
	for _, n := range forStudio(candidates, now) {
		budget, err := w.repo.BudgetFor(ctx, n.UserID, now)
		if err != nil {
			w.log.Error("reading a notification budget", "user", n.UserID, "error", err)
			looked.retry = true
			continue
		}
		if send, keep, why := budget.Allows(n.Kind, now); !send {
			if at, ok := heldUntil(why, keep, budget, now); ok {
				looked.held = append(looked.held, at)
			}
			continue
		}
		about := make([]uuid.UUID, len(n.about))
		for i, c := range n.about {
			about[i] = c.ReleaseID
		}
		ok, err := w.repo.ClaimStudioReleases(ctx, n.UserID, about, now)
		if err != nil {
			w.log.Error("claiming a studio notice", "error", err)
			looked.retry = true
			continue
		}
		if !ok {
			continue
		}
		delivered, err := w.deliver(ctx, n.Notification, now)
		if err != nil {
			w.log.Error("sending a notification", "kind", n.Kind, "user", n.UserID, "error", err)
			looked.retry = true
			if err := w.repo.ReleaseStudioClaim(ctx, n.UserID, about, now); err != nil {
				w.log.Error("giving back a studio notice", "error", err)
			}
			continue
		}
		if delivered {
			sent++
		}
	}
	return sent, nil
}

// studioDue is what may be told of: a chapter its creator wanted announced,
// not cancelled, between two people who are still a couple.
const studioDue = `
	FROM studio_releases r
	JOIN studio_experiences e ON e.id = r.experience_id
	JOIN couples c ON c.id = e.couple_id AND c.dissolved_at IS NULL
	JOIN couple_members rm ON rm.couple_id = c.id AND rm.user_id = e.recipient_id AND rm.ended_at IS NULL
	JOIN couple_members cm ON cm.couple_id = c.id AND cm.user_id = e.creator_id AND cm.ended_at IS NULL
	WHERE r.notify AND r.notified_at IS NULL AND r.cancelled_at IS NULL AND e.discovery_at IS NOT NULL`

// StudioReleases is the untold chapters that opened recently enough to tell,
// or will open before the next pass is bound to run.
func (r *PostgresRepository) StudioReleases(ctx context.Context, now time.Time) ([]StudioCandidate, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT due.experience_id, due.id, due.recipient_id, due.opens_at, COALESCE(p.important_dates, true),
		       (SELECT count(*) FROM notification_sends s WHERE s.user_id = due.recipient_id AND s.kind = $3
		           AND s.sent_at >= date_trunc('day', $4::timestamptz, due.timezone))
		FROM (SELECT r.experience_id, r.id, r.position, r.opens_at, e.recipient_id, c.timezone `+studioDue+`
		        AND r.opens_at > $1 AND r.opens_at <= $2) due
		LEFT JOIN notification_preferences p ON p.user_id = due.recipient_id
		ORDER BY due.opens_at, due.position, due.id`,
		now.Add(-studioGrace), now.Add(safetyInterval), KindStudioRelease, now)
	if err != nil {
		return nil, fmt.Errorf("loading studio chapters: %w", err)
	}
	defer rows.Close()
	var out []StudioCandidate
	for rows.Next() {
		var c StudioCandidate
		if err := rows.Scan(&c.ExperienceID, &c.ReleaseID, &c.RecipientID, &c.OpensAt, &c.Prefs.ImportantDates, &c.ToldToday); err != nil {
			return nil, fmt.Errorf("scanning a studio chapter: %w", err)
		}
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading studio chapters: %w", err)
	}
	return out, nil
}

// ClaimStudioReleases marks them told, if they still may be, and says whether
// there was anything left to claim. Two workers can't both be told yes.
func (r *PostgresRepository) ClaimStudioReleases(ctx context.Context, recipientID uuid.UUID, ids []uuid.UUID, at time.Time) (bool, error) {
	tag, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE studio_releases u SET notified_at = $3
		FROM (SELECT r.experience_id, r.id `+studioDue+` AND e.recipient_id = $1 AND r.id = ANY($2) AND r.opens_at <= $3) due
		WHERE u.experience_id = due.experience_id AND u.id = due.id AND u.notified_at IS NULL`, recipientID, ids, at)
	if err != nil {
		return false, fmt.Errorf("claiming studio chapters: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}

// ReleaseStudioClaim undoes a claim whose send did not work.
func (r *PostgresRepository) ReleaseStudioClaim(ctx context.Context, recipientID uuid.UUID, ids []uuid.UUID, at time.Time) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE studio_releases u SET notified_at = NULL FROM studio_experiences e
		WHERE e.id = u.experience_id AND e.recipient_id = $1 AND u.id = ANY($2) AND u.notified_at = $3`, recipientID, ids, at); err != nil {
		return fmt.Errorf("giving back studio chapters: %w", err)
	}
	return nil
}
