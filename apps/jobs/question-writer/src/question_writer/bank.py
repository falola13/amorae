import json


def read_bank(source: str) -> list[str]:
    questions = []
    inside = False
    for line in source.splitlines():
        s = line.strip()
        if s == "var bank = []string{":
            inside = True
            continue
        if inside and s == "}":
            break

        if inside and s.startswith('"') and s.endswith('",'):
            questions.append(json.loads('"' + s[1:-2] + '"'))
    return questions
