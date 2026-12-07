import json
import random

import pytest

from question_writer.generate import Audience, build_prompt, parse_batch

# Fake questions, so the tests don't depend on the real bank.go.
# Gives "Q0?", "Q1?", ..., "Q59?"
FAKE = [f"Q{i}?" for i in range(60)]


def test_prompt_mentions_the_count():
    prompt = build_prompt(FAKE, 12, Audience(), random.Random(0))
    assert "12 in total" in prompt


def test_same_seed_gives_the_same_prompt():
    first = build_prompt(FAKE, 12, Audience(), random.Random(0))
    second = build_prompt(FAKE, 12, Audience(), random.Random(0))
    assert first == second


def test_existing_list_is_not_changed():
    existing = list(FAKE)  # a copy we're allowed to hand over
    build_prompt(existing, 12, Audience(), random.Random(0))
    assert existing == FAKE  # still in the original order


def test_audience_changes_the_prompt():
    prompt = build_prompt(FAKE, 12, Audience(children="young"), random.Random(0))
    assert "Young children at home" in prompt


def test_no_question_is_both_an_example_and_taken():
    prompt = build_prompt(FAKE, 12, Audience(), random.Random(0))

    after_examples = prompt.split("not copy them:\n")[1]
    examples_part, taken_part = after_examples.split("same thing in other words:\n")

    examples = {line for line in examples_part.splitlines() if line.startswith("- ")}
    taken = {line for line in taken_part.splitlines() if line.startswith("- ")}

    assert len(examples) == 18
    assert len(taken) == 40
    assert examples & taken == set()


def reply(content: str) -> dict:
    """A Groq reply with this content, in the shape the real one arrives in."""
    return {"choices": [{"message": {"content": content}}]}


def test_a_good_reply_is_read():
    questions = parse_batch(
        reply(json.dumps({"questions": [{"section": "Light", "text": "What now?"}]}))
    )
    assert len(questions) == 1
    assert questions[0].section == "Light"
    assert questions[0].text == "What now?"


@pytest.mark.parametrize(
    "payload, because",
    [
        ({}, "no choices at all"),
        ({"choices": []}, "an empty choices list"),
        ({"choices": [{}]}, "a choice with no message"),
    ],
)
def test_a_reply_with_no_answer_is_refused(payload, because):
    with pytest.raises(RuntimeError, match="no answer"):
        parse_batch(payload)


@pytest.mark.parametrize(
    "content, because",
    [
        ("not json at all", "the model ignored the format"),
        ('{"questions": "a string"}', "questions is not a list"),
        ('{"nothing": []}', "the key is missing"),
        ('{"questions": [{"section": "Light"}]}', "a question with no text"),
        ('{"questions": [{"section": "Poetry", "text": "What now?"}]}', "an invented section"),
    ],
)
def test_a_malformed_reply_is_refused_whole(content, because):
    # Not half-read: one bad question refuses the batch rather than quietly
    # dropping it, so a model answering badly is noticed instead of thinning
    # the batch without saying so.
    with pytest.raises(RuntimeError, match="shape expected"):
        parse_batch(reply(content))
