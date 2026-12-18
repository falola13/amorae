package challenges

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"sort"
	"strings"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/groq"
)

// What goes to the model, and what never does.
//
// Goes: today's date, the titles, categories, measures and lengths of the
// couple's past challenges and how each ended, the titles of ideas they
// recently let go, the titles of their goals, the category to aim at, and
// whether faith content is welcome. Never: answers, prayers, the journal,
// notes, reflections, any number anyone logged, names, emails or ids.

// Model is a chat model that answers in JSON. groq.Client is one; tests and
// local development use others.
type Model interface {
	JSON(ctx context.Context, messages []groq.Message, temperature float64) (string, error)
}

// PastChallenge is one line of the history an idea is chosen from.
type PastChallenge struct {
	Title    string
	Category string
	Measure  Measure
	Days     int
	// "finished", "ended early", "declined", or "going now".
	Outcome string
}

// Brief is everything an idea is written from — all of it, so what is sent
// can be read in one place.
type Brief struct {
	Today        time.Time
	History      []PastChallenge
	LetGo        []string
	Goals        []string
	Target       string
	FaithWelcome bool
}

const ideaSystem = `You suggest one small challenge for a married Christian couple to try, using
an app they share. A challenge runs for a number of days; each day has a short
line telling them what to do.

Reply with JSON only, exactly this shape:
{"title":"...","why":"...","category":"...","kind":"together","days":7,
 "measure":"check","unit":"","daily_target":null,"prompts":["..."]}

title: at most 80 characters, plain and specific.
why: one warm sentence, at most 160 characters, on why it suits them now.
category: one of prayer, faith, connection, health, fitness, food, money,
  home, learning, rest, fun, kindness, other. Use the target category given.
kind: "together" for both of them, or "mine" for one person to do alone.
days: from 3 to 100; usually 5 to 30.
measure: "check" (done or not each day), "count" (reach a number each day,
  e.g. 8 glasses), or "log" (write a number down each day, e.g. minutes read).
unit: "" for check; for count and log, what the number counts ("glasses",
  "pages", "minutes", "₦").
daily_target: a number above 0 for count; null for check and log.
prompts: either one line used every day, or exactly one line per day. Each
  line at most 200 characters.

Rules:
- Kind, specific and doable for a busy couple; small steps, never shame.
- No medical advice. Health or weight ideas are habits — walks, water, sleep,
  cooking at home — never weight-loss targets, fasting, or calorie numbers.
- Money ideas never need spending beyond small amounts.
- Tasteful and private; nothing that embarrasses either of them.
- Do not repeat a challenge they have already done or let go.
- Only if faith content is welcome may it mention God, prayer or scripture.
- One challenge only.`

// userBrief is the brief as words. Nothing in it identifies anybody.
func userBrief(b Brief) string {
	var s strings.Builder
	fmt.Fprintf(&s, "Today is %s (%s).\n", b.Today.Format("Monday 2 January 2006"), b.Today.Format("January"))
	fmt.Fprintf(&s, "Target category: %s.\n", b.Target)
	if b.FaithWelcome {
		s.WriteString("Faith content is welcome.\n")
	} else {
		s.WriteString("Faith content is not welcome: keep it free of God, prayer and scripture.\n")
	}
	if len(b.History) == 0 {
		s.WriteString("They have not done a challenge yet.\n")
	} else {
		s.WriteString("Challenges from the last year:\n")
		for _, h := range b.History {
			fmt.Fprintf(&s, "- %s (%s, %s, %d days): %s\n", h.Title, h.Category, h.Measure, h.Days, h.Outcome)
		}
	}
	if len(b.LetGo) > 0 {
		s.WriteString("Ideas they recently let go: " + strings.Join(b.LetGo, "; ") + ".\n")
	}
	if len(b.Goals) > 0 {
		s.WriteString("Goals they are working on together: " + strings.Join(b.Goals, "; ") + ".\n")
	}
	return strings.TrimSpace(s.String())
}

// ideaAttempts is how many times one idea is asked for: once, then once more
// with the reason the first was refused.
const ideaAttempts = 2

// writeIdea asks the model for an idea and refuses anything that is not one,
// or that fits says does not fit, trying once more with the refusal fed back.
// Every failure comes back as ErrIdeasUnavailable wrapped round the cause,
// for the caller to log.
func writeIdea(ctx context.Context, m Model, messages []groq.Message, fits func(Idea) error) (Idea, error) {
	var last error
	for attempt := 0; attempt < ideaAttempts; attempt++ {
		reply, err := m.JSON(ctx, messages, 0.9)
		if err != nil {
			// The model being down is not something a second asking fixes.
			return Idea{}, unavailable(err)
		}
		idea, err := parseIdea(reply)
		if err == nil && fits != nil {
			err = fits(idea)
		}
		if err == nil {
			return idea, nil
		}
		last = err
		messages = append(messages,
			groq.Message{Role: "assistant", Content: reply},
			groq.Message{Role: "user", Content: "That could not be used: " + err.Error() + " Reply again with the corrected JSON only."},
		)
	}
	return Idea{}, unavailable(last)
}

