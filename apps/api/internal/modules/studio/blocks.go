package studio

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
)

// payload is the content of one block. Each kind owns its limits, what it
// cannot be published without, and which photographs it shows, so nothing
// outside this file branches on a kind.
type payload interface {
	// bounds reports what no draft may hold, finished or not.
	bounds(l *Limits, bad func(field, message string))
	// missing reports what has to be filled in before it can be published.
	missing(need func(field, message string))
	photos() []PhotoRef
	// withPhotos is the same block with each photograph swapped for what f
	// returns, or taken out when f says no.
	withPhotos(f photoSwap) payload
	// empty is a slot nobody has written in yet.
	empty() bool
}

type photoSwap func(PhotoRef) (PhotoRef, bool)

// Definition is one version of one kind of block.
type Definition struct {
	Kind    string
	Version int
	decode  func(json.RawMessage) (payload, error)
	blank   json.RawMessage
}

// define registers T as the content of a kind. Only the fields T declares are
// read, kept or sent on, which is what makes the reader's copy safe.
func define[T payload](kind string, version int, blank T) Definition {
	raw, err := json.Marshal(blank)
	if err != nil {
		panic(err) // a literal in this file
	}
	return Definition{Kind: kind, Version: version, blank: raw,
		decode: func(raw json.RawMessage) (payload, error) {
			var p T
			if err := strict(raw, &p); err != nil {
				return nil, err
			}
			return p, nil
		},
	}
}

// definitions is the one place a block is added on this side.
func definitions() []Definition {
	return []Definition{
		define("hero", 1, heroProps{}),
		define("letter", 1, letterProps{Paragraphs: []string{""}}),
		define("gallery", 1, galleryProps{Photos: []PhotoRef{}}),
		define("countdown", 1, countdownProps{}),
		define("memory", 1, memoryProps{}),
		define("reasons", 1, reasonsProps{Items: []string{""}}),
		define("scripture", 1, scriptureProps{}),
		define("timeline", 1, timelineProps{Items: []timelineItem{}}),
		define("envelope", 1, sealedProps{}),
		define("gift", 1, sealedProps{}),
		define("final", 1, finalProps{}),
		define("quiz", 1, quizProps{Questions: []quizQuestion{}}),
		define("scratch", 1, sealedProps{}),
	}
}

type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type Crop struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type PhotoRef struct {
	AssetID uuid.UUID `json:"asset_id"`
	Caption string    `json:"caption,omitempty"`
	Alt     string    `json:"alt"`
	Focal   *Point    `json:"focal,omitempty"`
	Fit     string    `json:"fit,omitempty"`
	Crop    *Crop     `json:"crop,omitempty"`
}

func (p PhotoRef) bounds(l *Limits, bad func(field, message string)) {
	if p.AssetID == uuid.Nil {
		bad("photo", "Choose a photo.")
	}
	limit(p.Caption, l.Caption, "caption", bad)
	limit(p.Alt, l.Caption, "alt", bad)
	if p.Fit != "" && p.Fit != "cover" && p.Fit != "contain" {
		bad("fit", "Choose how the photo fits.")
	}
	if f := p.Focal; f != nil && (!within(f.X) || !within(f.Y)) {
		bad("focal", "The point to keep in view is outside the photo.")
	}
	// A little over 1 is rounding in a browser, not a crop off the edge.
	const slack = 1e-6
	if c := p.Crop; c != nil && (c.X < 0 || c.Y < 0 || c.Width <= 0 || c.Height <= 0 ||
		c.X+c.Width > 1+slack || c.Y+c.Height > 1+slack) {
		bad("crop", "The crop is outside the photo.")
	}
}

func (f photoSwap) one(p *PhotoRef) *PhotoRef {
	if p == nil {
		return nil
	}
	if swapped, ok := f(*p); ok {
		return &swapped
	}
	return nil
}

func within(f float64) bool { return f >= 0 && f <= 1 }

func one(p *PhotoRef) []PhotoRef {
	if p == nil {
		return nil
	}
	return []PhotoRef{*p}
}

func limit(s string, most int, field string, bad func(field, message string)) {
	if runes(s) > most {
		bad(field, fmt.Sprintf("Keep this under %d characters.", most))
	}
}

func blankText(s string) bool { return strings.TrimSpace(s) == "" }

type heroProps struct {
	Title    string    `json:"title"`
	Subtitle string    `json:"subtitle,omitempty"`
	Photo    *PhotoRef `json:"photo,omitempty"`
}

func (p heroProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Title, l.Title, "title", bad)
	limit(p.Subtitle, l.Caption, "subtitle", bad)
	for _, ph := range p.photos() {
		ph.bounds(l, bad)
	}
}

// A poster carries its own words, so a photograph alone is enough.
func (p heroProps) missing(need func(field, message string)) {
	if blankText(p.Title) && p.Photo == nil {
		need("title", "Give the opening a title, or a photo.")
	}
}
func (p heroProps) photos() []PhotoRef { return one(p.Photo) }
func (p heroProps) withPhotos(f photoSwap) payload {
	p.Photo = f.one(p.Photo)
	return p
}
func (p heroProps) empty() bool { return p.Title == "" && p.Subtitle == "" && p.Photo == nil }

