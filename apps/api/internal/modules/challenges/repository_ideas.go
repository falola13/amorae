package challenges

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const suggestionColumns = `
	s.id, s.couple_id, s.title, s.why, s.category, s.kind, s.days, s.measure, s.unit,
	s.daily_target, s.prompts, s.source, s.tweaks_left, s.created_at, s.expires_at`

func scanSuggestion(row pgx.Row) (Suggestion, error) {
	var s Suggestion
	err := row.Scan(&s.ID, &s.CoupleID, &s.Title, &s.Why, &s.Category, &s.Kind, &s.Days, &s.Measure, &s.Unit,
		&s.DailyTarget, &s.Prompts, &s.Source, &s.TweaksLeft, &s.CreatedAt, &s.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Suggestion{}, ErrNoSuggestion
	}
	if err != nil {
		return Suggestion{}, fmt.Errorf("reading an idea: %w", err)
	}
	return s, nil
}

// CurrentSuggestion is the couple's open idea, unless it has run out or this
// person has already said "not this one".
func (r *PostgresRepository) CurrentSuggestion(ctx context.Context, coupleID, userID uuid.UUID, now time.Time) (Suggestion, error) {
	return scanSuggestion(r.db.Q(ctx).QueryRow(ctx, `
		SELECT `+suggestionColumns+`
		FROM challenge_suggestions s
		WHERE s.couple_id = $1 AND s.status = 'open' AND s.expires_at > $3
		  AND NOT EXISTS (SELECT 1 FROM challenge_suggestion_dismissals d
		                  WHERE d.suggestion_id = s.id AND d.user_id = $2)
	`, coupleID, userID, now))
}

// OpenSuggestion is one of the couple's ideas by id, while it can still be
// acted on.
func (r *PostgresRepository) OpenSuggestion(ctx context.Context, coupleID, id uuid.UUID, now time.Time) (Suggestion, error) {
	return scanSuggestion(r.db.Q(ctx).QueryRow(ctx, `
		SELECT `+suggestionColumns+`
		FROM challenge_suggestions s
		WHERE s.couple_id = $1 AND s.id = $2 AND s.status = 'open' AND s.expires_at > $3
	`, coupleID, id, now))
}

// askedTodayQuery counts the ideas somebody asked for since the start of the
// couple's day.
const askedTodayQuery = `
	SELECT count(*)::int
	FROM challenge_suggestions s
	JOIN couples c ON c.id = s.couple_id
	WHERE s.couple_id = $1 AND s.source = 'asked'
	  AND s.created_at >= (date_trunc('day', $2 AT TIME ZONE c.timezone) AT TIME ZONE c.timezone)
`

func (r *PostgresRepository) AskedToday(ctx context.Context, coupleID uuid.UUID, now time.Time) (int, error) {
	var n int
	if err := r.db.Q(ctx).QueryRow(ctx, askedTodayQuery, coupleID, now).Scan(&n); err != nil {
		return 0, fmt.Errorf("counting today's ideas: %w", err)
	}
	return n, nil
}

