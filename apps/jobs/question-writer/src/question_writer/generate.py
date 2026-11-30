import random
from typing import Literal

from google import genai
from google.genai import types
from pydantic import BaseModel

Section = Literal["Light", "Deep", "Memory", "Future", "Gratitude", "Faith"]


class Question(BaseModel):
    section: Section
    text: str


class Batch(BaseModel):
    questions: list[Question]


class Audience(BaseModel):
    relationship: Literal["dating", "engaged", "married", "friends"] = "dating"
    stage: Literal["first_years", "established", "long_together"] = "first_years"
    children: Literal["none_yet", "young", "older"] = "none_yet"
    faith: str = "Christian"
    country: str = "Nigeria"


PROMPT = """\
You write daily questions for a private app used by {relationship}. Each day
both of them answer the same question on their own phone. Neither sees the
other's answer until both have answered; then they read them side by side.

Who they are:
- {stage}
- {children}
- Faith: {faith}. Home: {country}. Their faith is real to them, but only
  questions in the Faith section should mention God, prayer or church.

The voice:
- One of them asking the other: "you", "me", "us", "our".
- Warm, specific and concrete. Playful or deep, never clinical.
- No therapy-speak: avoid words like "process", "trauma", "love language",
  "communicate your needs", "how does that make you feel".
- No generic icebreakers ("What's your favourite colour?"). A good question
  could only be asked of someone you know well and share a lot with.
- Answerable in a few sentences on a phone.
- It must age well: no years, holidays, anniversary numbers, current events
  or trends. It should make sense whenever it comes up.

Sections. Write about {per_section} for each, {count} in total:
- Light: easy, fun, everyday. Small pleasures, habits, food, play.
- Deep: the inner life. Needs, fears, how each of them loves and wants to be loved.
- Memory: their shared past, and each one's childhood and family.
- Future: hopes, plans, and the life ahead of them.
- Gratitude: noticing each other, and the good in ordinary days.
- Faith: prayer, scripture, church, trusting God together. Warm, never
  preachy; nothing that takes sides between churches.

Rules for every question:
- One sentence, one question, ending with "?". A short follow-on like
  "and why?" is fine; two separate questions are not.
- Between 25 and 120 characters.
- Straight apostrophes only ('). No quotation marks, no emoji, no hashtags.
- No names of people.
- Don't assume things that aren't true for many people: that both parents
  are alive, that they have siblings, that they have travelled, or that
  money is comfortable.

Here are some questions from the app, to show the voice. Match the tone; do
not copy them:
{examples}

These are already in the app. Do not repeat them, rephrase them, or ask the
same thing in other words:
{taken}
"""

RELATIONSHIP = {
    "dating": "a dating couple, serious about each other but not yet engaged",
    "engaged": "an engaged couple preparing for marriage",
    "married": "a married couple",
    "friends": "two close friends who share a lot of their lives",
}

STAGE = {
    "first_years": "In their first few years together: still building routines "
    "and getting to know each other's families. Don't assume "
    "decades of shared history.",
    "established": "Several years in, with routines and real shared history.",
    "long_together": "Many years together, with plenty of history to look back "
    "on and seasons that have changed them.",
}

CHILDREN = {
    "none_yet": "No children yet. Don't assume children. Hoping for them "
    "someday is fine to ask about, gently: for some couples it "
    "is a painful subject.",
    "young": "Young children at home; time and sleep are short.",
    "older": "Their children are older or grown.",
}


def build_prompt(
    existing: list[str], count: int, audience: Audience, rng: random.Random
) -> str:
    pool = list(existing)
    rng.shuffle(pool)
    examples = pool[:18]
    taken = pool[18:58]

    examples_text = "\n".join("- " + e for e in examples)
    taken_text = "\n".join("- " + t for t in taken)

    return PROMPT.format(
        relationship=RELATIONSHIP[audience.relationship],
        stage=STAGE[audience.stage],
        children=CHILDREN[audience.children],
        faith=audience.faith,
        country=audience.country,
        per_section=max(1, count // 6),
        count=count,
        examples=examples_text,
        taken=taken_text,
    )


def generate(prompt: str, model: str) -> list[Question]:
    client = genai.Client()
    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=Batch,
            temperature=1.0,
        ),
    )
    batch = response.parsed
    if batch is None:
        raise RuntimeError("Gemini returned no parseable questions")
    return batch.questions