type letterProps struct {
	Heading    string   `json:"heading,omitempty"`
	Paragraphs []string `json:"paragraphs"`
}

func (p letterProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Heading, l.Title, "heading", bad)
	total := 0
	for _, s := range p.Paragraphs {
		total += runes(s)
	}
	if total > l.Letter {
		bad("paragraphs", fmt.Sprintf("A letter can be up to %d characters.", l.Letter))
	}
}
func (p letterProps) missing(need func(field, message string)) {
	if blankText(strings.Join(p.Paragraphs, "")) {
		need("paragraphs", "Write the letter, or take it out.")
	}
}
func (p letterProps) photos() []PhotoRef           { return nil }
func (p letterProps) withPhotos(photoSwap) payload { return p }
func (p letterProps) empty() bool {
	return p.Heading == "" && strings.Join(p.Paragraphs, "") == ""
}

type galleryProps struct {
	Photos []PhotoRef `json:"photos"`
}

func (p galleryProps) bounds(l *Limits, bad func(field, message string)) {
	if len(p.Photos) > l.GalleryImages {
		bad("photos", fmt.Sprintf("One set holds up to %d photos.", l.GalleryImages))
	}
	for _, ph := range p.Photos {
		ph.bounds(l, bad)
	}
}
func (p galleryProps) missing(need func(field, message string)) {
	if len(p.Photos) == 0 {
		need("photos", "Add a photo, or take this set out.")
	}
}
func (p galleryProps) photos() []PhotoRef { return p.Photos }
func (p galleryProps) withPhotos(f photoSwap) payload {
	kept := []PhotoRef{}
	for _, ph := range p.Photos {
		if swapped, ok := f(ph); ok {
			kept = append(kept, swapped)
		}
	}
	p.Photos = kept
	return p
}
func (p galleryProps) empty() bool { return len(p.Photos) == 0 }

type countdownProps struct {
	Label string `json:"label"`
}

func (p countdownProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Label, l.Title, "label", bad)
}
func (p countdownProps) missing(func(field, message string)) {}
func (p countdownProps) photos() []PhotoRef                  { return nil }
func (p countdownProps) withPhotos(photoSwap) payload        { return p }
func (p countdownProps) empty() bool                         { return p.Label == "" }

type memoryProps struct {
	Title string    `json:"title"`
	Body  string    `json:"body"`
	Photo *PhotoRef `json:"photo,omitempty"`
}

func (p memoryProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Title, l.Title, "title", bad)
	limit(p.Body, l.Letter, "body", bad)
	for _, ph := range p.photos() {
		ph.bounds(l, bad)
	}
}
func (p memoryProps) missing(need func(field, message string)) {
	if blankText(p.Title) && blankText(p.Body) {
		need("body", "Write the memory, or take it out.")
	}
}
func (p memoryProps) photos() []PhotoRef { return one(p.Photo) }
func (p memoryProps) withPhotos(f photoSwap) payload {
	p.Photo = f.one(p.Photo)
	return p
}
func (p memoryProps) empty() bool { return p.Title == "" && p.Body == "" && p.Photo == nil }

type reasonsProps struct {
	Items []string `json:"items"`
}

func (p reasonsProps) bounds(l *Limits, bad func(field, message string)) {
	if len(p.Items) > l.Reasons {
		bad("items", fmt.Sprintf("Up to %d reasons.", l.Reasons))
	}
	for _, s := range p.Items {
		limit(s, l.Reason, "items", bad)
	}
}
func (p reasonsProps) missing(need func(field, message string)) {
	if len(p.Items) == 0 {
		need("items", "Write a reason, or take this out.")
		return
	}
	for _, s := range p.Items {
		if blankText(s) {
			need("items", "One of the reasons is empty.")
			return
		}
	}
}
func (p reasonsProps) photos() []PhotoRef           { return nil }
func (p reasonsProps) withPhotos(photoSwap) payload { return p }
func (p reasonsProps) empty() bool                  { return strings.Join(p.Items, "") == "" }

type scriptureProps struct {
	Reference string `json:"reference"`
	Verse     string `json:"verse,omitempty"`
	Prayer    string `json:"prayer,omitempty"`
}

func (p scriptureProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Reference, l.Title, "reference", bad)
	limit(p.Verse, l.Letter, "verse", bad)
	limit(p.Prayer, l.Letter, "prayer", bad)
}
func (p scriptureProps) missing(need func(field, message string)) {
	if blankText(p.Reference) {
		need("reference", "Say where the verse is from.")
	}
}
func (p scriptureProps) photos() []PhotoRef           { return nil }
func (p scriptureProps) withPhotos(photoSwap) payload { return p }
func (p scriptureProps) empty() bool {
	return p.Reference == "" && p.Verse == "" && p.Prayer == ""
}

