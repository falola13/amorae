import random

from question_writer.generate import Audience, build_prompt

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
