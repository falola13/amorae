-- +goose Up
-- The birthday week: notes for the mornings before, moments on the day and
-- reasons, each written by the partner and sealed until opens_at. The server
-- never hands the recipient the text before then.

CREATE TABLE birthday_surprises (
    id           UUID PRIMARY KEY,
    couple_id    UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    author_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The birthday it belongs to, in the couple's own calendar.
    birthday     DATE NOT NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('note', 'moment', 'reason')),
    opens_at     TIMESTAMPTZ NOT NULL,
    text         TEXT NOT NULL,
    -- When the recipient first read it.
    opened_at    TIMESTAMPTZ,
    -- When the opening was told to them (or found not worth telling).
    notified_at  TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One note a morning.
CREATE UNIQUE INDEX birthday_surprises_note_idx
    ON birthday_surprises (author_id, birthday, opens_at) WHERE kind = 'note';
CREATE INDEX birthday_surprises_recipient_idx ON birthday_surprises (recipient_id, opens_at);
CREATE INDEX birthday_surprises_due_idx ON birthday_surprises (opens_at) WHERE notified_at IS NULL;

-- +goose Down
DROP TABLE birthday_surprises;
