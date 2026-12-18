package questions

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/falola13/amorae/apps/api/internal/platform/groq"
)

// This is one of two places in Amorae where anything the couple wrote leaves
// this machine (the other is challenge ideas, which sends challenge and goal
// titles only), so it is worth being plain about what goes and what does not.
//
// Goes: the question as asked, one answer, and the guess that was aiming at
// it. Does not go: who wrote either of them, their names, their ids, the
// couple, the date, or any other day's words. The model is handed three
// pieces of text with no way to tell whose they are.
//
// Zero data retention is a setting on the Groq account, not on a request; see
// package groq.

const (
	// Short, because the note is one line under a verdict and a model given
	// room will write a paragraph.
	maxNoteRunes = 120
)

const judgeSystem = `You are reading one round of a game played by a couple.
One of them answered a question; the other, without being able to see that
answer, wrote a guess at what it would say. You say how close the guess came.

Reply with JSON only, in this shape:
{"readings":[{"round":1,"verdict":"spot_on","note":"..."}]}

One reading per round. round is the number of the round it reads, copied
exactly: a reading that names the wrong round is read to the wrong person.

Judge the thing meant, never the wording. The two wrote separately and had
no way to match phrasing, so a different word for the same thing, a shorter
telling, or a detail left out does not make a guess less right.

verdict is exactly one of:
  "spot_on" - the guess names the same thing as the answer, however worded
  "close"   - the same ground but not the same thing, or right in part
  "wide"    - a different thing altogether

note is one sentence, at most 18 words, addressed to the guesser as "you".
Say what the two had in common or where they parted, pointing at the actual
words. Be warm and plain. Never say how well they know each other, never
scold, never congratulate at length, never use a score or a percentage, and
never invent anything neither of them wrote.`

// Groq reads guesses with a model on Groq. It is only ever constructed when
// a key and a model are both configured; everywhere else the judge is nil
// and the game plays without a reading.
type Groq struct {
	client *groq.Client
}

func NewGroq(key, model string) *Groq {
	return &Groq{client: groq.New(key, model)}
}

// SaidReading is a reading as the model worded it, before anything is
// believed about it. Exported so the rules that refuse a bad one can be
// tested without a network.
type SaidReading struct {
	// Round is which round this reads, numbered from 1 as the prompt numbers
	// them. It is what pairs a reading with a guess, so it is checked rather
	// than trusted: see ParseReadings.
	Round   int    `json:"round"`
	Verdict string `json:"verdict"`
	Note    string `json:"note"`
}

type readingsPayload struct {
	Readings []SaidReading `json:"readings"`
}

// Read asks the model for one reading per round. It returns an error rather
// than guessing when anything is off; the service treats that as "no reading
// today" and leaves the guesses unread, which is a state the UI already has.
func (g *Groq) Read(ctx context.Context, rounds []Round) ([]Reading, error) {
	if len(rounds) == 0 {
		return nil, nil
	}

	var user strings.Builder
	for i, r := range rounds {
		fmt.Fprintf(&user, "Round %d\nQuestion: %s\nTheir answer: %s\nThe guess: %s\n\n",
			i+1, r.Question, r.Answer, r.Guess)
	}

	content, err := g.client.JSON(ctx, []groq.Message{
		{Role: "system", Content: judgeSystem},
		{Role: "user", Content: strings.TrimSpace(user.String())},
	}, 0.3)
	if err != nil {
		return nil, fmt.Errorf("asking for a reading: %w", err)
	}

	var payload readingsPayload
	if err := json.Unmarshal([]byte(content), &payload); err != nil {
		return nil, fmt.Errorf("the reading was not JSON: %w", err)
	}
	return ParseReadings(payload.Readings, len(rounds))
}

// ParseReadings turns what the model said into readings, in round order, or
// refuses the lot. Split out from the network so the rules can be tested
// without one.
//
// The readings come back ordered by the round they name, not by the order the
// model listed them, and every round from 1 to want must be named exactly
// once. Order alone would be a bad thing to trust: two guesses read in the
// wrong order would hand each person the other's verdict, the couple would
// have no way to tell, and nothing in the reply would look wrong.
func ParseReadings(said []SaidReading, want int) ([]Reading, error) {
	if len(said) != want {
		return nil, fmt.Errorf("asked for %d readings and got %d", want, len(said))
	}
	out := make([]Reading, want)
	seen := make([]bool, want)
	for _, r := range said {
		if r.Round < 1 || r.Round > want {
			return nil, fmt.Errorf("round %d was never asked about", r.Round)
		}
		if seen[r.Round-1] {
			return nil, fmt.Errorf("round %d was read twice", r.Round)
		}
		verdict := strings.ToLower(strings.TrimSpace(r.Verdict))
		if !KnownVerdict(verdict) {
			return nil, fmt.Errorf("%q is not a verdict", r.Verdict)
		}
		seen[r.Round-1] = true
		out[r.Round-1] = Reading{Verdict: verdict, Note: clampNote(r.Note)}
	}
	return out, nil
}

// clampNote keeps a model that ignored "one sentence" from filling the card.
func clampNote(note string) string {
	note = strings.Join(strings.Fields(note), " ")
	runes := []rune(note)
	if len(runes) <= maxNoteRunes {
		return note
	}
	cut := string(runes[:maxNoteRunes])
	if at := strings.LastIndex(cut, " "); at > maxNoteRunes/2 {
		cut = cut[:at]
	}
	return strings.TrimRight(cut, " ,;:—-") + "…"
}
