package studio

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Document is what the creator edits: schema version 1 of the wire format,
// the same shape the web app parses. It is never sent to the recipient.
type Document struct {
	SchemaVersion         int       `json:"schema_version"`
	Title                 string    `json:"title"`
	Occasion              string    `json:"occasion"`
	OccasionLabel         string    `json:"occasion_label,omitempty"`
	EventDate             string    `json:"event_date"`
	FinalUTCOffsetMinutes *int      `json:"final_utc_offset_minutes,omitempty"`
	Timezone              string    `json:"timezone"`
	CountdownDays         int       `json:"countdown_days"`
	FinalLocalTime        string    `json:"final_local_time"`
	Discovery             Discovery `json:"discovery"`
	Theme                 Theme     `json:"theme"`
	Blocks                []Block   `json:"blocks"`
	Releases              []Release `json:"releases"`
}

const (
	discoverFirstRelease = "first_release"
	discoverCountdown    = "countdown"
)

type Discovery struct {
	Mode        string `json:"mode"`
	TeaserTitle string `json:"teaser_title,omitempty"`
}

type Colors struct {
	Paper  string `json:"paper"`
	Ink    string `json:"ink"`
	Muted  string `json:"muted"`
	Accent string `json:"accent"`
}

// Appearance is what one release, scene or block changes about how it looks.
// Anything left out is inherited.
type Appearance struct {
	Colors       *Colors `json:"colors,omitempty"`
	PaletteID    string  `json:"palette_id,omitempty"`
	HeadingFont  string  `json:"heading_font,omitempty"`
	BodyFont     string  `json:"body_font,omitempty"`
	Scale        string  `json:"scale,omitempty"`
	Spacing      string  `json:"spacing,omitempty"`
	Width        string  `json:"width,omitempty"`
	Align        string  `json:"align,omitempty"`
	Frame        string  `json:"frame,omitempty"`
	DecorationID string  `json:"decoration_id,omitempty"`
	Motion       string  `json:"motion,omitempty"`
	DelayMS      *int    `json:"delay_ms,omitempty"`
	DurationMS   *int    `json:"duration_ms,omitempty"`
}

// Card is how a made card is arranged, in the app's own choices only.
type Card struct {
	Layout   string `json:"layout"`
	Pattern  string `json:"pattern"`
	Strength string `json:"strength"`
	Case     string `json:"case"`
	Size     string `json:"size"`
	Tilt     string `json:"tilt"`
	Edge     string `json:"edge"`
}

type Theme struct {
	// Never a palette, font or motion: those have fields of their own here.
	Appearance      *Appearance `json:"appearance,omitempty"`
	TemplateID      string      `json:"template_id"`
	TemplateVersion int         `json:"template_version"`
	PaletteID       string      `json:"palette_id"`
	HeadingFont     string      `json:"heading_font"`
	BodyFont        string      `json:"body_font"`
	Motion          string      `json:"motion"`
	Intensity       string      `json:"intensity"`
	Quiet           bool        `json:"quiet,omitempty"`
	// Opening is what they undo before the first page. Empty until one is chosen.
	Opening string `json:"opening,omitempty"`
	// Design belongs to MadeTemplate and no other.
	Design *Card `json:"design,omitempty"`
}

type Block struct {
	ID         uuid.UUID       `json:"id"`
	Kind       string          `json:"kind"`
	Version    int             `json:"version"`
	Variant    string          `json:"variant"`
	Appearance *Appearance     `json:"appearance,omitempty"`
	Props      json.RawMessage `json:"props"`

	payload payload
}

type Scene struct {
	ID         uuid.UUID   `json:"id"`
	BlockIDs   []uuid.UUID `json:"block_ids"`
	Layout     string      `json:"layout"`
	Appearance *Appearance `json:"appearance,omitempty"`
	Advance    string      `json:"advance"`
	DwellMS    *int        `json:"dwell_ms,omitempty"`
}

