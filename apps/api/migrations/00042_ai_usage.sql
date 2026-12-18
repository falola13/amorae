-- +goose Up
-- How many times a couple has asked the app's model for something today, per
-- kind of ask. A row per couple, kind and calendar day (the couple's own, so
-- "tomorrow" is when they would expect it). Counted in the database, not in
-- memory, so a restart or a second server cannot hand out the day again.
CREATE TABLE ai_usage (
    couple_id UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    kind      TEXT NOT NULL,
    day       DATE NOT NULL,
    uses      INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0),
    PRIMARY KEY (couple_id, kind, day)
);

-- +goose Down
DROP TABLE ai_usage;
