-- +goose Up
-- A few words written under a photograph, like on the back of a print, and
-- which one the opening ends on. Both are the giver's, and both optional.

ALTER TABLE birthday_photos
    ADD COLUMN caption TEXT NOT NULL DEFAULT '',
    ADD COLUMN closing BOOLEAN NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE birthday_photos
    DROP COLUMN closing,
    DROP COLUMN caption;
