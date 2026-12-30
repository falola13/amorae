package birthday

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const photoColumns = `id, couple_id, author_id, recipient_id, birthday, COALESCE(photo_id, ''), caption, closing, updated_at`

func scanPhoto(row pgx.Row) (Photo, error) {
	var p Photo
	err := row.Scan(&p.ID, &p.CoupleID, &p.AuthorID, &p.RecipientID, &p.Birthday, &p.PhotoID, &p.Caption, &p.Closing, &p.UpdatedAt)
	return p, err
}

// Photos is the ones whose upload finished, in the order they were chosen,
// with the one the opening ends on moved to the end.
func (r *PostgresRepository) Photos(ctx context.Context, coupleID, recipientID uuid.UUID, birthday time.Time) ([]Photo, error) {
	return r.photos(ctx, "birthday = $3", coupleID, recipientID, birthday)
}

// PastPhotos is the same for every birthday before a date.
func (r *PostgresRepository) PastPhotos(ctx context.Context, coupleID, recipientID uuid.UUID, before time.Time) ([]Photo, error) {
	return r.photos(ctx, "birthday < $3", coupleID, recipientID, before)
}

// photos takes its last condition as SQL, always one of the constants above.
func (r *PostgresRepository) photos(ctx context.Context, when string, coupleID, recipientID uuid.UUID, date time.Time) ([]Photo, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT `+photoColumns+`
		FROM birthday_photos
		WHERE couple_id = $1 AND recipient_id = $2 AND `+when+` AND photo_id IS NOT NULL
		ORDER BY birthday, closing, created_at, id
	`, coupleID, recipientID, date)
	if err != nil {
		return nil, fmt.Errorf("loading birthday photos: %w", err)
	}
	defer rows.Close()

	out := []Photo{}
	for rows.Next() {
		p, err := scanPhoto(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning a birthday photo: %w", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading birthday photos: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) Photo(ctx context.Context, coupleID, id uuid.UUID) (Photo, error) {
	p, err := scanPhoto(r.db.Q(ctx).QueryRow(ctx, `
		SELECT `+photoColumns+` FROM birthday_photos WHERE id = $1 AND couple_id = $2
	`, id, coupleID))
	return p, photoErr("loading", err)
}

func (r *PostgresRepository) AddPhoto(ctx context.Context, p Photo, at time.Time) (Photo, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Photo{}, fmt.Errorf("generating birthday photo id: %w", err)
	}
	out, err := scanPhoto(r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO birthday_photos (id, couple_id, author_id, recipient_id, birthday, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $6)
		RETURNING `+photoColumns,
		id, p.CoupleID, p.AuthorID, p.RecipientID, p.Birthday, at))
	return out, photoErr("adding", err)
}

func (r *PostgresRepository) AttachPhoto(ctx context.Context, id uuid.UUID, photoID string, at time.Time) (Photo, error) {
	p, err := scanPhoto(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE birthday_photos SET photo_id = $2, updated_at = $3 WHERE id = $1
		RETURNING `+photoColumns, id, photoID, at))
	return p, photoErr("attaching", err)
}

// CaptionPhoto leaves updated_at alone: the photograph's address is made from it.
func (r *PostgresRepository) CaptionPhoto(ctx context.Context, id uuid.UUID, caption string) (Photo, error) {
	p, err := scanPhoto(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE birthday_photos SET caption = $2 WHERE id = $1
		RETURNING `+photoColumns, id, caption))
	return p, photoErr("captioning", err)
}

// ClosePhoto sets the whole birthday's in one statement, so there is never
// a moment with two of one giver's marked.
func (r *PostgresRepository) ClosePhoto(ctx context.Context, p Photo, closing bool) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE birthday_photos SET closing = (id = $1 AND $2)
		WHERE couple_id = $3 AND author_id = $4 AND recipient_id = $5 AND birthday = $6
	`, p.ID, closing, p.CoupleID, p.AuthorID, p.RecipientID, p.Birthday); err != nil {
		return fmt.Errorf("choosing the closing birthday photo: %w", err)
	}
	return nil
}

func (r *PostgresRepository) RemovePhoto(ctx context.Context, id uuid.UUID) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `DELETE FROM birthday_photos WHERE id = $1`, id); err != nil {
		return fmt.Errorf("removing a birthday photo: %w", err)
	}
	return nil
}

func photoErr(doing string, err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, pgx.ErrNoRows):
		return ErrPhotoNotFound
	}
	return fmt.Errorf("%s a birthday photo: %w", doing, err)
}

// Wishes is one person's, newest first.
func (r *PostgresRepository) Wishes(ctx context.Context, userID uuid.UUID) ([]Wish, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT birthday, text, created_at FROM birthday_wishes WHERE user_id = $1 ORDER BY birthday DESC
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("loading wishes: %w", err)
	}
	defer rows.Close()

	out := []Wish{}
	for rows.Next() {
		var w Wish
		if err := rows.Scan(&w.Birthday, &w.Text, &w.CreatedAt); err != nil {
			return nil, fmt.Errorf("scanning a wish: %w", err)
		}
		out = append(out, w)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading wishes: %w", err)
	}
	return out, nil
}

// MakeWish keeps the first words given to a birthday's wish, and returns
// whichever stand. One made without any can still be given them.
func (r *PostgresRepository) MakeWish(ctx context.Context, userID uuid.UUID, w Wish, at time.Time) (Wish, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Wish{}, fmt.Errorf("generating wish id: %w", err)
	}
	if _, err := r.db.Q(ctx).Exec(ctx, `
		INSERT INTO birthday_wishes (id, user_id, birthday, text, created_at)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (user_id, birthday) DO UPDATE SET text = EXCLUDED.text WHERE birthday_wishes.text = ''
	`, id, userID, w.Birthday, w.Text, at); err != nil {
		return Wish{}, fmt.Errorf("keeping a wish: %w", err)
	}
	var out Wish
	if err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT birthday, text, created_at FROM birthday_wishes WHERE user_id = $1 AND birthday = $2
	`, userID, w.Birthday).Scan(&out.Birthday, &out.Text, &out.CreatedAt); err != nil {
		return Wish{}, fmt.Errorf("loading a wish: %w", err)
	}
	return out, nil
}
