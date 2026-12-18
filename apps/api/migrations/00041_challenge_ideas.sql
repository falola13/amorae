-- +goose Up
-- Challenge ideas: now and then the app suggests one challenge for the two of
-- them, which either can take, adjust or wave away. Taking a "together" one
-- is a proposal the other partner says yes or not now to, so a challenge can
-- now be waiting ('proposed') or turned down ('declined') as well as going.
--
-- Challenges also gain something to measure: 'check' is the done-or-skipped
-- day every challenge has had; 'count' is a number to reach each day (eight
-- glasses); 'log' is a number simply written down (a weight, an amount saved).

ALTER TABLE challenges DROP CONSTRAINT challenges_status_check;
ALTER TABLE challenges ADD CONSTRAINT challenges_status_check
    CHECK (status IN ('active', 'finished', 'ended', 'proposed', 'declined'));

ALTER TABLE challenges
    -- Whether it began as one of the app's ideas.
    ADD COLUMN ai           BOOLEAN NOT NULL DEFAULT false,
    -- What sort of thing it is. Everything before this is 'other'; the
    -- library's own are filed when they are started.
    ADD COLUMN category     TEXT NOT NULL DEFAULT 'other'
        CHECK (category IN ('prayer', 'faith', 'connection', 'health', 'fitness', 'food',
                            'money', 'home', 'learning', 'rest', 'fun', 'kindness', 'other')),
    ADD COLUMN measure      TEXT NOT NULL DEFAULT 'check'
        CHECK (measure IN ('check', 'count', 'log')),
    -- What the number counts ("glasses", "kg"); '' for a plain check.
    ADD COLUMN unit         TEXT NOT NULL DEFAULT '',
    -- The number a 'count' day is done at; null for anything else.
    ADD COLUMN daily_target DOUBLE PRECISION NULL CHECK (daily_target IS NULL OR daily_target > 0),
    -- Set when it began as a proposal. Kept after the answer, so a challenge
    -- that was proposed is never announced a second time as "started".
    ADD COLUMN proposed_at  TIMESTAMPTZ NULL,
    -- The other partner's answer to a proposal, who gave it, and when.
    ADD COLUMN response     TEXT NULL CHECK (response IN ('accepted', 'declined')),
    ADD COLUMN responded_by UUID NULL REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN responded_at TIMESTAMPTZ NULL;

-- One person's number for one day of a count or log challenge. Never sent
-- anywhere: it is theirs, like a note.
ALTER TABLE challenge_progress
    ADD COLUMN value DOUBLE PRECISION NULL CHECK (value IS NULL OR (value >= 0 AND value <= 10000000));

-- One idea at a time per couple, with what it would be if taken. 'open' until
-- taken, dismissed by both, replaced by a newer one, or past expires_at.
CREATE TABLE challenge_suggestions (
    id           UUID PRIMARY KEY,
    couple_id    UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    why          TEXT NOT NULL,
    category     TEXT NOT NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('together', 'mine')),
    days         SMALLINT NOT NULL CHECK (days BETWEEN 3 AND 100),
    measure      TEXT NOT NULL CHECK (measure IN ('check', 'count', 'log')),
    unit         TEXT NOT NULL DEFAULT '',
    daily_target DOUBLE PRECISION NULL,
    -- One line for every day, or one line per day.
    prompts      TEXT[] NOT NULL,
    status       TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'taken', 'dismissed', 'replaced', 'expired')),
    -- 'scheduled' arrived on its own (and may be announced); 'asked' was
    -- asked for by someone looking at the screen (and is not).
    source       TEXT NOT NULL CHECK (source IN ('scheduled', 'asked')),
    tweaks_left  SMALLINT NOT NULL DEFAULT 5 CHECK (tweaks_left >= 0),
    -- The challenge it became, once taken.
    challenge_id UUID NULL REFERENCES challenges (id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ NOT NULL,
    closed_at    TIMESTAMPTZ NULL
);

CREATE UNIQUE INDEX challenge_suggestions_one_open
    ON challenge_suggestions (couple_id) WHERE status = 'open';
CREATE INDEX challenge_suggestions_couple_idx
    ON challenge_suggestions (couple_id, created_at DESC);

-- "Not this one", per person: it stays for the other until they say the same.
CREATE TABLE challenge_suggestion_dismissals (
    suggestion_id UUID NOT NULL REFERENCES challenge_suggestions (id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (suggestion_id, user_id)
);

-- When the next idea is due for each couple. A row, not a rule, so the
-- moment is chosen at random once and then simply waited for.
CREATE TABLE challenge_idea_schedule (
    couple_id  UUID PRIMARY KEY REFERENCES couples (id) ON DELETE CASCADE,
    next_at    TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Whether this person hears about ideas, and sees them pop up. Their own
-- switch, on by default.
ALTER TABLE notification_preferences
    ADD COLUMN challenge_ideas BOOLEAN NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE notification_preferences DROP COLUMN IF EXISTS challenge_ideas;

DROP TABLE challenge_idea_schedule;
DROP TABLE challenge_suggestion_dismissals;
DROP TABLE challenge_suggestions;

ALTER TABLE challenge_progress DROP COLUMN value;

-- A proposal nobody answered, and one turned down, have no place in the
-- older statuses: both are kept as ended, with their days, not deleted.
UPDATE challenges
SET status = 'ended', ended_at = COALESCE(ended_at, now()), updated_at = now()
WHERE status IN ('proposed', 'declined');

ALTER TABLE challenges
    DROP COLUMN responded_at,
    DROP COLUMN responded_by,
    DROP COLUMN response,
    DROP COLUMN proposed_at,
    DROP COLUMN daily_target,
    DROP COLUMN unit,
    DROP COLUMN measure,
    DROP COLUMN category,
    DROP COLUMN ai;

ALTER TABLE challenges DROP CONSTRAINT challenges_status_check;
ALTER TABLE challenges ADD CONSTRAINT challenges_status_check
    CHECK (status IN ('active', 'finished', 'ended'));