const (
	advanceManual = "manual"
	advanceTimed  = "timed"
)

type Release struct {
	ID               uuid.UUID   `json:"id"`
	Label            string      `json:"label"`
	LocalDate        string      `json:"local_date"`
	LocalTime        string      `json:"local_time"`
	UTCOffsetMinutes *int        `json:"utc_offset_minutes,omitempty"`
	BlockIDs         []uuid.UUID `json:"block_ids"`
	Notify           bool        `json:"notify"`
	Scenes           []Scene     `json:"scenes,omitempty"`
	Appearance       *Appearance `json:"appearance,omitempty"`
}

// Issue is one thing wrong with a document, and where the editor can find it.
type Issue struct {
	Code      string     `json:"code"`
	Message   string     `json:"message"`
	Field     string     `json:"field"`
	BlockID   *uuid.UUID `json:"block_id,omitempty"`
	ReleaseID *uuid.UUID `json:"release_id,omitempty"`
}

type issues []Issue

func (is *issues) add(code, field, message string) {
	*is = append(*is, Issue{Code: code, Field: field, Message: message})
}

func (is *issues) block(id uuid.UUID, code, field, message string) {
	*is = append(*is, Issue{Code: code, Field: field, Message: message, BlockID: &id})
}

func (is *issues) release(id uuid.UUID, code, field, message string) {
	*is = append(*is, Issue{Code: code, Field: field, Message: message, ReleaseID: &id})
}

// strict decodes exactly one JSON value and refuses a field nobody declared,
// so a document can never carry anything the code does not know about.
func strict(raw []byte, dst any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return errors.New("more than one value")
	}
	return nil
}

// ParseDocument decodes a draft and applies the rules every saved draft must
// meet. Unfinished is fine; malformed is not. What comes back is normalised,
// so the same design always encodes to the same bytes.
func (r *Registry) ParseDocument(raw []byte) (Document, error) {
	if len(raw) > r.Limits.DocumentBytes {
		return Document{}, ErrDocumentTooLarge
	}
	var d Document
	if err := strict(raw, &d); err != nil {
		return Document{}, invalidDocument("document", "That design couldn’t be read. Reload Studio and try again.")
	}
	if err := r.normalise(&d); err != nil {
		return Document{}, err
	}
	encoded, err := json.Marshal(d)
	if err != nil {
		return Document{}, fmt.Errorf("encoding studio document: %w", err)
	}
	if len(encoded) > r.Limits.DocumentBytes {
		return Document{}, ErrDocumentTooLarge
	}
	// Postgres cannot keep a NUL inside JSON, and no letter needs one.
	if bytes.Contains(encoded, []byte(`\u0000`)) {
		return Document{}, invalidDocument("document", "There’s a character in here that can’t be saved.")
	}
	return d, nil
}

