package prayers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"strings"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/groq"
)

// What goes to the model, and what never does.
//
// Goes: today's date and the church season, the titles of this week's points
// and the last four weeks', the titles of prayers answered in the last sixty
// days, the prayer requests of the last two weeks (the words only, marked as
// the asker's or their partner's), the titles of events in the next two weeks,
// the titles of goals and challenges still going, and what the person typed.
// Never: the journal, question answers, reflections, notes, anyone's name or
// email, or any id.

// Model is a chat model that answers in JSON. groq.Client is one; tests and
// local development use others.
type Model interface {
	JSON(ctx context.Context, messages []groq.Message, temperature float64) (string, error)
}

// BriefRequest is one prayer request, from the asker's side.
type BriefRequest struct {
	Text string
	// True when the person asking for suggestions wrote it.
	Mine bool
}

// BriefEvent is an event coming up, by title only.
type BriefEvent struct {
	Title  string
	InDays int
}

// SuggestionBrief is everything suggestions are written from, so what is sent
// can be read in one place.
type SuggestionBrief struct {
	Today       time.Time
	Season      string
	ThisWeek    []string
	RecentWeeks []string
	Answered    []string
	Requests    []BriefRequest
	Events      []BriefEvent
	Goals       []string
	Challenges  []string
	// What the person typed, if anything.
	Ask string
}

const suggestionSystem = `You are a gentle, reverent prayer companion for a married Christian couple who
use an app to choose what to pray about together each week. Suggest 3 to 5
prayer points for the week ahead, drafted for this couple from what they have
shared.

Reply with JSON only, exactly this shape:
{"points":[{"title":"...","text":"...","scripture":"..."}]}

title: at most 80 characters, plain and specific, e.g. "Peace before Thursday's
  interview".
text: one or two warm sentences, at most 300 characters, written as a prayer
  that begins "Lord," or "Father," or similar.
scripture: "" or one Bible reference such as "Philippians 4:6-7". A reference
  only, never the verse's words. Use only well-known passages that truly fit;
  if unsure, use "".

Rules:
- Specific to what they have shared, not generic. Short.
- Do not repeat anything already on this week's list. Continue a thread from
  earlier weeks if it still matters; avoid saying the same thing again.
- Include at least one point of thanksgiving if any prayer was answered.
  Include at least one for each other or the marriage.
- No preaching, no shame, no medical, financial or legal advice.
- Never predict outcomes ("God will give you the job"). Ask for peace, wisdom,
  provision and healing as requests.
- Use no names. Say "my husband" or "my wife" only if needed, or "us".
- If they asked for something particular, follow it.`

// suggestionBrief is the brief as words. Nothing in it identifies anybody.
func suggestionBrief(b SuggestionBrief) string {
	var s strings.Builder
	fmt.Fprintf(&s, "Today is %s.\n", b.Today.Format("Monday 2 January 2006"))
	if b.Season != "" {
		fmt.Fprintf(&s, "Church season: %s.\n", b.Season)
	}
	list := func(heading string, items []string) {
		if len(items) > 0 {
			s.WriteString(heading + " " + strings.Join(items, "; ") + ".\n")
		}
	}
	list("Already on this week's list (do not repeat):", b.ThisWeek)
	list("Points from the last four weeks:", b.RecentWeeks)
	list("Prayers answered in the last 60 days:", b.Answered)
	if len(b.Requests) > 0 {
		s.WriteString("Prayer requests from the last two weeks (partner A is the person asking you; partner B is their spouse):\n")
		for _, r := range b.Requests {
			who := "B"
			if r.Mine {
				who = "A"
			}
			fmt.Fprintf(&s, "- asked by partner %s: %s\n", who, r.Text)
		}
	}
	if len(b.Events) > 0 {
		s.WriteString("Coming up in the next two weeks:\n")
		for _, e := range b.Events {
			fmt.Fprintf(&s, "- %s (%s)\n", e.Title, when(e.InDays))
		}
	}
	list("Goals they are working on:", b.Goals)
	list("Challenges they are doing now:", b.Challenges)
	if b.Ask != "" {
		fmt.Fprintf(&s, "The person asked for: %q\n", b.Ask)
	}
	return strings.TrimSpace(s.String())
}

