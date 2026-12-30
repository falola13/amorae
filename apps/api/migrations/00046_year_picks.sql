-- +goose Up
-- Which of a couple's own lines "Our year" shows for one calendar year. Only
-- keys are kept (the day a question was asked, the id of a note or a journal
-- entry), never the words, so an edited line shows as edited and a deleted
-- one is simply gone. Kept so both of them open the same book, and so the
-- model is asked at most once a day while the year is still being written.
CREATE TABLE year_picks (
    couple_id  UUID NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
    year       INTEGER NOT NULL,
    picks      JSONB NOT NULL,
    -- 'model' when the model chose, 'rules' when the plain rules did.
    source     TEXT NOT NULL CHECK (source IN ('model', 'rules')),
    -- The couple's own calendar day the picks were made on.
    made_on    DATE NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (couple_id, year)
);

-- +goose Down
DROP TABLE year_picks;
