package challenges

import (
	"fmt"
	"math"
	"math/rand/v2"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// An idea is one challenge the app suggests for the two of them. It is kept
// as a suggestion until somebody takes it (and it becomes a challenge), both
// of them wave it away, a newer one replaces it, or it runs out.

var (
	ErrNoSuggestion = apperr.NotFound("suggestion_not_found", "That idea has gone — ask for a new one.")
	// No model configured, or it failed twice in a row.
	ErrIdeasUnavailable = apperr.Conflict("ideas_unavailable", "Ideas aren’t available right now. Try again a little later.")
	ErrIdeasToday       = apperr.Conflict("ideas_limit", "That’s three ideas today. Come back tomorrow for more.")
	ErrNoTweaksLeft     = apperr.Conflict("no_tweaks_left", "That’s all the changes for this one — adjust it yourself, or ask for a new idea.")
)

// The categories an idea, and a challenge, can be filed under.
const (
	IdeaPrayer     = "prayer"
	IdeaFaith      = "faith"
	IdeaConnection = "connection"
	IdeaHealth     = "health"
	IdeaFitness    = "fitness"
	IdeaFood       = "food"
	IdeaMoney      = "money"
	IdeaHome       = "home"
	IdeaLearning   = "learning"
	IdeaRest       = "rest"
	IdeaFun        = "fun"
	IdeaKindness   = "kindness"
	IdeaOther      = "other"
)

// IdeaCategories is the fixed list, in the order a screen would show it.
var IdeaCategories = []string{
	IdeaPrayer, IdeaFaith, IdeaConnection, IdeaHealth, IdeaFitness, IdeaFood,
	IdeaMoney, IdeaHome, IdeaLearning, IdeaRest, IdeaFun, IdeaKindness, IdeaOther,
}

func knownCategory(c string) bool {
	for _, k := range IdeaCategories {
		if k == c {
			return true
		}
	}
	return false
}

const (
	MaxIdeaTitle  = 80
	MaxIdeaWhy    = 160
	MaxIdeaUnit   = 24
	MaxTweakRunes = 200
	// How many times one idea can be reworded by asking.
	IdeaTweaks = 5
	// How long an idea waits to be taken before it quietly goes.
	IdeaLifetime = 3 * 24 * time.Hour
	// How many ideas a couple can ask for in one of their days.
	IdeasPerDay = 3
)

// Where an idea came from: on its own, at a random moment, or asked for.
const (
	SourceScheduled = "scheduled"
	SourceAsked     = "asked"
)

// Idea is what a challenge would be if taken: the part the model writes, and
// that a person can adjust before taking it.
type Idea struct {
	Title       string   `json:"title"`
	Why         string   `json:"why"`
	Category    string   `json:"category"`
	Kind        Kind     `json:"kind"`
	Days        int      `json:"days"`
	Measure     Measure  `json:"measure"`
	Unit        string   `json:"unit"`
	DailyTarget *float64 `json:"daily_target"`
	Prompts     []string `json:"prompts"`
}

// Suggestion is an idea as it is kept and shown.
type Suggestion struct {
	Idea
	ID         uuid.UUID
	CoupleID   uuid.UUID
	Source     string
	TweaksLeft int
	CreatedAt  time.Time
	ExpiresAt  time.Time
}

// ValidateIdea tidies an idea and checks it is one the app can turn into a
// challenge. It is the same check for what the model wrote and for what a
// person adjusted, and its field errors are plain enough to hand back to the
// model as the reason it was refused.
func ValidateIdea(in Idea) (Idea, error) {
	fields := map[string]string{}
	in.Title = strings.TrimSpace(in.Title)
	in.Why = strings.TrimSpace(in.Why)
	in.Category = strings.ToLower(strings.TrimSpace(in.Category))
	in.Unit = strings.TrimSpace(in.Unit)

	if in.Title == "" || utf8.RuneCountInString(in.Title) > MaxIdeaTitle {
		fields["title"] = "Give it a name, up to 80 characters."
	}
	if in.Why == "" || utf8.RuneCountInString(in.Why) > MaxIdeaWhy {
		fields["why"] = "Say why it fits, in up to 160 characters."
	}
	if !knownCategory(in.Category) {
		fields["category"] = "Use one of the categories listed."
	}
	if in.Kind != KindTogether && in.Kind != KindMine {
		fields["kind"] = "Choose together or just me."
	}
	if in.Days < MinCustomDays || in.Days > MaxCustomDays {
		fields["days"] = fmt.Sprintf("Pick between %d and %d days.", MinCustomDays, MaxCustomDays)
	}
	if utf8.RuneCountInString(in.Unit) > MaxIdeaUnit {
		fields["unit"] = "Keep the unit short, up to 24 characters."
	}
	switch in.Measure {
	case MeasureCheck:
		if in.Unit != "" {
			fields["unit"] = "A done-or-not challenge has no unit."
		}
		if in.DailyTarget != nil {
			fields["daily_target"] = "A done-or-not challenge has no daily target."
		}
	case MeasureCount:
		if in.Unit == "" {
			fields["unit"] = "Say what is being counted, like glasses or pages."
		}
		if in.DailyTarget == nil || !(*in.DailyTarget > 0) || *in.DailyTarget > MaxValue || math.IsInf(*in.DailyTarget, 0) {
			fields["daily_target"] = "Give a daily target above 0."
		}
	case MeasureLog:
		if in.Unit == "" {
			fields["unit"] = "Say what is being written down, like kg or minutes."
		}
		if in.DailyTarget != nil {
			fields["daily_target"] = "Something logged has no daily target."
		}
	default:
		fields["measure"] = "Choose check, count or log."
	}

	prompts := make([]string, 0, len(in.Prompts))
	for _, p := range in.Prompts {
		prompts = append(prompts, strings.TrimSpace(p))
	}
	in.Prompts = prompts
	switch {
	case len(prompts) != 1 && len(prompts) != in.Days:
		fields["prompts"] = "Give one line for every day, or exactly one line per day."
	default:
		for _, p := range prompts {
			if p == "" || utf8.RuneCountInString(p) > MaxCustomPrompt {
				fields["prompts"] = "Each line needs some words, up to 200 characters."
				break
			}
		}
	}
	if len(fields) > 0 {
		return Idea{}, apperr.Validation(fields)
	}
	return in, nil
}

// DayTexts is the idea's prompts as one line per day, which is how a
// challenge keeps them: a single line is repeated for every day.
func (i Idea) DayTexts() []string {
	if len(i.Prompts) == i.Days {
		return i.Prompts
	}
	out := make([]string, i.Days)
	for n := range out {
		out[n] = i.Prompts[0]
	}
	return out
}

// AcceptInput is what a person changed before taking an idea; a nil field
// keeps the idea's own.
type AcceptInput struct {
	Title       *string
	Days        *int
	Unit        *string
	DailyTarget *float64
	Kind        *string
	StartedOn   *string
	Prompts     []string
}

// Adjust lays a person's changes over an idea and checks the result. Fewer
// days than the idea's own day-by-day lines keeps the first of them; more
// needs lines of their own, or one line for every day.
func (i Idea) Adjust(in AcceptInput) (Idea, error) {
	out := i
	out.Prompts = append([]string(nil), i.Prompts...)
	if in.Title != nil {
		out.Title = *in.Title
	}
	if in.Unit != nil {
		out.Unit = *in.Unit
	}
	if in.DailyTarget != nil {
		target := *in.DailyTarget
		out.DailyTarget = &target
	}
	if in.Kind != nil {
		kind, err := ValidateKind(*in.Kind)
		if err != nil {
			return Idea{}, err
		}
		out.Kind = kind
	}
	if in.Days != nil {
		out.Days = *in.Days
		if in.Prompts == nil && len(out.Prompts) > 1 && out.Days < len(out.Prompts) && out.Days >= MinCustomDays {
			out.Prompts = out.Prompts[:out.Days]
		}
	}
	if in.Prompts != nil {
		out.Prompts = in.Prompts
	}
	return ValidateIdea(out)
}

// ValidateTweak trims what somebody asked to have changed.
func ValidateTweak(request string) (string, error) {
	request = strings.TrimSpace(request)
	if request == "" || utf8.RuneCountInString(request) > MaxTweakRunes {
		return "", apperr.Validation(map[string]string{"request": "Say what to change, in up to 200 characters."})
	}
	return request, nil
}

// --- When ideas arrive ---------------------------------------------------
//
// Never at a time anyone could learn to expect: each next moment is a random
// distance away, then moved to a random minute inside the couple's waking
// day. Fewer arrive while one of the app's ideas is already being done.

// The couple's local window an idea may arrive in, in minutes after midnight.
const (
	ideaWindowOpens  = 10 * 60
	ideaWindowCloses = 19*60 + 30
)

// FirstIdeaAt is when a couple first seen gets their first idea: one to three
// days off, so it never greets them on the day they arrive.
func FirstIdeaAt(now time.Time, zone *time.Location, rng *rand.Rand) time.Time {
	return IntoIdeaWindow(now.Add(between(rng, 24*time.Hour, 72*time.Hour)), zone, rng)
}

// NextIdeaAt is when the idea after this one is due: every two and a half to
// four and a half days or so, or five to seven while one of the app's ideas
// is being done or waiting for a yes.
func NextIdeaAt(now time.Time, zone *time.Location, aiRunning bool, rng *rand.Rand) time.Time {
	lo, hi := 60*time.Hour, 108*time.Hour
	if aiRunning {
		lo, hi = 120*time.Hour, 168*time.Hour
	}
	return IntoIdeaWindow(now.Add(between(rng, lo, hi)), zone, rng)
}

// RetryIdeaAt is when to try again after the model failed or wrote something
// that could not be used: a few hours, not days.
func RetryIdeaAt(now time.Time, zone *time.Location, rng *rand.Rand) time.Time {
	return IntoIdeaWindow(now.Add(between(rng, 3*time.Hour, 6*time.Hour)), zone, rng)
}

// IntoIdeaWindow moves a moment into the couple's 10:00–19:30: one already
// inside stays where it is; one before it goes to a random minute of that
// day's window, one after it to a random minute of the next day's. Never
// earlier than the moment given.
func IntoIdeaWindow(at time.Time, zone *time.Location, rng *rand.Rand) time.Time {
	local := at.In(zone)
	minute := local.Hour()*60 + local.Minute()
	if minute >= ideaWindowOpens && minute < ideaWindowCloses {
		return at
	}
	day := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, zone)
	if minute >= ideaWindowCloses {
		day = day.AddDate(0, 0, 1)
	}
	offset := ideaWindowOpens + rng.IntN(ideaWindowCloses-ideaWindowOpens)
	return time.Date(day.Year(), day.Month(), day.Day(), offset/60, offset%60, rng.IntN(60), 0, zone).UTC()
}

