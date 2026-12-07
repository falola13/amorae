import pytest

from question_writer.filters import accept, clean, name_like_word
from question_writer.generate import Question

# One real bank question, used as the "already taken" list.
SMILE = "What is a small thing that made you smile this week?"


def light(text: str) -> Question:
    """A candidate question, so the tests stay short."""
    return Question(section="Light", text=text)


def test_clean_straightens_quotes_and_collapses_spaces():
    assert clean("  What’s  your  “best” day?  ") == "What's your best day?"


def test_an_exact_duplicate_is_rejected():
    kept, rejected = accept([light(SMILE)], [SMILE])

    assert kept == []
    assert len(rejected) == 1
    assert "duplicate" in rejected[0].reason


def test_a_rephrase_is_rejected():
    # One word changed: difflib puts this at 0.92, above the threshold.
    kept, rejected = accept(
        [light("What is a small thing that made you laugh this week?")], [SMILE]
    )

    assert kept == []
    assert "duplicate" in rejected[0].reason


def test_only_the_first_of_two_near_identical_candidates_is_kept():
    first = "What is something small that made you smile this week?"
    second = "What is something small that made you smile this week, truly?"

    kept, rejected = accept([light(first), light(second)], [])

    assert [q.text for q in kept] == [first]
    assert len(rejected) == 1


def test_a_name_is_rejected_and_the_reason_says_which_word():
    kept, rejected = accept([light("What would Chidi think of us?")], [])

    assert kept == []
    assert "Chidi" in rejected[0].reason


def test_an_allowed_capital_is_kept():
    question = "What does God feel like to you on a hard day?"

    kept, rejected = accept([light(question)], [SMILE])

    assert [q.text for q in kept] == [question]
    assert rejected == []


def test_too_short_is_rejected():
    kept, rejected = accept([light("Why?")], [])

    assert kept == []
    assert "short" in rejected[0].reason


def test_two_questions_in_one_is_rejected():
    kept, rejected = accept([light("What did you eat? Was it good?")], [])

    assert kept == []
    assert "two questions" in rejected[0].reason


def test_every_bad_candidate_is_rejected_exactly_once():
    # "Hi" breaks two rules at once (no question mark, too short). It must
    # still produce one Rejected, not one per rule.
    candidates = [
        light("Hi"),
        light("What did you eat? Was it good?"),
        light("What would Chidi think of us?"),
    ]

    kept, rejected = accept(candidates, [])

    assert kept == []
    assert len(rejected) == len(candidates)


def test_difflib_misses_a_short_rephrase_for_now():
    """A known limitation, not a bug.

    "What made you smile this week?" against SMILE scores 0.725: below the
    threshold, so it survives, even though a human would call it a repeat.
    Lowering the threshold would start rejecting genuinely different
    questions. Catching it needs embeddings rather than difflib, which
    would flip this test.
    """
    kept, _ = accept([light("What made you smile this week?")], [SMILE])

    assert len(kept) == 1


@pytest.mark.parametrize(
    "text",
    [
        "How do you see God's hand in the little choices we make?",
        "What has Scripture's quiet word been to you this week?",
        "Which of Jesus' sayings do you come back to most often?",
    ],
)
def test_an_allowed_word_stays_allowed_when_it_owns_something(text):
    # "God" is allowed, so "God's" must be too, or the Faith section loses
    # good questions every month.
    assert name_like_word(text) is None


def test_a_possessive_name_is_still_caught():
    assert name_like_word("What would Tolu's mother say about us?") == "Tolu's"
