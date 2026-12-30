package yearbook

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

type PostgresRepository struct {
	db *database.DB
}

func NewPostgresRepository(db *database.DB) *PostgresRepository {
	return &PostgresRepository{db: db}
}

// Timezone is the zone the couple's calendar runs in.
func (r *PostgresRepository) Timezone(ctx context.Context, coupleID uuid.UUID) (string, error) {
	var timezone string
	if err := r.db.Q(ctx).QueryRow(ctx, `SELECT timezone FROM couples WHERE id = $1`, coupleID).Scan(&timezone); err != nil {
		return "", fmt.Errorf("loading the couple: %w", err)
	}
	return timezone, nil
}

// daysCTE is every calendar day, the couple's own (DEC-27), on which either
// of them did something in the app: prayed, answered, asked for prayer,
// wrote a note or in the journal, kept a memory, or did a challenge day.
// One row a day however much happened on it.
const daysCTE = `
WITH days AS (
	SELECT pc.prayed_on AS d
	FROM prayer_completions pc
	JOIN prayer_points p ON p.id = pc.point_id
	JOIN prayer_weeks w ON w.id = p.week_id
	WHERE w.couple_id = $1
	UNION
	SELECT a.asked_on FROM daily_answers a WHERE a.couple_id = $1
	UNION
	SELECT pr.asked_on FROM prayer_requests pr WHERE pr.couple_id = $1
	UNION
	SELECT a.date FROM appreciations a WHERE a.couple_id = $1
	UNION
	SELECT j.date FROM journal_entries j WHERE j.couple_id = $1
	UNION
	SELECT (m.created_at AT TIME ZONE c.timezone)::date
	FROM memories m
	JOIN couples c ON c.id = m.couple_id
	WHERE m.couple_id = $1
	UNION
	SELECT (cp.marked_at AT TIME ZONE c.timezone)::date
	FROM challenge_progress cp
	JOIN challenge_days cd ON cd.id = cp.day_id
	JOIN challenges ch ON ch.id = cd.challenge_id
	JOIN couples c ON c.id = ch.couple_id
	WHERE ch.couple_id = $1 AND cp.mark = 'done' AND cp.marked_at IS NOT NULL
)
`

// Years is every calendar year with a day in it, newest first.
func (r *PostgresRepository) Years(ctx context.Context, coupleID uuid.UUID) ([]int, error) {
	rows, err := r.db.Q(ctx).Query(ctx, daysCTE+`
		SELECT DISTINCT EXTRACT(YEAR FROM d)::int FROM days ORDER BY 1 DESC
	`, coupleID)
	if err != nil {
		return nil, fmt.Errorf("loading the years: %w", err)
	}
	defer rows.Close()

	out := []int{}
	for rows.Next() {
		var y int
		if err := rows.Scan(&y); err != nil {
			return nil, fmt.Errorf("scanning a year: %w", err)
		}
		out = append(out, y)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading the years: %w", err)
	}
	return out, nil
}