func (r *Registry) normalise(d *Document) error {
	if d.SchemaVersion != r.SchemaVersion {
		return ErrUnsupportedVersion
	}
	d.Title = strings.TrimSpace(d.Title)
	d.OccasionLabel = strings.TrimSpace(d.OccasionLabel)
	d.Discovery.TeaserTitle = strings.TrimSpace(d.Discovery.TeaserTitle)
	switch {
	case runes(d.Title) > r.Limits.Title:
		return tooLong("title", r.Limits.Title)
	case runes(d.OccasionLabel) > r.Limits.OccasionLabel:
		return tooLong("occasion_label", r.Limits.OccasionLabel)
	case runes(d.Discovery.TeaserTitle) > r.Limits.Caption:
		return tooLong("discovery.teaser_title", r.Limits.Caption)
	}
	if _, ok := r.occasion(d.Occasion); !ok {
		return invalidDocument("occasion", "Choose an occasion from the list, or name your own.")
	}
	if _, ok := parseDate(d.EventDate); !ok {
		return invalidDocument("event_date", "Choose a real date.")
	}
	if _, _, ok := parseClock(d.FinalLocalTime); !ok {
		return invalidDocument("final_local_time", "Choose a time.")
	}
	if _, err := loadZone(d.Timezone); err != nil {
		return invalidDocument("timezone", "Choose a timezone from the list.")
	}
	if d.CountdownDays < 0 || d.CountdownDays > r.Limits.CountdownDays {
		return invalidDocument("countdown_days", fmt.Sprintf("Choose between 0 and %d days.", r.Limits.CountdownDays))
	}
	if d.Discovery.Mode != discoverFirstRelease && d.Discovery.Mode != discoverCountdown {
		return invalidDocument("discovery.mode", "Choose when they first see it.")
	}
	if !validOffset(d.FinalUTCOffsetMinutes) {
		return invalidDocument("final_utc_offset_minutes", "Choose which of the two times you mean.")
	}
	if err := r.checkTheme(&d.Theme); err != nil {
		return err
	}
	if d.Blocks == nil {
		d.Blocks = []Block{}
	}
	if d.Releases == nil {
		d.Releases = []Release{}
	}
	if len(d.Blocks) > r.Limits.Blocks {
		return invalidDocument("blocks", fmt.Sprintf("A design holds up to %d blocks.", r.Limits.Blocks))
	}
	if len(d.Releases) > r.Limits.Releases {
		return invalidDocument("releases", fmt.Sprintf("A design holds up to %d chapters.", r.Limits.Releases))
	}

	seen := map[uuid.UUID]bool{}
	known := make(map[uuid.UUID]bool, len(d.Blocks))
	for i := range d.Blocks {
		b := &d.Blocks[i]
		if b.ID == uuid.Nil || seen[b.ID] {
			return invalidDocument("blocks", "Two parts of this design share an ID. Reload Studio and try again.")
		}
		seen[b.ID], known[b.ID] = true, true
		if err := r.decodeBlock(b); err != nil {
			return err
		}
	}

	placed := map[uuid.UUID]bool{}
	for i := range d.Releases {
		rel := &d.Releases[i]
		if rel.ID == uuid.Nil || seen[rel.ID] {
			return invalidDocument("releases", "Two parts of this design share an ID. Reload Studio and try again.")
		}
		seen[rel.ID] = true
		if err := r.normaliseRelease(rel, known, placed, seen); err != nil {
			return err
		}
	}
	return nil
}

func (r *Registry) normaliseRelease(rel *Release, known, placed, seen map[uuid.UUID]bool) error {
	rel.Label = strings.TrimSpace(rel.Label)
	if runes(rel.Label) > r.Limits.Title {
		return tooLong("releases.label", r.Limits.Title)
	}
	if _, ok := parseDate(rel.LocalDate); !ok {
		return invalidDocument("releases.local_date", "Choose a real date.")
	}
	if _, _, ok := parseClock(rel.LocalTime); !ok {
		return invalidDocument("releases.local_time", "Choose a time.")
	}
	if !validOffset(rel.UTCOffsetMinutes) {
		return invalidDocument("releases.utc_offset_minutes", "Choose which of the two times you mean.")
	}
	if rel.BlockIDs == nil {
		rel.BlockIDs = []uuid.UUID{}
	}
	for _, id := range rel.BlockIDs {
		if !known[id] {
			return invalidDocument("releases.block_ids", "A chapter mentions something that isn’t in this design.")
		}
		if placed[id] {
			return invalidDocument("releases.block_ids", "The same block is in two places.")
		}
		placed[id] = true
	}
	if err := r.checkAppearance(rel.Appearance, "releases.appearance"); err != nil {
		return err
	}
	if len(rel.Scenes) == 0 {
		rel.Scenes = nil
		return nil
	}
	order := make([]uuid.UUID, 0, len(rel.BlockIDs))
	for i := range rel.Scenes {
		s := &rel.Scenes[i]
		if s.ID == uuid.Nil || seen[s.ID] {
			return invalidDocument("releases.scenes", "Two parts of this design share an ID. Reload Studio and try again.")
		}
		seen[s.ID] = true
		if s.BlockIDs == nil {
			s.BlockIDs = []uuid.UUID{}
		}
		if err := r.checkArrangement(s.Layout, s.Advance, s.DwellMS); err != nil {
			return err
		}
		if err := r.checkAppearance(s.Appearance, "releases.scenes.appearance"); err != nil {
			return err
		}
		order = append(order, s.BlockIDs...)
	}
	if !slices.Equal(order, rel.BlockIDs) {
		return invalidDocument("releases.scenes", "The scenes don’t match the chapter they belong to.")
	}
	return nil
}

