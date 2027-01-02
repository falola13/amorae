-- +goose Up
-- What each AI provider has been asked for, by UTC day. Counted here and not
-- in memory: it is what keeps the app inside the free allowances, so a restart
-- or a second server must not start again from nothing. Totals only, never
-- whose request it was or what it said.
CREATE TABLE ai_provider_usage (
    provider   TEXT NOT NULL,
    day        DATE NOT NULL,
    requests   INTEGER NOT NULL DEFAULT 0 CHECK (requests >= 0),
    tokens_in  BIGINT NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
    tokens_out BIGINT NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
    units      DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (units >= 0),
    PRIMARY KEY (provider, day)
);

-- Who has agreed that words they type for writing help may be sent to an AI
-- provider, and to which wording of the notice. Changing their mind deletes
-- the row.
CREATE TABLE ai_consents (
    user_id   UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    version   TEXT NOT NULL,
    agreed_at TIMESTAMPTZ NOT NULL
);

-- Who has agreed that what the couple has already written together may be
-- sent, for the help that reads it. Kept per couple: a yes given beside one
-- person doesn't carry over to another.
CREATE TABLE ai_shared_consents (
    couple_id UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    version   TEXT NOT NULL,
    agreed_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (couple_id, user_id)
);

-- +goose Down
DROP TABLE ai_shared_consents;
DROP TABLE ai_consents;
DROP TABLE ai_provider_usage;