// Months is how many days of each month, from `from` up to but not including
// `to`, had something on them: the fullest month first, the earlier of two
// equal ones before the later.
func (r *PostgresRepository) Months(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Month, error) {
	rows, err := r.db.Q(ctx).Query(ctx, daysCTE+`
		SELECT to_char(d, 'YYYY-MM'), count(*)
		FROM days
		WHERE d >= $2 AND d < $3
		GROUP BY 1
		ORDER BY 2 DESC, 1
	`, coupleID, from, to)
	if err != nil {
		return nil, fmt.Errorf("counting the months: %w", err)
	}
	defer rows.Close()

	out := []Month{}
	for rows.Next() {
		var m Month
		if err := rows.Scan(&m.Month, &m.Days); err != nil {
			return nil, fmt.Errorf("scanning a month: %w", err)
		}
		out = append(out, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("counting the months: %w", err)
	}
	return out, nil
}

// Counts is the year in numbers, on days from `from` up to but not including
// `to`. `today` keeps a plan still ahead from counting as one that happened.
// Each source is read the way the anniversary's year and the timeline read
// it. Days is left to Months.
func (r *PostgresRepository) Counts(ctx context.Context, coupleID uuid.UUID, from, to, today time.Time) (Counts, error) {
	var n Counts
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT
		  (SELECT count(*) FROM prayer_completions pc
		     JOIN prayer_points p ON p.id = pc.point_id
		     JOIN prayer_weeks w ON w.id = p.week_id
		    WHERE w.couple_id = $1 AND pc.prayed_on >= $2 AND pc.prayed_on < $3),
		  (SELECT count(*) FROM prayer_weeks w
		    WHERE w.couple_id = $1 AND w.status = 'published'
		      AND w.week_start >= $2 AND w.week_start < $3),
		  (SELECT count(*) FROM prayer_points p
		     JOIN prayer_weeks w ON w.id = p.week_id
		    WHERE w.couple_id = $1 AND p.answered_at IS NOT NULL
		      AND (p.answered_at AT TIME ZONE c.timezone)::date >= $2
		      AND (p.answered_at AT TIME ZONE c.timezone)::date < $3),
		  (SELECT count(*) FROM prayer_requests pr
		    WHERE pr.couple_id = $1 AND pr.prayed_at IS NOT NULL
		      AND pr.asked_on >= $2 AND pr.asked_on < $3),
		  (SELECT count(*) FROM daily_answers a
		     JOIN daily_answers b ON b.couple_id = a.couple_id AND b.asked_on = a.asked_on
		                         AND b.author_id <> a.author_id AND a.id < b.id
		    WHERE a.couple_id = $1 AND a.asked_on >= $2 AND a.asked_on < $3),
		  (SELECT count(*) FROM daily_answers a
		    WHERE a.couple_id = $1 AND a.verdict = 'spot_on'
		      AND a.asked_on >= $2 AND a.asked_on < $3),
		  (SELECT count(*) FROM memories m
		    WHERE m.couple_id = $1 AND m.date >= $2 AND m.date < $3),
		  (SELECT count(*) FROM events e
		    WHERE e.couple_id = $1 AND e.date >= $2 AND e.date < $3
		      AND (e.done OR (NOT e.didnt_happen AND e.date < $4))),
		  (SELECT count(*) FROM challenges ch
		    WHERE ch.couple_id = $1 AND ch.status = 'finished' AND ch.ended_at IS NOT NULL
		      AND (ch.proposed_at IS NULL OR ch.response = 'accepted')
		      AND (ch.ended_at AT TIME ZONE c.timezone)::date >= $2
		      AND (ch.ended_at AT TIME ZONE c.timezone)::date < $3),
		  (SELECT count(*) FROM appreciations a
		    WHERE a.couple_id = $1 AND a.date >= $2 AND a.date < $3),
		  (SELECT count(*) FROM journal_entries j
		    WHERE j.couple_id = $1 AND j.date >= $2 AND j.date < $3),
		  (SELECT count(*) FROM goals g
		    WHERE g.couple_id = $1 AND g.done
		      AND (g.updated_at AT TIME ZONE c.timezone)::date >= $2
		      AND (g.updated_at AT TIME ZONE c.timezone)::date < $3)
		FROM couples c
		WHERE c.id = $1
	`, coupleID, from, to, today).Scan(
		&n.Prayed, &n.PrayerWeeks, &n.Answered, &n.Requests, &n.Questions, &n.SpotOn,
		&n.Memories, &n.Plans, &n.Challenges, &n.Notes, &n.Journal, &n.Goals,
	)
	if err != nil {
		return Counts{}, fmt.Errorf("counting the year: %w", err)
	}
	return n, nil
}

// First is the earliest thing of the year, or nil when there is nothing. Two
// on one day are settled in the order written here.
func (r *PostgresRepository) First(ctx context.Context, coupleID uuid.UUID, from, to, today time.Time) (*First, error) {
	var f First
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT type, title, date FROM (
			SELECT 'question'::text AS type, a.question AS title, a.asked_on AS date, 1 AS rank
			FROM daily_answers a
			JOIN daily_answers b ON b.couple_id = a.couple_id AND b.asked_on = a.asked_on
			                    AND b.author_id <> a.author_id AND a.id < b.id
			WHERE a.couple_id = $1
			UNION ALL
			SELECT 'prayer', p.title, pc.prayed_on, 2
			FROM prayer_completions pc
			JOIN prayer_points p ON p.id = pc.point_id
			JOIN prayer_weeks w ON w.id = p.week_id
			WHERE w.couple_id = $1
			UNION ALL
			SELECT 'memory', m.title, m.date, 3 FROM memories m WHERE m.couple_id = $1
			UNION ALL
			SELECT 'plan', e.title, e.date, 4 FROM events e
			WHERE e.couple_id = $1 AND (e.done OR (NOT e.didnt_happen AND e.date < $4))
			UNION ALL
			SELECT 'note', '', a.date, 5 FROM appreciations a WHERE a.couple_id = $1
			UNION ALL
			SELECT 'journal', '', j.date, 6 FROM journal_entries j WHERE j.couple_id = $1
		) f
		WHERE date >= $2 AND date < $3
		ORDER BY date, rank, title
		LIMIT 1
	`, coupleID, from, to, today).Scan(&f.Type, &f.Title, &f.Date)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("finding the first: %w", err)
	}
	return &f, nil
}

