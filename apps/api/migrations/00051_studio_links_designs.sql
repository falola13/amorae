-- +goose Up
-- The calendar event an experience borrowed its date from. Both partners can
-- read every event, so the link lives here and nothing about it is on the
-- event. Deleting the event leaves the row with no event: the date was copied
-- and delivery goes on as planned.
CREATE TABLE studio_event_links (
    experience_id       UUID PRIMARY KEY REFERENCES studio_experiences (id) ON DELETE CASCADE,
    event_id            UUID REFERENCES events (id) ON DELETE SET NULL,
    -- The event's date as its creator last agreed to it.
    reviewed_date       DATE NOT NULL,
    reviewed_start_time TIME,
    reviewed_timezone   TEXT NOT NULL,
    reviewed_at         TIMESTAMPTZ NOT NULL
);

CREATE INDEX studio_event_links_event ON studio_event_links (event_id) WHERE event_id IS NOT NULL;

-- A look somebody saved to use again: never any words, photographs or dates.
CREATE TABLE studio_designs (
    id             UUID PRIMARY KEY,
    couple_id      UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    creator_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    revision       BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    schema_version INT NOT NULL,
    design         JSONB NOT NULL CHECK (jsonb_typeof(design) = 'object'),
    created_at     TIMESTAMPTZ NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL
);

CREATE INDEX studio_designs_creator ON studio_designs (couple_id, creator_id, updated_at DESC, id);

-- +goose Down
DROP TABLE studio_designs;
DROP TABLE studio_event_links;
