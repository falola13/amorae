-- +goose Up
-- What the recipient did with a chapter. Opening it is remembered only so it
-- stops being new to them; the creator is shown a reaction and nothing else.
CREATE TABLE studio_interactions (
    experience_id UUID NOT NULL,
    release_id    UUID NOT NULL,
    recipient_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    opened_at     TIMESTAMPTZ NOT NULL,
    reaction      TEXT CHECK (reaction IN ('love', 'joy', 'tears', 'thankful', 'wow')),
    reacted_at    TIMESTAMPTZ,
    PRIMARY KEY (experience_id, release_id, recipient_id),
    FOREIGN KEY (experience_id, release_id) REFERENCES studio_releases (experience_id, id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE studio_interactions;
