"""Cleaning and validation: the gate between the model and bank.go.

Pure functions only. Nothing here calls an API or touches a file, so every
rule below is covered by a test.
"""

import difflib
import itertools
import string

from pydantic import BaseModel

from question_writer.generate import MAX_LENGTH, MIN_LENGTH, Question

# Chosen by hand, then checked against real pairs: one word swapped in a long
# question scores about 0.92, while a short rephrase of a long question can
# score as low as 0.72 and slips through. Catching those needs embeddings
# rather than a lower threshold, which starts rejecting good questions.
SIMILARITY = 0.82

# Curly quotes become straight ones. Double quotes are dropped rather than
# straightened, because a " inside a Go string literal would need escaping.
REPLACEMENTS = {"’": "'", "‘": "'", "“": "", "”": "", '"': ""}

# Capitalised words that are not somebody's name.
ALLOWED = {
    "Bible",
    "Christ",
    "Christmas",
    "Easter",
    "God",
    "I",
    "Jesus",
    "Lord",
    "Nigeria",
    "Sabbath",
    "Scripture",
    "Sunday",
}


class Rejected(BaseModel):
    """A candidate that did not get in, and the reason in a few words.

    The reason is printed by --dry-run, and is worded to be worth handing
    back to the model so a retry does not repeat the mistake.
    """

    text: str
    reason: str


def clean(text: str) -> str:
    """Tidy a question's text. Never judges it: that is accept's job."""
    for old, new in REPLACEMENTS.items():
        text = text.replace(old, new)
    # Collapses runs of whitespace and trims the ends in one pass.
    return " ".join(text.split())


def normalize(text: str) -> str:
    """The form used for comparisons, so capitals and punctuation can't hide
    a duplicate."""
    text = text.lower().translate(str.maketrans("", "", string.punctuation))
    return " ".join(text.split())


def is_near_duplicate(a: str, b: str, threshold: float = SIMILARITY) -> bool:
    return difflib.SequenceMatcher(None, normalize(a), normalize(b)).ratio() >= threshold


def name_like_word(text: str) -> str | None:
    """The first capitalised word that is probably a person's name.

    A heuristic, and deliberately a strict one: it rejects a good question now
    and then, but one person's name in a public bank is far worse. The first
    word is skipped, because every sentence starts with a capital.
    """
    for word in text.split()[1:]:
        bare = word.strip(string.punctuation)
        if bare and bare[0].isupper() and _without_possessive(bare) not in ALLOWED:
            return bare
    return None


def _without_possessive(word: str) -> str:
    """"God's" as "God", so an allowed word stays allowed when it owns something.

    Without this the Faith section loses good questions every month: "God" is
    allowed but "God's" is not the same string, and the check calls it a name.
    """
    for ending in ("'s", "'"):
        if word.endswith(ending) and len(word) > len(ending):
            return word[: -len(ending)]
    return word


def rejection(text: str, taken: list[str]) -> str | None:
    """Why this cleaned text can't go in the bank, or None if it can.

    Cheapest checks first, so the comparison against every existing question
    only runs on candidates that are still in the running.
    """
    if not text.endswith("?"):
        return "no question mark"
    if len(text) < MIN_LENGTH:
        return f"too short ({len(text)})"
    if len(text) > MAX_LENGTH:
        return f"too long ({len(text)})"
    if text.count("?") > 1:
        return "two questions"
    # clean() has already removed every " and flattened tabs and newlines.
    # This is a guard so that a future change to clean() can never hand the
    # bank writer something that breaks a Go string literal.
    if "\\" in text or any(c in text for c in "\t\n\r"):
        return "illegal character"
    name = name_like_word(text)
    if name is not None:
        return f"possible name: {name}"
    for other in taken:
        if is_near_duplicate(text, other):
            return f"near-duplicate of: {other}"
    return None


def accept(
    candidates: list[Question], existing: list[str]
) -> tuple[list[Question], list[Rejected]]:
    """Split candidates into the ones worth adding and the ones to drop.

    A kept question becomes part of what later candidates are compared
    against, so two near-identical questions in one batch can't both get in.
    """
    kept: list[Question] = []
    kept_texts: list[str] = []
    rejected: list[Rejected] = []

    for candidate in candidates:
        text = clean(candidate.text)
        reason = rejection(text, list(itertools.chain(existing, kept_texts)))
        if reason is not None:
            rejected.append(Rejected(text=text, reason=reason))
            continue
        kept.append(Question(section=candidate.section, text=text))
        kept_texts.append(text)

    return kept, rejected
