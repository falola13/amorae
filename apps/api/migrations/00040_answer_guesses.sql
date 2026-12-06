-- +goose Up
-- "Guess my answer": along with your own answer you may write what you think
-- your partner is going to say. It is kept in the same row and written in the
-- same breath as the answer, which is what makes the game honest — the server
-- only hands their answer over once yours is in, so a guess cannot have been
-- written after reading the thing it was guessing at.
--
-- verdict and verdict_note are an optional reading of how close the guess
-- came, filled in afterwards and only where a judge is configured. NULL means
-- nobody has judged it, which is the ordinary state and always allowed.

ALTER TABLE daily_answers
    ADD COLUMN guess        TEXT,
    ADD COLUMN verdict      TEXT,
    ADD COLUMN verdict_note TEXT;

ALTER TABLE daily_answers
    ADD CONSTRAINT daily_answers_verdict_known
    CHECK (verdict IS NULL OR verdict IN ('spot_on', 'close', 'wide'));

-- A verdict without the guess it judged would be a reading of nothing.
ALTER TABLE daily_answers
    ADD CONSTRAINT daily_answers_verdict_needs_guess
    CHECK (verdict IS NULL OR guess IS NOT NULL);

-- +goose Down
ALTER TABLE daily_answers DROP CONSTRAINT daily_answers_verdict_needs_guess;
ALTER TABLE daily_answers DROP CONSTRAINT daily_answers_verdict_known;
ALTER TABLE daily_answers DROP COLUMN verdict_note, DROP COLUMN verdict, DROP COLUMN guess;