// SaveSuggestion keeps a new idea as the couple's one open idea, replacing
// any other. An asked-for one is counted against perDay under the couple's
// lock, so two asks at once cannot both slip past the day's allowance.
func (r *PostgresRepository) SaveSuggestion(ctx context.Context, s Suggestion, perDay int) error {
	return r.db.InTx(ctx, func(ctx context.Context) error {
		if err := r.lockCouple(ctx, s.CoupleID); err != nil {
			return err
		}
		if s.Source == SourceAsked && perDay > 0 {
			var n int
			if err := r.db.Q(ctx).QueryRow(ctx, askedTodayQuery, s.CoupleID, s.CreatedAt).Scan(&n); err != nil {
				return fmt.Errorf("counting today's ideas: %w", err)
			}
			if n >= perDay {
				return ErrIdeasToday
			}
		}
		if _, err := r.db.Q(ctx).Exec(ctx, `
			UPDATE challenge_suggestions
			SET status = CASE WHEN expires_at <= $2 THEN 'expired' ELSE 'replaced' END,
			    closed_at = $2, updated_at = $2
			WHERE couple_id = $1 AND status = 'open'
		`, s.CoupleID, s.CreatedAt); err != nil {
			return fmt.Errorf("replacing the open idea: %w", err)
		}
		if _, err := r.db.Q(ctx).Exec(ctx, `
			INSERT INTO challenge_suggestions
				(id, couple_id, title, why, category, kind, days, measure, unit, daily_target, prompts,
				 source, tweaks_left, created_at, updated_at, expires_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14, $15)
		`, s.ID, s.CoupleID, s.Title, s.Why, s.Category, string(s.Kind), s.Days, string(s.Measure), s.Unit,
			s.DailyTarget, s.Prompts, s.Source, s.TweaksLeft, s.CreatedAt, s.ExpiresAt); err != nil {
			return fmt.Errorf("keeping an idea: %w", err)
		}
		return nil
	})
}

