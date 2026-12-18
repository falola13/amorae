package prayers

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// SuggestionFacts is what the database holds that suggestions are written
// from: titles and the words of requests, nothing else (see SuggestionBrief).
type SuggestionFacts struct {
	ThisWeek    []string
	RecentWeeks []string
	Answered    []string
	Requests    []BriefRequest
	Events      []BriefEvent
	Goals       []string
	Challenges  []string
}

const (
	// How far back each kind of fact reaches.
	recentWeeksBack  = 4
	answeredDaysBack = 60
	requestsDaysBack = 14
	eventsDaysAhead  = 14
)

// SpendSuggestion counts one more ask against the couple's day, unless the
// day's allowance is already used up (false). One statement, so two asks at
// once cannot both slip past the limit.
func (r *PostgresRepository) SpendSuggestion(ctx context.Context, coupleID uuid.UUID, day time.Time, limit int) (bool, error) {
	var uses int
	err := r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO ai_usage (couple_id, kind, day, uses) VALUES ($1, $2, $3, 1)
		ON CONFLICT (couple_id, kind, day) DO UPDATE SET uses = ai_usage.uses + 1
		WHERE ai_usage.uses < $4
		RETURNING uses
	`, coupleID, suggestionKind, day, limit).Scan(&uses)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		return false, fmt.Errorf("counting a suggestion: %w", err)
	}
	return true, nil
}

// RefundSuggestion gives an ask back when nothing came of it.
func (r *PostgresRepository) RefundSuggestion(ctx context.Context, coupleID uuid.UUID, day time.Time) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE ai_usage SET uses = GREATEST(uses - 1, 0)
		WHERE couple_id = $1 AND kind = $2 AND day = $3
	`, coupleID, suggestionKind, day); err != nil {
		return fmt.Errorf("giving back a suggestion: %w", err)
	}
	return nil
}

// SuggestionFacts reads the couple's recent prayers, requests, events, goals
// and challenges. These tables belong to other modules; like the other
// read-only cross-module queries here it reads them directly, and only the
// titles (and the words of a request) leave this function. today is the
// couple's own date and weekStart their Sunday; asker decides which requests
// are "mine" and which of their own private events may be named.
func (r *PostgresRepository) SuggestionFacts(
	ctx context.Context, coupleID, asker uuid.UUID, today, weekStart, now time.Time,
) (SuggestionFacts, error) {
	var f SuggestionFacts

	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT p.title, w.week_start = $2
		FROM prayer_points p JOIN prayer_weeks w ON w.id = p.week_id
		WHERE w.couple_id = $1 AND w.week_start >= $3 AND w.week_start <= $2
		ORDER BY w.week_start DESC, p.position
		LIMIT 60
	`, coupleID, weekStart, weekStart.AddDate(0, 0, -7*recentWeeksBack))
	if err != nil {
		return f, fmt.Errorf("reading the week's prayers: %w", err)
	}
	for rows.Next() {
		var title string
		var current bool
		if err := rows.Scan(&title, &current); err != nil {
			rows.Close()
			return f, fmt.Errorf("reading the week's prayers: %w", err)
		}
		if current {
			f.ThisWeek = append(f.ThisWeek, title)
		} else {
			f.RecentWeeks = append(f.RecentWeeks, title)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return f, fmt.Errorf("reading the week's prayers: %w", err)
	}

	if f.Answered, err = r.titles(ctx, `
		SELECT p.title FROM prayer_points p JOIN prayer_weeks w ON w.id = p.week_id
		WHERE w.couple_id = $1 AND p.answered_at >= $2
		ORDER BY p.answered_at DESC LIMIT 10
	`, coupleID, now.AddDate(0, 0, -answeredDaysBack)); err != nil {
		return f, fmt.Errorf("reading answered prayers: %w", err)
	}

	reqs, err := r.db.Q(ctx).Query(ctx, `
		SELECT text, author_id = $2 FROM prayer_requests
		WHERE couple_id = $1 AND asked_on >= $3 AND asked_on <= $4
		ORDER BY asked_on DESC, created_at DESC LIMIT 15
	`, coupleID, asker, today.AddDate(0, 0, -requestsDaysBack), today)
	if err != nil {
		return f, fmt.Errorf("reading prayer requests: %w", err)
	}
	for reqs.Next() {
		var q BriefRequest
		if err := reqs.Scan(&q.Text, &q.Mine); err != nil {
			reqs.Close()
			return f, fmt.Errorf("reading prayer requests: %w", err)
		}
		f.Requests = append(f.Requests, q)
	}
	reqs.Close()
	if err := reqs.Err(); err != nil {
		return f, fmt.Errorf("reading prayer requests: %w", err)
	}

	evs, err := r.db.Q(ctx).Query(ctx, `
		SELECT title, (date - $3::date)
		FROM events
		WHERE couple_id = $1 AND date >= $3::date AND date <= $3::date + $4::int
		  AND NOT done AND NOT didnt_happen
		  -- Somebody else's private event is not this person's to share.
		  AND (kind = 'together' OR created_by = $2)
		ORDER BY date, created_at LIMIT 10
	`, coupleID, asker, today, eventsDaysAhead)
	if err != nil {
		return f, fmt.Errorf("reading events: %w", err)
	}
	for evs.Next() {
		var e BriefEvent
		if err := evs.Scan(&e.Title, &e.InDays); err != nil {
			evs.Close()
			return f, fmt.Errorf("reading events: %w", err)
		}
		f.Events = append(f.Events, e)
	}
	evs.Close()
	if err := evs.Err(); err != nil {
		return f, fmt.Errorf("reading events: %w", err)
	}

	if f.Goals, err = r.titles(ctx, `
		SELECT title FROM goals WHERE couple_id = $1 AND NOT done
		ORDER BY created_at DESC LIMIT 8
	`, coupleID); err != nil {
		return f, fmt.Errorf("reading goals: %w", err)
	}
	if f.Challenges, err = r.titles(ctx, `
		SELECT title FROM challenges WHERE couple_id = $1 AND status = 'active'
		ORDER BY created_at DESC LIMIT 3
	`, coupleID); err != nil {
		return f, fmt.Errorf("reading challenges: %w", err)
	}
	return f, nil
}

func (r *PostgresRepository) titles(ctx context.Context, query string, args ...any) ([]string, error) {
	rows, err := r.db.Q(ctx).Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
