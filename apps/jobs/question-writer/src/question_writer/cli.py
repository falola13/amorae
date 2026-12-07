"""The command: read the bank, ask for questions, keep the good ones, write.

This is the only module that reads the environment, prints, or touches a
file. Everything it calls is a tested function elsewhere in the package.
"""

import argparse
import os
import random
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import get_args

from question_writer.bank import append_questions, read_bank
from question_writer.filters import accept
from question_writer.generate import Audience, build_prompt, generate

# cli.py → question_writer → src → question-writer → jobs → apps
DEFAULT_BANK = Path(__file__).parents[4] / "api/internal/modules/questions/bank.go"

NEEDED = ("GROQ_API_KEY", "GROQ_MODEL")


def _field(name: str) -> tuple[tuple[str, ...], str]:
    """An Audience field's allowed values and default, read from the model.

    Taken from Audience rather than repeated here, so a value added there
    can never be missing from the command line.
    """
    field = Audience.model_fields[name]
    return get_args(field.annotation), field.default


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="question-writer",
        description="Ask for new daily questions and add the good ones to bank.go.",
    )
    parser.add_argument("--count", type=int, default=12, help="how many to ask for")
    parser.add_argument(
        "--bank", type=Path, default=DEFAULT_BANK, help="path to bank.go"
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="print what would be added, write nothing",
    )
    for name in ("relationship", "stage", "children"):
        choices, default = _field(name)
        parser.add_argument(
            f"--{name}", choices=choices, default=default, help=f"audience: {name}"
        )

    args = parser.parse_args(argv)
    if args.count < 1:
        parser.error("--count must be at least 1")
    return args


def main() -> None:
    args = parse_args()

    missing = [name for name in NEEDED if not os.environ.get(name)]
    if missing:
        sys.exit(
            f"Not set: {', '.join(missing)}. Set them in this terminal "
            "(never in a file), then run again."
        )

    source = args.bank.read_text(encoding="utf-8")
    existing = read_bank(source)
    if not existing:
        sys.exit(f"No questions found in {args.bank} — is that the right file?")

    audience = Audience(
        relationship=args.relationship, stage=args.stage, children=args.children
    )
    prompt = build_prompt(existing, args.count, audience, random.Random())
    candidates = generate(
        prompt, os.environ["GROQ_MODEL"], os.environ["GROQ_API_KEY"], args.count
    )
    kept, rejected = accept(candidates, existing)

    print(f"{len(existing)} questions in the bank, asked for {args.count}.\n")
    if kept:
        print(f"Keeping {len(kept)}:")
        for q in kept:
            print(f"  [{q.section}] {q.text}")
    if rejected:
        print(f"\nDropped {len(rejected)}:")
        for r in rejected:
            print(f"  {r.reason} — {r.text}")

    if args.dry_run:
        print("\nDry run: nothing written.")
        return

    if not kept:
        print("\nNothing new to add.")
        return

    # UTC, so a run just after midnight is dated the same everywhere.
    today = datetime.now(timezone.utc).date()
    args.bank.write_text(
        append_questions(source, kept, today), encoding="utf-8", newline="\n"
    )
    print(f"\nAdded {len(kept)} to {args.bank}.")
