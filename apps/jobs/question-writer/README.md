# Question writer

The daily question in Amorae comes from a fixed list in
`apps/api/internal/modules/questions/bank.go`. This job tops that list up: once
a month it asks a model for new questions, throws out the ones that don't
belong, and opens a pull request with whatever survived.

Nothing it writes reaches the app on its own. A person reads the pull request
and merges it, or deletes the lines they don't want — the diff is additions
only, so removing one is always safe.

## What it sends

Only the prompt, which is built from `bank.go` and the audience flags.
`bank.go` is public and holds nothing either partner wrote. No answers, no
guesses, no names, no dates ever leave this machine.

## The gate

A model will happily hand back a question that is too long, is really two
questions, repeats one already in the bank, or has somebody's name in it.
`filters.py` refuses all of those, and says why, before anything is written:

- a single question, ending in `?`, between 25 and 140 characters
- straight apostrophes, no quotation marks, nothing that would break a Go
  string literal
- no capitalised word that looks like a person's name, bar a short allowed list
- not a near-duplicate of anything in the bank, or of another question in the
  same batch

Everything in `filters.py` and `bank.py` is a pure function, which is why both
are covered by tests.

## Running it by hand

Two variables, never in a file:

```sh
export GROQ_API_KEY=...
export GROQ_MODEL=openai/gpt-oss-120b
```

Then see what it would add, without writing anything:

```sh
uv run question-writer --count 12 --dry-run
```

Drop `--dry-run` to append to `bank.go`. `--relationship`, `--stage` and
`--children` change who the questions are written for; the defaults are read
from `Audience` in `generate.py`, so the command line can never drift from it.

## In CI

`.github/workflows/question-writer.yml` runs it at 06:00 UTC on the 1st, and
can be started by hand from the Actions tab. It needs `GROQ_API_KEY` as a
repository secret and `GROQ_MODEL` as a repository variable. After writing, it
runs `TestBank_Shape` against the real Go test before opening the pull request,
because a PR opened by the Actions token does not trigger `ci.yml`.
