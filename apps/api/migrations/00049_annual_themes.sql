-- +goose Up
-- Our Season: a theme for the whole year, with its artwork and its scripture.
-- Themes are rows, not code. A new year is one INSERT here (and its artwork's
-- address); the app shows whichever one the couple's calendar has reached and
-- keeps the rest as an archive. `themes` and not `seasons`, because the web app
-- already has seasons: Advent, Easter and the others.

CREATE TABLE themes (
    id                UUID PRIMARY KEY,
    year              INT NOT NULL UNIQUE,
    title             TEXT NOT NULL,
    scripture_ref     TEXT NOT NULL,
    scripture_version TEXT NOT NULL,
    scripture_text    TEXT NOT NULL,
    -- The artwork as it was supplied, shown whole. A path on the web app or a full URL.
    artwork_url       TEXT NOT NULL,
    artwork_alt       TEXT NOT NULL,
    artwork_width     INT NOT NULL,
    artwork_height    INT NOT NULL,
    -- A detail of the artwork for the small card on Home, where the whole of
    -- it would be too small to read. Empty: the card shows the whole artwork.
    card_url          TEXT NOT NULL DEFAULT '',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Declarations and prayer points. Without a couple, a line belongs to the
-- theme and every couple reads it; with one, it is theirs, and either of them
-- may change it.
CREATE TABLE theme_lines (
    id         UUID PRIMARY KEY,
    theme_id   UUID NOT NULL REFERENCES themes (id) ON DELETE CASCADE,
    couple_id  UUID NULL REFERENCES couples (id) ON DELETE CASCADE,
    author_id  UUID NULL REFERENCES users (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('declaration', 'prayer')),
    title      TEXT NOT NULL DEFAULT '',
    text       TEXT NOT NULL,
    reference  TEXT NOT NULL DEFAULT '',
    position   INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((couple_id IS NULL) = (author_id IS NULL))
);

CREATE INDEX theme_lines_theme_idx ON theme_lines (theme_id, couple_id);

-- What the year brought: reflections, answered prayers, testimonies.
CREATE TABLE theme_entries (
    id         UUID PRIMARY KEY,
    theme_id   UUID NOT NULL REFERENCES themes (id) ON DELETE CASCADE,
    couple_id  UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    author_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('reflection', 'answered', 'testimony')),
    -- Only its author is ever sent a private one. Only a reflection can be.
    private    BOOLEAN NOT NULL DEFAULT false,
    -- The prayer point an answer belongs to, when it belongs to one.
    line_id    UUID NULL REFERENCES theme_lines (id) ON DELETE SET NULL,
    text       TEXT NOT NULL,
    -- The couple's own calendar day.
    date       DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (NOT private OR kind = 'reflection')
);

CREATE INDEX theme_entries_couple_idx ON theme_entries (couple_id, theme_id, date DESC);

INSERT INTO themes (id, year, title, scripture_ref, scripture_version, scripture_text,
                    artwork_url, artwork_alt, artwork_width, artwork_height, card_url)
VALUES ('01a29000-2027-7000-8000-000000000000', 2027, 'Rooted & Fruitful', 'Isaiah 37:31', 'KJV',
        'And the remnant that is escaped of the house of Judah shall again take root downward, and bear fruit upward.',
        '/themes/2027.webp',
        'Our Year 2027, Rooted & Fruitful. A young plant in dark soil with the sun behind it, the words of Isaiah 37:31, and five steps: uprooting, planting, germination, blossoming, fruitfulness.',
        1254, 1254, '/themes/2027-card.webp');

-- The prayer points are the five steps on the artwork, in its own words. The
-- declarations are its scripture and four others on root and fruit (KJV),
-- turned to "we".
INSERT INTO theme_lines (id, theme_id, kind, title, text, reference, position) VALUES
    ('01a29000-2027-7000-8000-000000000001', '01a29000-2027-7000-8000-000000000000', 'declaration', '', 'We take root downward, and bear fruit upward.', 'Isaiah 37:31', 1),
    ('01a29000-2027-7000-8000-000000000002', '01a29000-2027-7000-8000-000000000000', 'declaration', '', 'We are rooted and grounded in love.', 'Ephesians 3:17', 2),
    ('01a29000-2027-7000-8000-000000000003', '01a29000-2027-7000-8000-000000000000', 'declaration', '', 'We are rooted and built up in him, and stablished in the faith.', 'Colossians 2:7', 3),
    ('01a29000-2027-7000-8000-000000000004', '01a29000-2027-7000-8000-000000000000', 'declaration', '', 'We are like a tree planted by the rivers of water. Our leaf shall not wither.', 'Psalm 1:3', 4),
    ('01a29000-2027-7000-8000-000000000005', '01a29000-2027-7000-8000-000000000000', 'declaration', '', 'We go and bring forth fruit, and our fruit shall remain.', 'John 15:16', 5),
    ('01a29000-2027-7000-8000-000000000011', '01a29000-2027-7000-8000-000000000000', 'prayer', 'Uprooting', 'Removing what hinders', '', 1),
    ('01a29000-2027-7000-8000-000000000012', '01a29000-2027-7000-8000-000000000000', 'prayer', 'Planting', 'Establishing what God desires', '', 2),
    ('01a29000-2027-7000-8000-000000000013', '01a29000-2027-7000-8000-000000000000', 'prayer', 'Germination', 'Life and growth from the seed', '', 3),
    ('01a29000-2027-7000-8000-000000000014', '01a29000-2027-7000-8000-000000000000', 'prayer', 'Blossoming', 'Increase and beauty', '', 4),
    ('01a29000-2027-7000-8000-000000000015', '01a29000-2027-7000-8000-000000000000', 'prayer', 'Fruitfulness', 'Lasting impact and testimony', '', 5);

-- +goose Down
DROP TABLE theme_entries;
DROP TABLE theme_lines;
DROP TABLE themes;