// Questions is every day's question both of them answered, oldest first. A
// day only one of them answered is never read: its answer is still sealed.
func (r *PostgresRepository) Questions(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Question, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT a.asked_on, a.question, a.author_id, a.text, b.author_id, b.text
		FROM daily_answers a
		JOIN daily_answers b ON b.couple_id = a.couple_id AND b.asked_on = a.asked_on
		                    AND b.author_id <> a.author_id AND a.id < b.id
		WHERE a.couple_id = $1 AND a.asked_on >= $2 AND a.asked_on < $3
		ORDER BY a.asked_on
	`, coupleID, from, to)
	if err != nil {
		return nil, fmt.Errorf("loading the questions: %w", err)
	}
	defer rows.Close()

	out := []Question{}
	for rows.Next() {
		var q Question
		if err := rows.Scan(&q.AskedOn, &q.Question,
			&q.Answers[0].AuthorID, &q.Answers[0].Text,
			&q.Answers[1].AuthorID, &q.Answers[1].Text); err != nil {
			return nil, fmt.Errorf("scanning a question: %w", err)
		}
		out = append(out, q)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading the questions: %w", err)
	}
	return out, nil
}

// Notes is every appreciation of the year, oldest first.
func (r *PostgresRepository) Notes(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Note, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, from_id, date, text
		FROM appreciations
		WHERE couple_id = $1 AND date >= $2 AND date < $3
		ORDER BY date, created_at
	`, coupleID, from, to)
	if err != nil {
		return nil, fmt.Errorf("loading the notes: %w", err)
	}
	defer rows.Close()

	out := []Note{}
	for rows.Next() {
		var n Note
		if err := rows.Scan(&n.ID, &n.FromID, &n.Date, &n.Text); err != nil {
			return nil, fmt.Errorf("scanning a note: %w", err)
		}
		out = append(out, n)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading the notes: %w", err)
	}
	return out, nil
}