// RewordSuggestion puts a reworded idea in place of an open one, spending
// one of its changes. Refused when it has none left or is no longer open.
func (r *PostgresRepository) RewordSuggestion(ctx context.Context, coupleID, id uuid.UUID, idea Idea, now time.Time) (Suggestion, error) {
	s, err := scanSuggestion(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE challenge_suggestions s
		SET title = $4, why = $5, category = $6, kind = $7, days = $8, measure = $9, unit = $10,
		    daily_target = $11, prompts = $12, tweaks_left = s.tweaks_left - 1, updated_at = $3
		WHERE s.couple_id = $1 AND s.id = $2 AND s.status = 'open' AND s.expires_at > $3 AND s.tweaks_left > 0
		RETURNING `+suggestionColumns,
		coupleID, id, now, idea.Title, idea.Why, idea.Category, string(idea.Kind), idea.Days, string(idea.Measure),
		idea.Unit, idea.DailyTarget, idea.Prompts))
	if errors.Is(err, ErrNoSuggestion) {
		// Which refusal: gone altogether, or only out of changes.
		if open, gerr := r.OpenSuggestion(ctx, coupleID, id, now); gerr == nil && open.TweaksLeft <= 0 {
			return Suggestion{}, ErrNoTweaksLeft
		}
	}
	return s, err
}

// DismissSuggestion records this person's "not this one"; once everyone
// still in the couple has said it, the idea is closed.
func (r *PostgresRepository) DismissSuggestion(ctx context.Context, coupleID, userID, id uuid.UUID, now time.Time) error {
	return r.db.InTx(ctx, func(ctx context.Context) error {
		if _, err := r.OpenSuggestion(ctx, coupleID, id, now); err != nil {
			return err
		}
		if _, err := r.db.Q(ctx).Exec(ctx, `
			INSERT INTO challenge_suggestion_dismissals (suggestion_id, user_id, created_at)
			VALUES ($1, $2, $3)
			ON CONFLICT DO NOTHING
		`, id, userID, now); err != nil {
			return fmt.Errorf("letting an idea go: %w", err)
		}
		if _, err := r.db.Q(ctx).Exec(ctx, `
			UPDATE challenge_suggestions s
			SET status = 'dismissed', closed_at = $2, updated_at = $2
			WHERE s.id = $1 AND s.status = 'open'
			  AND NOT EXISTS (
			        SELECT 1 FROM couple_members m
			        WHERE m.couple_id = s.couple_id AND m.ended_at IS NULL
			          AND NOT EXISTS (SELECT 1 FROM challenge_suggestion_dismissals d
			                          WHERE d.suggestion_id = s.id AND d.user_id = m.user_id))
		`, id, now); err != nil {
			return fmt.Errorf("closing an idea: %w", err)
		}
		return nil
	})
}

// takeSuggestion closes an open idea as taken, pointing at the challenge it
// became. Runs inside Start's transaction: an idea that has gone meanwhile
// undoes the challenge with it.
func (r *PostgresRepository) takeSuggestion(ctx context.Context, coupleID, id, challengeID uuid.UUID, now time.Time) error {
	tag, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE challenge_suggestions
		SET status = 'taken', challenge_id = $3, closed_at = $4, updated_at = $4
		WHERE id = $2 AND couple_id = $1 AND status = 'open' AND expires_at > $4
	`, coupleID, id, challengeID, now)
	if err != nil {
		return fmt.Errorf("taking an idea: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNoSuggestion
	}
	return nil
}

// historyMonths is how far back an idea looks at what the couple has done.
const historyMonths = 12

// BriefFacts gathers what an idea may be written from (see Brief), and
// nothing else: titles and shapes of challenges, never a mark, a note or a
// number anyone recorded.
func (r *PostgresRepository) BriefFacts(ctx context.Context, coupleID uuid.UUID, now time.Time) (BriefFacts, error) {
	var f BriefFacts
	if err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT ($2 AT TIME ZONE c.timezone)::date,
		       -- Faith content only when everyone still in the couple said yes to it.
		       NOT EXISTS (
		           SELECT 1 FROM couple_members m
		           WHERE m.couple_id = c.id AND m.ended_at IS NULL
		             AND NOT EXISTS (SELECT 1 FROM user_consents uc
		                             WHERE uc.user_id = m.user_id AND uc.kind = 'faith_content'))
		FROM couples c WHERE c.id = $1
	`, coupleID, now).Scan(&f.Today, &f.FaithWelcome); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return BriefFacts{}, ErrNotFound
		}
		return BriefFacts{}, fmt.Errorf("reading the couple's day: %w", err)
	}

	since := now.AddDate(0, -historyMonths, 0)
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT ch.title, ch.category, ch.measure,
		       (SELECT count(*) FROM challenge_days d WHERE d.challenge_id = ch.id)::int,
		       CASE ch.status WHEN 'finished' THEN 'finished'
		                      WHEN 'declined' THEN 'declined'
		                      WHEN 'active' THEN 'going now'
		                      WHEN 'proposed' THEN 'waiting for a yes'
		                      ELSE 'ended early' END
		FROM challenges ch
		WHERE ch.couple_id = $1 AND ch.created_at >= $2
		  -- A withdrawn proposal is nothing they did or turned down.
		  AND NOT (ch.status = 'ended' AND ch.proposed_at IS NOT NULL AND ch.response IS NULL)
		ORDER BY ch.created_at DESC
		LIMIT 30
	`, coupleID, since)
	if err != nil {
		return BriefFacts{}, fmt.Errorf("reading challenge history: %w", err)
	}
	for rows.Next() {
		var p PastChallenge
		if err := rows.Scan(&p.Title, &p.Category, &p.Measure, &p.Days, &p.Outcome); err != nil {
			rows.Close()
			return BriefFacts{}, fmt.Errorf("reading challenge history: %w", err)
		}
		f.History = append(f.History, p)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return BriefFacts{}, fmt.Errorf("reading challenge history: %w", err)
	}

	if f.LetGo, err = r.strings(ctx, `
		SELECT title FROM challenge_suggestions
		WHERE couple_id = $1 AND status IN ('dismissed', 'expired') AND created_at >= $2
		ORDER BY created_at DESC LIMIT 10
	`, coupleID, since); err != nil {
		return BriefFacts{}, fmt.Errorf("reading ideas let go: %w", err)
	}
	if f.Goals, err = r.strings(ctx, `
		SELECT title FROM goals WHERE couple_id = $1 AND NOT done
		ORDER BY created_at DESC LIMIT 10
	`, coupleID); err != nil {
		return BriefFacts{}, fmt.Errorf("reading goals: %w", err)
	}
	if f.RecentCategories, err = r.strings(ctx, `
		SELECT category FROM challenge_suggestions
		WHERE couple_id = $1 ORDER BY created_at DESC LIMIT 2
	`, coupleID); err != nil {
		return BriefFacts{}, fmt.Errorf("reading recent ideas: %w", err)
	}
	return f, nil
}

