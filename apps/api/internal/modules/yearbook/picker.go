package yearbook

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/groq"
)

// What goes to the model, and what never does.
//
// Goes: a sample of the year's lines that both of them can already read (a
// question with both answers, notes to each other, journal entries), each
// cut short, under a made-up key, with its writer marked only as A or B.
// Never: a name, an email, an id, a date, a photograph, a prayer, a letter,
// a birthday surprise or a wish.
//
// Comes back: keys. Nothing the model writes is ever shown, so it cannot put
// a word in either of their mouths. A key that was not given is ignored.

// Model is a chat model that answers in JSON. groq.Client is one.
type Model interface {
	JSON(ctx context.Context, messages []groq.Message, temperature float64) (string, error)
}

// PickerModel is the model the picks are made with, or nil when no key and
// model are configured. Without one the rules choose, so the book always
// opens.
func PickerModel(key, model string) Model {
	if key != "" && model != "" {
		return groq.New(key, model)
	}
	return nil
}

// How much of the year the model is shown, and how long it is waited for.
// Small enough for a free tier's minute, and for somebody watching a
// loading screen.
const (
	askedQuestions = 18
	askedNotes     = 18
	askedJournal   = 12
	askedClip      = 170
	askWait        = 6 * time.Second
)

const pickerSystem = `Two people are looking back on their year together. Below are lines they wrote themselves: daily questions they both answered, short notes of thanks to each other, and journal entries. The writers are marked A and B.

Choose the lines most worth reading again a year from now: the specific ones, the tender ones, the ones that sound like nobody else. Pass over anything generic, anything a word or two long, and anything about an argument or a hurt.

Choose up to 3 questions, up to 4 notes (some from each writer when you can) and up to 2 journal entries.

Do not write, quote, reword or sum up anything. Reply with JSON only, exactly this shape, using only keys from the list:
{"questions":["q1"],"notes":["n1"],"journal":["j1"]}`

// brief is the sample and the way back from its keys.
type brief struct {
	text      string
	questions map[string]string
	notes     map[string]uuid.UUID
	journal   map[string]uuid.UUID
}

func writeBrief(c Candidates) brief {
	b := brief{questions: map[string]string{}, notes: map[string]uuid.UUID{}, journal: map[string]uuid.UUID{}}
	writers := map[uuid.UUID]string{}
	who := func(id uuid.UUID) string {
		if _, ok := writers[id]; !ok {
			writers[id] = string(rune('A' + len(writers)%2))
		}
		return writers[id]
	}
	var sb strings.Builder

	questions := map[string]Question{}
	for _, q := range c.Questions {
		questions[questionKey(q)] = q
	}
	if sample := spread(questionLines(c.Questions), askedQuestions); len(sample) > 0 {
		sb.WriteString("QUESTIONS\n")
		for i, l := range sample {
			q, key := questions[l.key], fmt.Sprintf("q%d", i+1)
			b.questions[key] = l.key
			fmt.Fprintf(&sb, "%s. %s\n", key, clip(q.Question))
			for _, a := range q.Answers {
				fmt.Fprintf(&sb, "   %s: %s\n", who(a.AuthorID), clip(a.Text))
			}
		}
	}

	notes := map[string]Note{}
	for _, n := range c.Notes {
		notes[n.ID.String()] = n
	}
	if sample := spread(noteLines(c.Notes), askedNotes); len(sample) > 0 {
		sb.WriteString("\nNOTES\n")
		for i, l := range sample {
			n, key := notes[l.key], fmt.Sprintf("n%d", i+1)
			b.notes[key] = n.ID
			fmt.Fprintf(&sb, "%s (%s): %s\n", key, who(n.FromID), clip(n.Text))
		}
	}

	entries := map[string]Entry{}
	for _, e := range c.Journal {
		entries[e.ID.String()] = e
	}
	if sample := spread(journalLines(c.Journal), askedJournal); len(sample) > 0 {
		sb.WriteString("\nJOURNAL\n")
		for i, l := range sample {
			e, key := entries[l.key], fmt.Sprintf("j%d", i+1)
			b.journal[key] = e.ID
			fmt.Fprintf(&sb, "%s (%s): %s\n", key, who(e.AuthorID), clip(e.Text))
		}
	}

	b.text = sb.String()
	return b
}

// clip is a line on one line, cut to what the model needs to judge it.
func clip(text string) string {
	text = strings.Join(strings.Fields(text), " ")
	r := []rune(text)
	if len(r) <= askedClip {
		return text
	}
	return string(r[:askedClip]) + "…"
}

// read turns the model's reply into picks. Only keys that were given count;
// anything else in the reply is dropped without a word.
func (b brief) read(reply string) (Picks, error) {
	var got struct {
		Questions []string `json:"questions"`
		Notes     []string `json:"notes"`
		Journal   []string `json:"journal"`
	}
	if err := json.Unmarshal([]byte(reply), &got); err != nil {
		return Picks{}, fmt.Errorf("reading the picks: %w", err)
	}
	var p Picks
	for _, k := range got.Questions {
		if day, ok := b.questions[k]; ok {
			p.Questions = append(p.Questions, day)
		}
	}
	for _, k := range got.Notes {
		if id, ok := b.notes[k]; ok {
			p.Notes = append(p.Notes, id)
		}
	}
	for _, k := range got.Journal {
		if id, ok := b.journal[k]; ok {
			p.Journal = append(p.Journal, id)
		}
	}
	return p, nil
}

// ask has the model choose. An error means the rules choose instead.
func ask(ctx context.Context, m Model, c Candidates) (Picks, error) {
	ctx, cancel := context.WithTimeout(ctx, askWait)
	defer cancel()

	b := writeBrief(c)
	reply, err := m.JSON(ctx, []groq.Message{
		{Role: "system", Content: pickerSystem},
		{Role: "user", Content: b.text},
	}, 0.4)
	if err != nil {
		return Picks{}, fmt.Errorf("asking for the picks: %w", err)
	}
	return b.read(reply)
}