type timelineItem struct {
	Date  string    `json:"date"`
	Title string    `json:"title"`
	Body  string    `json:"body"`
	Photo *PhotoRef `json:"photo,omitempty"`
}

type timelineProps struct {
	Items []timelineItem `json:"items"`
}

func (p timelineProps) bounds(l *Limits, bad func(field, message string)) {
	if len(p.Items) > l.TimelineItems {
		bad("items", fmt.Sprintf("Up to %d moments.", l.TimelineItems))
	}
	for _, it := range p.Items {
		if _, ok := parseDate(it.Date); !ok {
			bad("items.date", "Choose a real date.")
		}
		limit(it.Title, l.Title, "items.title", bad)
		limit(it.Body, l.Reason, "items.body", bad)
		if it.Photo != nil {
			it.Photo.bounds(l, bad)
		}
	}
}
func (p timelineProps) missing(need func(field, message string)) {
	if len(p.Items) == 0 {
		need("items", "Add a moment, or take the timeline out.")
		return
	}
	for _, it := range p.Items {
		if blankText(it.Title) {
			need("items", "One of the moments has no title.")
			return
		}
	}
}
func (p timelineProps) photos() []PhotoRef {
	var out []PhotoRef
	for _, it := range p.Items {
		out = append(out, one(it.Photo)...)
	}
	return out
}
func (p timelineProps) withPhotos(f photoSwap) payload {
	items := slices.Clone(p.Items)
	for i := range items {
		items[i].Photo = f.one(items[i].Photo)
	}
	p.Items = items
	return p
}
func (p timelineProps) empty() bool { return len(p.Items) == 0 }

// sealedProps is a message behind something to open: an envelope, a gift or a
// scratch card. Opening it is theatre. The words are already theirs to read.
type sealedProps struct {
	Label   string `json:"label"`
	Message string `json:"message"`
}

func (p sealedProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Label, l.Title, "label", bad)
	limit(p.Message, l.Letter, "message", bad)
}
func (p sealedProps) missing(need func(field, message string)) {
	if blankText(p.Message) {
		need("message", "Write what’s inside.")
	}
}
func (p sealedProps) photos() []PhotoRef           { return nil }
func (p sealedProps) withPhotos(photoSwap) payload { return p }
func (p sealedProps) empty() bool                  { return p.Label == "" && p.Message == "" }

type finalProps struct {
	Message string    `json:"message"`
	Photo   *PhotoRef `json:"photo,omitempty"`
}

func (p finalProps) bounds(l *Limits, bad func(field, message string)) {
	limit(p.Message, l.Letter, "message", bad)
	for _, ph := range p.photos() {
		ph.bounds(l, bad)
	}
}
func (p finalProps) missing(need func(field, message string)) {
	if blankText(p.Message) {
		need("message", "Write the last words.")
	}
}
func (p finalProps) photos() []PhotoRef { return one(p.Photo) }
func (p finalProps) withPhotos(f photoSwap) payload {
	p.Photo = f.one(p.Photo)
	return p
}
func (p finalProps) empty() bool { return p.Message == "" && p.Photo == nil }

type quizQuestion struct {
	Question    string   `json:"question"`
	Choices     []string `json:"choices"`
	AnswerIndex int      `json:"answer_index"`
}

type quizProps struct {
	Questions []quizQuestion `json:"questions"`
}

func (p quizProps) bounds(l *Limits, bad func(field, message string)) {
	if len(p.Questions) > l.QuizQuestions {
		bad("questions", fmt.Sprintf("Up to %d questions.", l.QuizQuestions))
	}
	for _, q := range p.Questions {
		limit(q.Question, l.Caption, "questions", bad)
		if len(q.Choices) > l.QuizChoices {
			bad("choices", fmt.Sprintf("Up to %d answers to choose from.", l.QuizChoices))
		}
		for _, c := range q.Choices {
			limit(c, l.Title, "choices", bad)
		}
		if q.AnswerIndex < 0 || q.AnswerIndex >= max(len(q.Choices), 1) {
			bad("answer_index", "Mark which answer is right.")
		}
	}
}
func (p quizProps) missing(need func(field, message string)) {
	if len(p.Questions) == 0 {
		need("questions", "Add a question, or take the quiz out.")
		return
	}
	for _, q := range p.Questions {
		if blankText(q.Question) {
			need("questions", "One of the questions is empty.")
			return
		}
		if len(q.Choices) < 2 {
			need("questions", "Each question needs at least two answers.")
			return
		}
		for _, c := range q.Choices {
			if blankText(c) {
				need("questions", "One of the answers is empty.")
				return
			}
		}
	}
}
func (p quizProps) photos() []PhotoRef           { return nil }
func (p quizProps) withPhotos(photoSwap) payload { return p }
func (p quizProps) empty() bool                  { return len(p.Questions) == 0 }

func encodeProps(p payload) json.RawMessage {
	raw, err := json.Marshal(p)
	if err != nil {
		panic(err) // plain strings and numbers, decoded from JSON to begin with
	}
	return raw
}
