-- +goose Up
-- Amorae Studio: one partner makes something for the other and chooses when
-- each part of it opens. The draft is the creator's alone; studio_releases
-- holds what the recipient may read, each chapter a copy taken when it was
-- published. Nothing here touches the birthday tables.

CREATE TABLE studio_experiences (
    id                 UUID PRIMARY KEY,
    couple_id          UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    creator_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    state              TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'cancelled')),
    -- Counts every change to the draft, so a stale save can be refused.
    revision           BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    published_revision BIGINT,
    schema_version     INT NOT NULL,
    draft              JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
    -- What was published about the whole, apart from the draft: saving a
    -- draft must never move any of it.
    event_date         DATE,
    timezone           TEXT,
    countdown          BOOLEAN NOT NULL DEFAULT false,
    teaser_title       TEXT NOT NULL DEFAULT '',
    starts_at          TIMESTAMPTZ,
    discovery_at       TIMESTAMPTZ,
    final_at           TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    cancelled_at       TIMESTAMPTZ,
    CHECK (creator_id <> recipient_id),
    CHECK (state <> 'published' OR (published_revision IS NOT NULL AND discovery_at IS NOT NULL
        AND final_at IS NOT NULL AND event_date IS NOT NULL AND timezone IS NOT NULL))
);

CREATE INDEX studio_experiences_creator ON studio_experiences (creator_id, couple_id, updated_at DESC, id);
CREATE INDEX studio_experiences_recipient ON studio_experiences (recipient_id, couple_id, discovery_at)
    WHERE discovery_at IS NOT NULL;

-- A document as it stood: saved by hand, or as it was published.
CREATE TABLE studio_versions (
    id            UUID PRIMARY KEY,
    experience_id UUID NOT NULL REFERENCES studio_experiences (id) ON DELETE CASCADE,
    revision      BIGINT NOT NULL,
    kind          TEXT NOT NULL CHECK (kind IN ('manual', 'published')),
    document      JSONB NOT NULL CHECK (jsonb_typeof(document) = 'object'),
    created_at    TIMESTAMPTZ NOT NULL,
    UNIQUE (experience_id, revision, kind)
);

-- The ID comes from the creator's document, so it is unique only within one
-- experience. Once opens_at has passed a row never changes again.
CREATE TABLE studio_releases (
    experience_id        UUID NOT NULL REFERENCES studio_experiences (id) ON DELETE CASCADE,
    id                   UUID NOT NULL,
    published_revision   BIGINT NOT NULL,
    position             INT NOT NULL CHECK (position >= 0),
    opens_at             TIMESTAMPTZ NOT NULL,
    local_date           DATE NOT NULL,
    local_time           TIME NOT NULL,
    utc_offset_minutes   INT NOT NULL,
    label                TEXT NOT NULL,
    presentation_version INT NOT NULL,
    theme                JSONB NOT NULL,
    scenes               JSONB NOT NULL,
    blocks               JSONB NOT NULL,
    notify               BOOLEAN NOT NULL,
    cancelled_at         TIMESTAMPTZ,
    notified_at          TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (experience_id, id)
);

CREATE INDEX studio_releases_due ON studio_releases (experience_id, opens_at, position);
CREATE INDEX studio_releases_untold ON studio_releases (opens_at)
    WHERE notified_at IS NULL AND cancelled_at IS NULL AND notify;

-- A photograph. Once ready its file never changes; replacing one makes a new
-- row. Two rows may share a file, when an experience is duplicated.
CREATE TABLE studio_assets (
    id               UUID PRIMARY KEY,
    experience_id    UUID NOT NULL REFERENCES studio_experiences (id) ON DELETE CASCADE,
    creator_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind             TEXT NOT NULL CHECK (kind IN ('image')),
    state            TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'ready')),
    provider_key     TEXT NOT NULL,
    provider_version BIGINT,
    mime_type        TEXT NOT NULL,
    byte_count       BIGINT NOT NULL CHECK (byte_count > 0),
    width            INT,
    height           INT,
    created_at       TIMESTAMPTZ NOT NULL,
    confirmed_at     TIMESTAMPTZ,
    UNIQUE (experience_id, id),
    CHECK (state = 'pending' OR (provider_version IS NOT NULL AND width > 0 AND height > 0))
);

CREATE INDEX studio_assets_creator ON studio_assets (creator_id);
CREATE INDEX studio_assets_key ON studio_assets (provider_key);

-- Which photographs each chapter shows: what a recipient's read of one goes
-- by, and what keeps it from being deleted. Checked at commit, because
-- deleting an experience removes both sides in an order nobody chooses.
CREATE TABLE studio_release_assets (
    experience_id UUID NOT NULL,
    release_id    UUID NOT NULL,
    asset_id      UUID NOT NULL,
    PRIMARY KEY (experience_id, release_id, asset_id),
    FOREIGN KEY (experience_id, release_id) REFERENCES studio_releases (experience_id, id) ON DELETE CASCADE,
    FOREIGN KEY (experience_id, asset_id) REFERENCES studio_assets (experience_id, id)
        DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX studio_release_assets_asset ON studio_release_assets (experience_id, asset_id);

-- Files still to be deleted from the image provider. No foreign keys: it has
-- to outlive the account or couple whose photographs these were.
CREATE TABLE studio_asset_deletions (
    provider_key    TEXT PRIMARY KEY,
    queued_at       TIMESTAMPTZ NOT NULL,
    next_attempt_at TIMESTAMPTZ NOT NULL,
    attempts        INT NOT NULL DEFAULT 0,
    last_error      TEXT NOT NULL DEFAULT ''
);

CREATE INDEX studio_asset_deletions_next ON studio_asset_deletions (next_attempt_at);

-- A trigger, so that every way a row can go (a photo taken out, an account
-- deleted, a couple purged) leaves its file queued without having to remember.
-- +goose StatementBegin
CREATE FUNCTION studio_queue_asset_deletion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO studio_asset_deletions (provider_key, queued_at, next_attempt_at)
    VALUES (OLD.provider_key, now(),
        -- An upload ticket lasts an hour, so a file may still be on its way.
        CASE WHEN OLD.state = 'pending' THEN now() + interval '2 hours' ELSE now() END)
    ON CONFLICT (provider_key) DO NOTHING;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER studio_assets_deleted AFTER DELETE ON studio_assets
    FOR EACH ROW EXECUTE FUNCTION studio_queue_asset_deletion();

-- +goose Down
-- Loses every experience. Take a backup first if anybody has made one.
DROP TABLE studio_release_assets;
DROP TABLE studio_assets;
DROP FUNCTION studio_queue_asset_deletion();
DROP TABLE studio_asset_deletions;
DROP TABLE studio_releases;
DROP TABLE studio_versions;
DROP TABLE studio_experiences;