func between(rng *rand.Rand, lo, hi time.Duration) time.Duration {
	return lo + time.Duration(rng.Int64N(int64(hi-lo)))
}

// categoryWeights is how often each category is aimed at when nothing else
// decides it. Faith and prayer only when the couple welcome faith content;
// "other" never, since it is a place to file things, not a thing to suggest.
var categoryWeights = map[string]int{
	IdeaPrayer: 2, IdeaFaith: 2, IdeaConnection: 3, IdeaHealth: 2, IdeaFitness: 2,
	IdeaFood: 2, IdeaMoney: 1, IdeaHome: 1, IdeaLearning: 1, IdeaRest: 2,
	IdeaFun: 2, IdeaKindness: 2,
}

// TargetCategory picks what the next idea is about, at random by weight,
// never one of the last two suggested, so ideas vary even when there is
// little history to go on.
func TargetCategory(recent []string, faithWelcome bool, rng *rand.Rand) string {
	skip := map[string]bool{}
	for i, c := range recent {
		if i >= 2 {
			break
		}
		skip[c] = true
	}
	total := 0
	var pool []string
	for _, c := range IdeaCategories {
		w := categoryWeights[c]
		if w == 0 || skip[c] || (!faithWelcome && (c == IdeaPrayer || c == IdeaFaith)) {
			continue
		}
		pool = append(pool, c)
		total += w
	}
	if total == 0 {
		return IdeaConnection
	}
	pick := rng.IntN(total)
	for _, c := range pool {
		pick -= categoryWeights[c]
		if pick < 0 {
			return c
		}
	}
	return pool[len(pool)-1]
}