// Journal is every journal entry of the year, oldest first. Both of them
// read the whole journal already.
func (r *PostgresRepository) Journal(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Entry, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, author_id, date, tag::text, text
		FROM journal_entries
		WHERE couple_id = $1 AND date >= $2 AND date < $3
		ORDER BY date, created_at
	`, coupleID, from, to)
	if err != nil {
		return nil, fmt.Errorf("loading the journal: %w", err)
	}
	defer rows.Close()

	out := []Entry{}
	for rows.Next() {
		var e Entry
		if err := rows.Scan(&e.ID, &e.AuthorID, &e.Date, &e.Tag, &e.Text); err != nil {
			return nil, fmt.Errorf("scanning a journal entry: %w", err)
		}
		out = append(out, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading the journal: %w", err)
	}
	return out, nil
}

// Answered is every prayer marked answered in the year, oldest first.
func (r *PostgresRepository) Answered(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Answered, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT p.id, p.title, COALESCE(p.answer_note, ''), (p.answered_at AT TIME ZONE c.timezone)::date
		FROM prayer_points p
		JOIN prayer_weeks w ON w.id = p.week_id
		JOIN couples c ON c.id = w.couple_id
		WHERE w.couple_id = $1 AND p.answered_at IS NOT NULL
		  AND (p.answered_at AT TIME ZONE c.timezone)::date >= $2
		  AND (p.answered_at AT TIME ZONE c.timezone)::date < $3
		ORDER BY p.answered_at
	`, coupleID, from, to)
	if err != nil {
		return nil, fmt.Errorf("loading answered prayers: %w", err)
	}
	defer rows.Close()

	out := []Answered{}
	for rows.Next() {
		var a Answered
		if err := rows.Scan(&a.ID, &a.Title, &a.Note, &a.On); err != nil {
			return nil, fmt.Errorf("scanning an answered prayer: %w", err)
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading answered prayers: %w", err)
	}
	return out, nil
}

// Photos is every memory of the year that has a photograph, oldest first.
func (r *PostgresRepository) Photos(ctx context.Context, coupleID uuid.UUID, from, to time.Time) ([]Photo, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, title, date, photo_id, updated_at
		FROM memories
		WHERE couple_id = $1 AND date >= $2 AND date < $3
		  AND COALESCE(photo_id, '') <> ''
		ORDER BY date, created_at
	`, coupleID, from, to)
	if err != nil {
		return nil, fmt.Errorf("loading the photographs: %w", err)
	}
	defer rows.Close()

	out := []Photo{}
	for rows.Next() {
		var p Photo
		if err := rows.Scan(&p.ID, &p.Title, &p.Date, &p.PhotoID, &p.Version); err != nil {
			return nil, fmt.Errorf("scanning a photograph: %w", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading the photographs: %w", err)
	}
	return out, nil
}

// Kept is the stored picks for that year, or nil when none have been made.
func (r *PostgresRepository) Kept(ctx context.Context, coupleID uuid.UUID, year int) (*Kept, error) {
	var k Kept
	var raw []byte
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT picks, source, made_on FROM year_picks WHERE couple_id = $1 AND year = $2
	`, coupleID, year).Scan(&raw, &k.Source, &k.MadeOn)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("loading the picks: %w", err)
	}
	if err := json.Unmarshal(raw, &k.Picks); err != nil {
		return nil, fmt.Errorf("reading the picks: %w", err)
	}
	return &k, nil
}

// Keep stores the picks for that year and answers with the ones that stand.
// When the two of them open the book in the same moment, the first to be
// kept stands for the day, so both read the same book: a second set made on
// the same day replaces it only when it is the model's and the first was not.
func (r *PostgresRepository) Keep(ctx context.Context, coupleID uuid.UUID, year int, k Kept, at time.Time) (Kept, error) {
	raw, err := json.Marshal(k.Picks)
	if err != nil {
		return Kept{}, fmt.Errorf("writing the picks: %w", err)
	}
	if _, err := r.db.Q(ctx).Exec(ctx, `
		INSERT INTO year_picks (couple_id, year, picks, source, made_on, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (couple_id, year) DO UPDATE
		SET picks = EXCLUDED.picks, source = EXCLUDED.source,
		    made_on = EXCLUDED.made_on, updated_at = EXCLUDED.updated_at
		WHERE year_picks.made_on <> EXCLUDED.made_on
		   OR (year_picks.source = 'rules' AND EXCLUDED.source = 'model')
	`, coupleID, year, raw, k.Source, k.MadeOn, at); err != nil {
		return Kept{}, fmt.Errorf("keeping the picks: %w", err)
	}
	stands, err := r.Kept(ctx, coupleID, year)
	if err != nil {
		return Kept{}, err
	}
	if stands == nil {
		return k, nil
	}
	return *stands, nil
}
