"""Reading and writing the Go question list.

Both functions take the file's contents as a string and return a string, so
neither touches the disk and both are easy to test. Only cli.py does I/O.
"""

import json
from datetime import date

from question_writer.generate import Question

OPEN = "var bank = []string{"
CLOSE = "}"


def read_bank(source: str) -> list[str]:
    """The question texts inside bank.go's `var bank` block, in file order.

    Other []string blocks in the file are ignored, comment lines are skipped,
    and Go escapes are decoded (Go and JSON escape strings the same way).
    """
    questions: list[str] = []
    inside = False
    for line in source.splitlines():
        s = line.strip()
        if s == OPEN:
            inside = True
            continue
        if inside and s == CLOSE:
            break
        if inside and s.startswith('"') and s.endswith('",'):
            questions.append(json.loads('"' + s[1:-2] + '"'))
    return questions


def append_questions(source: str, new: list[Question], today: date) -> str:
    """bank.go with the new questions added at the end of the block.

    Append only: every existing line comes back untouched, in order. The new
    questions go in one dated block, whatever section they belong to, because
    each couple walks the bank in their own order anyway.
    """
    if not new:
        return source

    lines = source.splitlines(keepends=True)
    close_at = _closing_line(lines)

    block = [f"\t// Added {today:%Y-%m} by the question writer\n"]
    # json.dumps adds the quotes and escapes anything that needs it;
    # ensure_ascii=False keeps accented characters readable in the diff.
    block += [f"\t{json.dumps(q.text, ensure_ascii=False)},\n" for q in new]

    return "".join(lines[:close_at] + block + lines[close_at:])


def _closing_line(lines: list[str]) -> int:
    """Index of the `}` that closes the bank block."""
    inside = False
    for i, line in enumerate(lines):
        s = line.strip()
        if s == OPEN:
            inside = True
            continue
        if inside and s == CLOSE:
            return i
    raise ValueError(f"no {OPEN!r} block closed by {CLOSE!r} in this file")