func (r *PostgresRepository) strings(ctx context.Context, query string, args ...any) ([]string, error) {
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

// ExpireSuggestions closes every open idea whose time has run out.
func (r *PostgresRepository) ExpireSuggestions(ctx context.Context, now time.Time) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE challenge_suggestions SET status = 'expired', closed_at = $1, updated_at = $1
		WHERE status = 'open' AND expires_at <= $1
	`, now); err != nil {
		return fmt.Errorf("expiring ideas: %w", err)
	}
	return nil
}

// liveCouple is a couple still together with somebody in it.
const liveCouple = `c.dissolved_at IS NULL
	AND EXISTS (SELECT 1 FROM couple_members m WHERE m.couple_id = c.id AND m.ended_at IS NULL)`

// UnscheduledCouples is every live couple that has no next idea booked yet.
func (r *PostgresRepository) UnscheduledCouples(ctx context.Context, now time.Time) ([]IdeaCouple, error) {
	return r.ideaCouples(ctx, `
		WHERE `+liveCouple+`
		  AND NOT EXISTS (SELECT 1 FROM challenge_idea_schedule s WHERE s.couple_id = c.id)
	`, now)
}

// DueCouples is every live couple whose next idea is due, with what decides
// whether one can be given now.
func (r *PostgresRepository) DueCouples(ctx context.Context, now time.Time) ([]IdeaCouple, error) {
	return r.ideaCouples(ctx, `
		JOIN challenge_idea_schedule s ON s.couple_id = c.id AND s.next_at <= $1
		WHERE `+liveCouple, now)
}

func (r *PostgresRepository) ideaCouples(ctx context.Context, where string, now time.Time) ([]IdeaCouple, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT c.id, c.timezone,
		       EXISTS (SELECT 1 FROM couple_members m
		               LEFT JOIN notification_preferences p ON p.user_id = m.user_id
		               WHERE m.couple_id = c.id AND m.ended_at IS NULL
		                 AND COALESCE(p.challenge_ideas, true)),
		       EXISTS (SELECT 1 FROM challenge_suggestions o
		               WHERE o.couple_id = c.id AND o.status = 'open' AND o.expires_at > $1),
		       EXISTS (SELECT 1 FROM challenges ch
		               WHERE ch.couple_id = c.id AND ch.ai AND ch.status IN ('active', 'proposed'))
		FROM couples c
	`+where, now)
	if err != nil {
		return nil, fmt.Errorf("finding couples for ideas: %w", err)
	}
	defer rows.Close()
	var out []IdeaCouple
	for rows.Next() {
		var c IdeaCouple
		if err := rows.Scan(&c.ID, &c.Timezone, &c.WantsIdeas, &c.HasOpen, &c.AIRunning); err != nil {
			return nil, fmt.Errorf("finding couples for ideas: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// ScheduleIdea books a couple's next idea for `at`.
func (r *PostgresRepository) ScheduleIdea(ctx context.Context, coupleID uuid.UUID, at, now time.Time) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `
		INSERT INTO challenge_idea_schedule (couple_id, next_at, updated_at)
		VALUES ($1, $2, $3)
		ON CONFLICT (couple_id) DO UPDATE SET next_at = EXCLUDED.next_at, updated_at = EXCLUDED.updated_at
	`, coupleID, at, now); err != nil {
		return fmt.Errorf("booking the next idea: %w", err)
	}
	return nil
}

// NextIdeaDue is the soonest booked idea of any live couple; zero when none
// is booked.
func (r *PostgresRepository) NextIdeaDue(ctx context.Context) (time.Time, error) {
	var at *time.Time
	if err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT min(s.next_at) FROM challenge_idea_schedule s
		JOIN couples c ON c.id = s.couple_id
		WHERE `+liveCouple).Scan(&at); err != nil {
		return time.Time{}, fmt.Errorf("finding the next idea: %w", err)
	}
	if at == nil {
		return time.Time{}, nil
	}
	return *at, nil
}
