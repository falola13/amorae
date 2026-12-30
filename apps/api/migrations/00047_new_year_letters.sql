-- +goose Up
-- A letter one partner writes the other for a new year. Sealed like the
-- anniversary letters (00037): the server never hands the other partner its
-- text until the couple's own calendar reaches 1 January. After that it
-- stays, one per person per year, part of their story.

CREATE TABLE new_year_letters (
    id         UUID PRIMARY KEY,
    couple_id  UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    -- No recipient column, as with anniversary letters: it is the other one.
    author_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- 1 January of the year it is for, in the couple's own calendar.
    opens_on   DATE NOT NULL,
    text       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (couple_id, author_id, opens_on)
);

CREATE INDEX new_year_letters_couple_idx ON new_year_letters (couple_id, opens_on DESC);

-- +goose Down
DROP TABLE new_year_letters;
