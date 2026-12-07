import json
import random
import urllib.error
import urllib.request
from typing import Literal

from pydantic import BaseModel, ValidationError

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
TIMEOUT = 120

# Groq refuses urllib's default agent ("Python-urllib/3.x") with a 403 at the
# edge, before the key is ever looked at. Any ordinary name gets through; this
# one says what is calling and nothing about who owns it.
USER_AGENT = "amorae-question-writer"

# A reasoning model spends tokens thinking before it writes a word, and the
# default budget is about 4k: asking for 20 questions overran it, the JSON
# stopped mid-string, and Groq refused the lot with json_validate_failed
# rather than handing back what it had. These numbers come from a real run of
# 20, which used 4,761 tokens in total, and leave roughly twice that.
REASONING_BUDGET = 4000
TOKENS_PER_QUESTION = 200

Section = Literal["Light", "Deep", "Memory", "Future", "Gratitude", "Faith"]

# What the bank will accept. ASK_MAX is deliberately below MAX_LENGTH: the
# model is asked for something comfortably inside the limit, so a question
# that runs a little long is still kept rather than thrown away.
MIN_LENGTH = 25
MAX_LENGTH = 140
ASK_MAX = 120


class Question(BaseModel):
    section: Section
    text: str


class Batch(BaseModel):
    questions: list[Question]


class Audience(BaseModel):
    relationship: Literal["dating", "engaged", "married"] = "dating"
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
- Between {min_length} and {ask_max} characters.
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

Reply with JSON only, in this shape, and nothing else:
{{"questions":[{{"section":"Light","text":"..."}}]}}

section is exactly one of: Light, Deep, Memory, Future, Gratitude, Faith.
"""

RELATIONSHIP = {
    "dating": "a dating couple, serious about each other but not yet engaged",
    "engaged": "an engaged couple preparing for marriage",
    "married": "a married couple",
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
        min_length=MIN_LENGTH,
        ask_max=ASK_MAX,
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


def generate(prompt: str, model: str, api_key: str, count: int) -> list[Question]:
    """Ask the model for a batch of questions.

    The key is passed in rather than read here: cli.py is the only module
    that touches the environment.

    Nothing private goes: the prompt is built from bank.go, which is public,
    and carries no answers, names or anything either of them wrote.
    """
    body = json.dumps(
        {
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "max_completion_tokens": REASONING_BUDGET + TOKENS_PER_QUESTION * count,
            # High, because the point is variety: the duplicate checks in
            # filters.py are what keep the batch honest, not a cautious model.
            "temperature": 1.0,
            "response_format": {"type": "json_object"},
        }
    ).encode("utf-8")

    request = urllib.request.Request(
        GROQ_URL,
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            payload = json.loads(response.read())
    except urllib.error.HTTPError as err:
        raise RuntimeError(f"{model} answered {err.code}{_why(err)}") from None
    except urllib.error.URLError as err:
        raise RuntimeError(f"could not reach Groq: {err.reason}") from None

    return parse_batch(payload)


def _why(err: urllib.error.HTTPError) -> str:
    """Groq's short code for a refusal, in brackets, or nothing.

    Only the code: the rest of the body can quote the prompt back, and
    failed_generation carries whatever the model had written when it stopped.
    The code alone is the difference between a dead model name and a budget
    too small, which is otherwise the same bare 400.
    """
    try:
        code = json.loads(err.read()).get("error", {}).get("code")
    except (ValueError, AttributeError, OSError):
        return ""
    return f" ({code})" if isinstance(code, str) and code else ""


def parse_batch(payload: dict) -> list[Question]:
    """The questions inside a reply, or a refusal of the whole thing.

    Split out from the network so the rules can be tested without one. A
    model that answers with the wrong shape, or with a section that is not
    one of the six, is refused rather than half-read: filters.py is meant to
    judge questions, not to repair a malformed reply.
    """
    choices = payload.get("choices") or []
    if not choices:
        raise RuntimeError("the reply held no answer")

    try:
        content = choices[0]["message"]["content"]
    except (KeyError, TypeError):
        raise RuntimeError("the reply held no answer") from None

    try:
        return Batch.model_validate_json(content).questions
    except ValidationError as err:
        raise RuntimeError(f"the reply was not the shape expected: {err}") from None
