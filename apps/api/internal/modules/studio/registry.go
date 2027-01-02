package studio

import (
	"embed"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
)

// The manifest and the catalogue are the contract the web app shares. It keeps
// its own copy of both (its build cannot reach outside apps/web), and a test
// there fails when the two differ.
//
//go:embed contract/manifest.json contract/occasions.json
var contractFiles embed.FS

type Limits struct {
	Blocks         int `json:"blocks"`
	Releases       int `json:"releases"`
	CountdownDays  int `json:"countdown_days"`
	PlanningDays   int `json:"planning_days"`
	Images         int `json:"images"`
	GalleryImages  int `json:"gallery_images"`
	PendingImages  int `json:"pending_images"`
	ImageBytes     int `json:"image_bytes"`
	UserImageBytes int `json:"user_image_bytes"`
	DocumentBytes  int `json:"document_bytes"`
	Title          int `json:"title"`
	OccasionLabel  int `json:"occasion_label"`
	Caption        int `json:"caption"`
	Letter         int `json:"letter"`
	Reason         int `json:"reason"`
	Reasons        int `json:"reasons"`
	TimelineItems  int `json:"timeline_items"`
	QuizQuestions  int `json:"quiz_questions"`
	QuizChoices    int `json:"quiz_choices"`
	Checkpoints    int `json:"checkpoints"`
	ActiveDrafts   int `json:"active_drafts"`
	DesignName     int `json:"design_name"`
	DesignSlots    int `json:"design_slots"`
	MotionMS       int `json:"motion_ms"`
	DwellMinMS     int `json:"dwell_min_ms"`
	DwellMaxMS     int `json:"dwell_max_ms"`
}

type Template struct {
	ID          string            `json:"id"`
	Version     int               `json:"version"`
	Title       string            `json:"title"`
	Description string            `json:"description"`
	Theme       Theme             `json:"theme"`
	Variants    map[string]string `json:"variants"`
}

type Palette struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Colors Colors `json:"colors"`
}

type blockEntry struct {
	Kind     string   `json:"kind"`
	Version  int      `json:"version"`
	Title    string   `json:"title"`
	Variants []string `json:"variants"`
	// Reading content is never advanced by a timer.
	Reading bool `json:"reading"`
}

// CardChoice is one thing a card can be drawn with. About says what it looks
// like, for whoever is choosing.
type CardChoice struct {
	ID    string `json:"id"`
	About string `json:"about"`
}

// CardChoices is what each part of a made card may be.
type CardChoices struct {
	Layout   []CardChoice `json:"layout"`
	Pattern  []CardChoice `json:"pattern"`
	Strength []CardChoice `json:"strength"`
	Case     []CardChoice `json:"case"`
	Size     []CardChoice `json:"size"`
	Tilt     []CardChoice `json:"tilt"`
	Edge     []CardChoice `json:"edge"`
}

type manifest struct {
	RegistryVersion     int          `json:"registry_version"`
	SchemaVersion       int          `json:"schema_version"`
	PresentationVersion int          `json:"presentation_version"`
	Templates           []Template   `json:"templates"`
	Palettes            []Palette    `json:"palettes"`
	HeadingFonts        []string     `json:"heading_fonts"`
	BodyFonts           []string     `json:"body_fonts"`
	Motions             []string     `json:"motions"`
	Intensities         []string     `json:"intensities"`
	Scales              []string     `json:"scales"`
	Spacings            []string     `json:"spacings"`
	Widths              []string     `json:"widths"`
	Aligns              []string     `json:"aligns"`
	Frames              []string     `json:"frames"`
	Decorations         []string     `json:"decorations"`
	Layouts             []string     `json:"layouts"`
	Openings            []string     `json:"openings"`
	Card                CardChoices  `json:"card"`
	Blocks              []blockEntry `json:"blocks"`
	Reactions           []string     `json:"reactions"`
	Limits              Limits       `json:"limits"`
}

// Slot is one suggested surprise in a starter. Time is "HH:mm", or "target"
// for the moment the whole thing ends.
type StarterSlot struct {
	DayOffset int      `json:"day_offset"`
	Time      string   `json:"time"`
	Kinds     []string `json:"kinds"`
}

type Collection struct {
	ID    string        `json:"id"`
	Label string        `json:"label"`
	Slots []StarterSlot `json:"slots"`
}

// Occasion is a starting point and nothing more: a name, perhaps a date, and
// some suggested days. Adding one is adding a record to occasions.json.
type Occasion struct {
	ID                string        `json:"id"`
	Version           int           `json:"version"`
	LabelKey          string        `json:"label_key"`
	Label             string        `json:"label"`
	SuggestedMonthDay string        `json:"suggested_month_day,omitempty"`
	DateSource        string        `json:"date_source,omitempty"`
	TemplateIDs       []string      `json:"template_ids"`
	SuggestedSlots    []StarterSlot `json:"suggested_slots"`
	Collections       []Collection  `json:"collections,omitempty"`
}

type Catalogue struct {
	Version int        `json:"catalogue_version"`
	Items   []Occasion `json:"items"`
}

