from datetime import date
from pathlib import Path

from question_writer.bank import append_questions, read_bank
from question_writer.generate import Question

FAKE = """package questions

var notTheBank = []string{
	"Not a question we want",
}

var bank = []string{
	// Light
	"First?",
	"She said \\"yes\\"?",
	"Third?",
}
"""

REAL = Path(__file__).parents[3] / "api/internal/modules/questions/bank.go"


def light(text: str) -> Question:
    return Question(section="Light", text=text)


def test_reads_only_the_bank_block_and_unescapes():
    assert read_bank(FAKE) == ["First?", 'She said "yes"?', "Third?"]


def test_reads_the_real_bank():
    questions = read_bank(REAL.read_text(encoding="utf-8"))

    assert len(questions) >= 100
    assert all(q.endswith("?") for q in questions)


def test_appended_questions_come_back_after_the_old_ones():
    new = [light("Fourth?"), light("Fifth?")]

    result = read_bank(append_questions(FAKE, new, date(2026, 12, 1)))

    assert result == ["First?", 'She said "yes"?', "Third?", "Fourth?", "Fifth?"]


def test_nothing_before_the_insertion_point_changes():
    updated = append_questions(FAKE, [light("Fourth?")], date(2026, 12, 1))
    before, _, after = updated.partition("\t// Added 2026-12 by the question writer\n")

    assert FAKE.startswith(before)
    assert after == '\t"Fourth?",\n}\n'


def test_an_empty_list_changes_nothing():
    assert append_questions(FAKE, [], date(2026, 12, 1)) == FAKE


def test_the_dated_comment_uses_the_given_month():
    updated = append_questions(FAKE, [light("Fourth?")], date(2027, 1, 9))

    assert "\t// Added 2027-01 by the question writer\n" in updated


def test_an_apostrophe_survives_the_round_trip():
    text = "What's the best thing about your week?"

    result = read_bank(append_questions(FAKE, [light(text)], date(2026, 12, 1)))

    assert result[-1] == text