func (r *Registry) checkArrangement(layout, advance string, dwell *int) error {
	if !slices.Contains(r.Layouts, layout) {
		return invalidDocument("scenes.layout", "Choose a layout from the list.")
	}
	if advance != advanceManual && advance != advanceTimed {
		return invalidDocument("scenes.advance", "Choose how the next scene follows.")
	}
	if dwell != nil && (*dwell < r.Limits.DwellMinMS || *dwell > r.Limits.DwellMaxMS) {
		return invalidDocument("scenes.dwell_ms", "A scene can stay for 3 to 30 seconds.")
	}
	return nil
}

func (r *Registry) decodeBlock(b *Block) error {
	if b.Version == 0 {
		b.Version = 1
	}
	entry, ok := r.block(b.Kind, b.Version)
	if !ok {
		if _, kind := r.latestBlock(b.Kind); kind {
			return ErrUnsupportedVersion
		}
		return invalidDocument("blocks.kind", "This design has a block Studio doesn’t know.")
	}
	if !slices.Contains(entry.Variants, b.Variant) {
		return invalidDocument("blocks.variant", "Choose a layout from the list.")
	}
	if err := r.checkAppearance(b.Appearance, "blocks.appearance"); err != nil {
		return err
	}
	p, err := r.definitions[blockKey{b.Kind, b.Version}].decode(b.Props)
	if err != nil {
		return invalidDocument("blocks.props", "One of the blocks couldn’t be read. Reload Studio and try again.")
	}
	var found issues
	p.bounds(&r.Limits, func(field, message string) { found.add("invalid", field, message) })
	if len(found) > 0 {
		return invalidDocument(b.Kind+"."+found[0].Field, found[0].Message)
	}
	// Written back from the decoded value, so nothing undeclared survives.
	clean, err := json.Marshal(p)
	if err != nil {
		return fmt.Errorf("encoding a studio block: %w", err)
	}
	b.Props, b.payload = clean, p
	return nil
}

func (r *Registry) checkTheme(t *Theme) error {
	if _, ok := r.template(t.TemplateID, t.TemplateVersion); !ok || t.TemplateVersion == 0 {
		return invalidDocument("theme.template_id", "Choose a design from the list.")
	}
	if _, ok := r.palette(t.PaletteID); !ok {
		return invalidDocument("theme.palette_id", "Choose colours from the list.")
	}
	switch {
	case !slices.Contains(r.HeadingFonts, t.HeadingFont):
		return invalidDocument("theme.heading_font", "Choose a typeface from the list.")
	case !slices.Contains(r.BodyFonts, t.BodyFont):
		return invalidDocument("theme.body_font", "Choose a typeface from the list.")
	case !slices.Contains(r.Motions, t.Motion):
		return invalidDocument("theme.motion", "Choose a movement from the list.")
	case !slices.Contains(r.Intensities, t.Intensity):
		return invalidDocument("theme.intensity", "Choose how much moves.")
	case t.Opening != "" && !slices.Contains(r.Openings, t.Opening):
		return invalidDocument("theme.opening", "Choose how it opens from the list.")
	}
	if err := r.checkCard(t); err != nil {
		return err
	}
	if a := t.Appearance; a != nil && (a.PaletteID != "" || a.HeadingFont != "" || a.BodyFont != "" || a.Motion != "") {
		return invalidDocument("theme.appearance", "Colours, type and movement belong to the design itself.")
	}
	return r.checkAppearance(t.Appearance, "theme.appearance")
}

