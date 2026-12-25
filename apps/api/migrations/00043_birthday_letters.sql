-- +goose Up
-- A letter one partner writes the other for their birthday. Sealed like the
-- anniversary letters (00037): the server never hands the birthday person its
-- text until the couple's own calendar reaches opens_on. One per birthday,
-- and earlier years' stay.

CREATE TABLE birthday_letters (
    id           UUID PRIMARY KEY,
    couple_id    UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    author_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Whose birthday it is for. Named outright, unlike the anniversary's:
    -- the day belongs to one of them, not both.
    recipient_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The birthday it is for, in the couple's own calendar.
    opens_on     DATE NOT NULL,
    text         TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (couple_id, author_id, opens_on)
);

CREATE INDEX birthday_letters_recipient_idx ON birthday_letters (couple_id, recipient_id, opens_on DESC);

-- +goose Down
DROP TABLE birthday_letters;
