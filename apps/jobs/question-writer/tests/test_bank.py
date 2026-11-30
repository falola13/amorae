from pathlib import Path

from question_writer.bank import read_bank


def test_reads_only_the_bank_block_and_unescapes():
    fake = """package questions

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
    expected = ["First?", 'She said "yes"?', "Third?"]
    result = read_bank(fake)

    print(result)

    assert result == expected


def test_reads_only_the_bank_real_file():
    real = Path(__file__).parents[3] / "api/internal/modules/questions/bank.go"
    with open(real, encoding="utf-8") as f:
        text = f.read()

    results = read_bank(text)

    assert len(results) >= 100
    assert all(result.endswith("?") for result in results)