// parseIdea reads a reply into an idea, with a refusal that says what was
// wrong in words the model can act on.
func parseIdea(reply string) (Idea, error) {
	var idea Idea
	if err := json.Unmarshal([]byte(reply), &idea); err != nil {
		return Idea{}, errors.New("it was not the JSON object asked for.")
	}
	idea, err := ValidateIdea(idea)
	if err != nil {
		return Idea{}, refusal(err)
	}
	return idea, nil
}

// refusal turns field errors into one sentence, in a stable order.
func refusal(err error) error {
	ae, ok := apperr.As(err)
	if !ok || len(ae.Fields) == 0 {
		return err
	}
	keys := make([]string, 0, len(ae.Fields))
	for k := range ae.Fields {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+": "+ae.Fields[k])
	}
	return errors.New(strings.Join(parts, " "))
}

// unavailable is ErrIdeasUnavailable for the person asking, with the cause
// kept for the log and never shown.
func unavailable(cause error) error {
	e := *ErrIdeasUnavailable
	e.Err = cause
	return &e
}

func ideaMessages(b Brief) []groq.Message {
	return []groq.Message{
		{Role: "system", Content: ideaSystem},
		{Role: "user", Content: userBrief(b)},
	}
}

// tweakMessages asks for the same idea changed the way somebody asked. The
// request is the couple's own words, but only ever about this idea.
func tweakMessages(b Brief, current Idea, request string) []groq.Message {
	was, _ := json.Marshal(current)
	return []groq.Message{
		{Role: "system", Content: ideaSystem},
		{Role: "user", Content: userBrief(b)},
		{Role: "assistant", Content: string(was)},
		{Role: "user", Content: "Change it like this, keeping everything else that still fits: " + request +
			"\nThe rules still apply. Reply with the whole changed challenge as JSON only."},
	}
}

// --- Local development -----------------------------------------------------

// Canned stands in for the model where there is no key and APP_ENV is
// development, so the screens can be built and tried without one. It picks
// from a short fixed list, preferring the target category it is given, and
// answers a tweak with the idea it was handed. Never used in production.
type Canned struct{}

func NewCanned() *Canned { return &Canned{} }

var cannedIdeas = []Idea{
	{Title: "Eight glasses a day", Why: "A small, steady habit you can cheer each other on with.", Category: IdeaHealth, Kind: KindTogether, Days: 7, Measure: MeasureCount, Unit: "glasses", DailyTarget: ptr(8.0), Prompts: []string{"Drink eight glasses of water today, and remind each other once."}},
	{Title: "Evening walk, phones away", Why: "Twenty unhurried minutes side by side, most days.", Category: IdeaFitness, Kind: KindTogether, Days: 10, Measure: MeasureLog, Unit: "minutes", Prompts: []string{"Walk together after dinner and write down how long you went."}},
	{Title: "Pray for one thing each night", Why: "A short prayer before sleep, for one thing that mattered today.", Category: IdeaPrayer, Kind: KindTogether, Days: 7, Measure: MeasureCheck, Prompts: []string{"Before sleep, pray together for one thing from today."}},
	{Title: "Cook one new dish", Why: "Five evenings in the kitchen together, one new recipe each.", Category: IdeaFood, Kind: KindTogether, Days: 5, Measure: MeasureCheck, Prompts: []string{"Choose a recipe neither of you has made.", "Shop for it together.", "Cook it side by side.", "Make it again, your own way.", "Cook the favourite for someone else."}},
	{Title: "Ten pages a day", Why: "A quiet half-hour that is just yours.", Category: IdeaLearning, Kind: KindMine, Days: 14, Measure: MeasureCount, Unit: "pages", DailyTarget: ptr(10.0), Prompts: []string{"Read ten pages of something you chose."}},
	{Title: "One kind thing for a neighbour", Why: "Small kindnesses, done together, for the people next door.", Category: IdeaKindness, Kind: KindTogether, Days: 5, Measure: MeasureCheck, Prompts: []string{"Do one kind thing for someone near you, together."}},
}

func ptr[T any](v T) *T { return &v }

// JSON answers in the shape the real model would.
func (c *Canned) JSON(_ context.Context, messages []groq.Message, _ float64) (string, error) {
	// A tweak hands back the idea it was given: there is nothing local to
	// reword it with, and the round trip is what is being tried.
	if len(messages) >= 3 && messages[2].Role == "assistant" {
		return messages[2].Content, nil
	}
	target := ""
	if len(messages) >= 2 {
		for _, line := range strings.Split(messages[1].Content, "\n") {
			if rest, ok := strings.CutPrefix(line, "Target category: "); ok {
				target = strings.TrimSuffix(rest, ".")
			}
		}
	}
	var pool []Idea
	for _, i := range cannedIdeas {
		if i.Category == target {
			pool = append(pool, i)
		}
	}
	if len(pool) == 0 {
		pool = cannedIdeas
	}
	out, err := json.Marshal(pool[rand.IntN(len(pool))])
	if err != nil {
		return "", err
	}
	return string(out), nil
}

// IdeaModel is the model ideas are written with: Groq when a key and a model
// are both configured; the canned list in development without them; and
// nil — ideas unavailable — anywhere else, so production never shows a
// pretend idea.
func IdeaModel(key, model, appEnv string, log *slog.Logger) Model {
	if key != "" && model != "" {
		return groq.New(key, model)
	}
	if appEnv == "development" {
		log.Info("no Groq key: challenge ideas come from a short built-in list")
		return NewCanned()
	}
	return nil
}