func (r *Registry) checkCard(t *Theme) error {
	d := t.Design
	if d == nil {
		return nil
	}
	if t.TemplateID != MadeTemplate {
		return invalidDocument("theme.design", "Only a card made for you has a design of its own.")
	}
	for _, c := range []struct {
		value   string
		allowed []CardChoice
	}{
		{d.Layout, r.Card.Layout}, {d.Pattern, r.Card.Pattern}, {d.Strength, r.Card.Strength}, {d.Case, r.Card.Case},
		{d.Size, r.Card.Size}, {d.Tilt, r.Card.Tilt}, {d.Edge, r.Card.Edge},
	} {
		if !slices.ContainsFunc(c.allowed, func(x CardChoice) bool { return x.ID == c.value }) {
			return invalidDocument("theme.design", "One of the design choices isn’t in the list.")
		}
	}
	return nil
}

func (r *Registry) checkAppearance(a *Appearance, field string) error {
	if a == nil {
		return nil
	}
	if a.Colors != nil {
		for _, c := range []*string{&a.Colors.Paper, &a.Colors.Ink, &a.Colors.Muted, &a.Colors.Accent} {
			*c = strings.ToLower(*c)
			if !hexColor.MatchString(*c) {
				return invalidDocument(field+".colors", "A colour is six letters or numbers after a #.")
			}
		}
	}
	if a.PaletteID != "" {
		if _, ok := r.palette(a.PaletteID); !ok {
			return invalidDocument(field+".palette_id", "Choose colours from the list.")
		}
	}
	for _, c := range []struct {
		value   string
		allowed []string
	}{
		{a.HeadingFont, r.HeadingFonts}, {a.BodyFont, r.BodyFonts}, {a.Scale, r.Scales},
		{a.Spacing, r.Spacings}, {a.Width, r.Widths}, {a.Align, r.Aligns}, {a.Frame, r.Frames},
		{a.DecorationID, r.Decorations}, {a.Motion, r.Motions},
	} {
		if c.value != "" && !slices.Contains(c.allowed, c.value) {
			return invalidDocument(field, "One of the style choices isn’t in the list.")
		}
	}
	for _, ms := range []*int{a.DelayMS, a.DurationMS} {
		if ms != nil && (*ms < 0 || *ms > r.Limits.MotionMS) {
			return invalidDocument(field, fmt.Sprintf("Movement lasts up to %d milliseconds.", r.Limits.MotionMS))
		}
	}
	return nil
}

// assets is every photograph the document mentions, once each.
func (d Document) assets() []uuid.UUID { return assetsOf(d.Blocks) }

func assetsOf(blocks []Block) []uuid.UUID {
	out := []uuid.UUID{}
	for _, b := range blocks {
		for _, p := range b.payload.photos() {
			if !slices.Contains(out, p.AssetID) {
				out = append(out, p.AssetID)
			}
		}
	}
	return out
}

func (d Document) release(id uuid.UUID) (Release, bool) {
	for _, r := range d.Releases {
		if r.ID == id {
			return r, true
		}
	}
	return Release{}, false
}

func (d Document) blocksByID() map[uuid.UUID]Block {
	out := make(map[uuid.UUID]Block, len(d.Blocks))
	for _, b := range d.Blocks {
		out[b.ID] = b
	}
	return out
}

func runes(s string) int { return utf8.RuneCountInString(s) }

func validOffset(m *int) bool { return m == nil || (*m >= -14*60 && *m <= 14*60) }

// parseDate takes only a real calendar day written YYYY-MM-DD.
func parseDate(s string) (time.Time, bool) {
	t, err := time.Parse(time.DateOnly, s)
	return t, err == nil && t.Year() >= 1900 && t.Year() <= 2200
}