// Registry is every ID a document may use. Built once and never changed.
type Registry struct {
	manifest
	catalogue   Catalogue
	definitions map[blockKey]Definition
}

type blockKey struct {
	kind    string
	version int
}

// MadeTemplate is the look drawn from the design kept with it, rather than one
// of ours with a picture of its own.
const MadeTemplate = "atelier-made"

// customOccasion is the one occasion with no record: the creator names it.
const customOccasion = "custom"

// NewRegistry reads the bundled contract and wires in the block definitions.
func NewRegistry() (*Registry, error) {
	m, err := contractFiles.ReadFile("contract/manifest.json")
	if err != nil {
		return nil, fmt.Errorf("reading studio manifest: %w", err)
	}
	c, err := contractFiles.ReadFile("contract/occasions.json")
	if err != nil {
		return nil, fmt.Errorf("reading studio occasions: %w", err)
	}
	return buildRegistry(m, c, definitions())
}

func buildRegistry(manifestJSON, catalogueJSON []byte, defs []Definition) (*Registry, error) {
	r := &Registry{definitions: make(map[blockKey]Definition, len(defs))}
	if err := json.Unmarshal(manifestJSON, &r.manifest); err != nil {
		return nil, fmt.Errorf("parsing studio manifest: %w", err)
	}
	if err := json.Unmarshal(catalogueJSON, &r.catalogue); err != nil {
		return nil, fmt.Errorf("parsing studio occasions: %w", err)
	}
	for _, d := range defs {
		key := blockKey{d.Kind, d.Version}
		if _, twice := r.definitions[key]; twice {
			return nil, fmt.Errorf("studio block %s v%d is registered twice", d.Kind, d.Version)
		}
		r.definitions[key] = d
	}
	// The two halves must name the same blocks, or one side accepts what the
	// other cannot show.
	if len(r.Blocks) != len(r.definitions) {
		return nil, fmt.Errorf("studio manifest lists %d blocks and the code defines %d", len(r.Blocks), len(r.definitions))
	}
	for _, b := range r.Blocks {
		if _, ok := r.definitions[blockKey{b.Kind, b.Version}]; !ok {
			return nil, fmt.Errorf("studio block %s v%d has no definition", b.Kind, b.Version)
		}
	}
	occasions := map[string]bool{customOccasion: true}
	for _, o := range r.catalogue.Items {
		if occasions[o.ID] {
			return nil, fmt.Errorf("studio occasion %q is listed twice", o.ID)
		}
		occasions[o.ID] = true
		for _, id := range o.TemplateIDs {
			if _, ok := r.template(id, 0); !ok {
				return nil, fmt.Errorf("studio occasion %q names unknown template %q", o.ID, id)
			}
		}
		slots := slices.Clone(o.SuggestedSlots)
		for _, c := range o.Collections {
			slots = append(slots, c.Slots...)
		}
		for _, s := range slots {
			if err := r.checkSlot(s); err != nil {
				return nil, fmt.Errorf("studio occasion %q: %w", o.ID, err)
			}
		}
	}
	return r, nil
}

func (r *Registry) checkSlot(s StarterSlot) error {
	if s.DayOffset > 0 || s.DayOffset < -r.Limits.CountdownDays {
		return fmt.Errorf("day offset %d is outside the countdown", s.DayOffset)
	}
	if s.Time != targetTime {
		if _, _, ok := parseClock(s.Time); !ok {
			return fmt.Errorf("%q is not a time", s.Time)
		}
	}
	if len(s.Kinds) == 0 || len(s.Kinds) > 10 {
		return fmt.Errorf("a slot holds between 1 and 10 blocks")
	}
	for _, k := range s.Kinds {
		if _, ok := r.latestBlock(k); !ok {
			return fmt.Errorf("unknown block %q", k)
		}
	}
	return nil
}

func (r *Registry) Catalogue() Catalogue { return r.catalogue }

func (r *Registry) occasion(id string) (Occasion, bool) {
	for _, o := range r.catalogue.Items {
		if o.ID == id {
			return o, true
		}
	}
	return Occasion{}, id == customOccasion
}

// template finds one by version; zero means the newest.
func (r *Registry) template(id string, version int) (Template, bool) {
	var found Template
	for _, t := range r.Templates {
		if t.ID == id && (t.Version == version || (version == 0 && t.Version > found.Version)) {
			found = t
		}
	}
	return found, found.ID != ""
}

func (r *Registry) palette(id string) (Colors, bool) {
	for _, p := range r.Palettes {
		if p.ID == id {
			return p.Colors, true
		}
	}
	return Colors{}, false
}

func (r *Registry) block(kind string, version int) (blockEntry, bool) {
	for _, b := range r.Blocks {
		if b.Kind == kind && b.Version == version {
			return b, true
		}
	}
	return blockEntry{}, false
}

func (r *Registry) latestBlock(kind string) (blockEntry, bool) {
	var found blockEntry
	for _, b := range r.Blocks {
		if b.Kind == kind && b.Version > found.Version {
			found = b
		}
	}
	return found, found.Kind != ""
}

var hexColor = regexp.MustCompile(`^#[0-9a-f]{6}$`)