func when(days int) string {
	switch days {
	case 0:
		return "today"
	case 1:
		return "tomorrow"
	}
	return fmt.Sprintf("in %d days", days)
}

// suggestionAttempts is how many times points are asked for: once, then once
// more with the reason the first answer was refused.
const suggestionAttempts = 2

// writePoints asks the model and refuses anything that is not usable, trying
// once more with the refusal fed back. Every failure is ErrSuggestionsFailed
// wrapped round the cause, for the caller to log and never to show.
func writePoints(ctx context.Context, m Model, b SuggestionBrief) ([]PointIdea, error) {
	messages := []groq.Message{
		{Role: "system", Content: suggestionSystem},
		{Role: "user", Content: suggestionBrief(b)},
	}
	var last error
	for attempt := 0; attempt < suggestionAttempts; attempt++ {
		reply, err := m.JSON(ctx, messages, 0.8)
		if err != nil {
			// A model that is down is not helped by asking again.
			return nil, suggestionsFailed(err)
		}
		points, err := parsePointIdeas(reply)
		if err == nil {
			return points, nil
		}
		last = err
		messages = append(messages,
			groq.Message{Role: "assistant", Content: reply},
			groq.Message{Role: "user", Content: "That could not be used: " + err.Error() + " Reply again with the corrected JSON only."},
		)
	}
	return nil, suggestionsFailed(last)
}

func parsePointIdeas(reply string) ([]PointIdea, error) {
	var out struct {
		Points []PointIdea `json:"points"`
	}
	if err := json.Unmarshal([]byte(reply), &out); err != nil {
		return nil, errors.New("it was not the JSON object asked for.")
	}
	return ValidatePointIdeas(out.Points)
}

func suggestionsFailed(cause error) error {
	e := *ErrSuggestionsFailed
	e.Err = cause
	return &e
}

// --- Local development -----------------------------------------------------

// Canned stands in for the model where there is no key and APP_ENV is
// development, so the screens can be built and tried without one. It answers
// with a few of a short fixed list. Never used in production.
type Canned struct{}

func NewCanned() *Canned { return &Canned{} }

var cannedPoints = []PointIdea{
	{Title: "Thankful for what was answered", Text: "Lord, thank you for answering what we asked of you. Help us remember it when we are tempted to worry.", Scripture: "Psalm 103:2"},
	{Title: "Peace before a big day", Text: "Father, steady our hearts about what is coming this week, and give us your peace that passes understanding.", Scripture: "Philippians 4:6-7"},
	{Title: "Patience and kindness with each other", Text: "Lord, make us slow to anger and quick to listen, and let our home be gentle this week.", Scripture: "Ephesians 4:2"},
	{Title: "Wisdom for our decisions", Text: "Father, give us wisdom for the choices in front of us, and let us make them together.", Scripture: "James 1:5"},
	{Title: "Rest for us both", Text: "Lord, give us real rest this week, in body and in mind, and a little time to enjoy each other.", Scripture: ""},
	{Title: "Provision for what we need", Text: "Father, thank you for caring for us. Provide what we need, and keep us generous with what we have.", Scripture: "Matthew 6:33"},
}

// JSON answers in the shape the real model would.
func (c *Canned) JSON(_ context.Context, _ []groq.Message, _ float64) (string, error) {
	pool := append([]PointIdea(nil), cannedPoints...)
	rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
	out, err := json.Marshal(map[string]any{"points": pool[:3+rand.IntN(2)]})
	if err != nil {
		return "", err
	}
	return string(out), nil
}

// SuggestionModel is the model prayer suggestions are written with: Groq when
// a key and a model are both configured; the canned list in development
// without them; and nil — suggestions unavailable — anywhere else, so
// production never shows a pretend suggestion.
func SuggestionModel(key, model, appEnv string, log *slog.Logger) Model {
	if key != "" && model != "" {
		return groq.New(key, model)
	}
	if appEnv == "development" {
		log.Info("no Groq key: prayer suggestions come from a short built-in list")
		return NewCanned()
	}
	return nil
}
