-- +goose Up
-- Photographs of the two of them, chosen by the partner for the birthday's
-- opening. Kept apart from memories, which both of them can always see: these
-- are withheld from the recipient until the day.

CREATE TABLE birthday_photos (
    id           UUID PRIMARY KEY,
    couple_id    UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    author_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The birthday it belongs to, in the couple's own calendar.
    birthday     DATE NOT NULL,
    -- The Cloudinary public id. Null until the upload has finished.
    photo_id     TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX birthday_photos_recipient_idx ON birthday_photos (couple_id, recipient_id, birthday, created_at);

-- The wish that ends the day: one a birthday, made by the person whose
-- birthday it is, read again by them alone when the next one comes. The text
-- may be empty, because a wish need not be told, even to the app.

CREATE TABLE birthday_wishes (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    birthday   DATE NOT NULL,
    text       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, birthday)
);

-- +goose Down
DROP TABLE birthday_wishes;
DROP TABLE birthday_photos;
