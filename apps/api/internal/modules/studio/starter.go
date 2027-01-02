package studio

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// NewExperience is what the creator chose before the editor opens.
type NewExperience struct {
	Occasion        string        `json:"occasion"`
	OccasionLabel   string        `json:"occasion_label"`
	Title           string        `json:"title"`
	EventDate       string        `json:"event_date"`
	Timezone        string        `json:"timezone"`
	FinalLocalTime  string        `json:"final_local_time"`
	CountdownDays   int           `json:"countdown_days"`
	TemplateID      string        `json:"template_id"`
	TemplateVersion int           `json:"template_version"`
	AtelierPages    string        `json:"atelier_pages"`
	Blank           bool          `json:"blank"`
	Slots           []StarterSlot `json:"slots"`
	Source          *LinkRequest  `json:"source"`
}

// start turns those choices into a draft. Suggested days that fall outside the
// countdown or have already gone are left out, never squeezed in.
func (r *Registry) start(n NewExperience, now time.Time) (Document, error) {
	occasion, ok := r.occasion(n.Occasion)
	if !ok {
		return Document{}, invalidDocument("occasion", "Choose an occasion from the list, or name your own.")
	}
	if n.TemplateID == "" {
		n.TemplateID, n.TemplateVersion = "editorial", 0
	}
	tpl, ok := r.template(n.TemplateID, n.TemplateVersion)
	if !ok {
		return Document{}, invalidDocument("template_id", "Choose a design from the list.")
	}
	if n.FinalLocalTime == "" {
		n.FinalLocalTime = "00:00"
	}
	theme := tpl.Theme
	// A design's own defaults stay with the template, where "unset" finds them.
	theme.Appearance = nil
	d := Document{
		SchemaVersion: r.SchemaVersion, Title: strings.TrimSpace(n.Title),
		Occasion: n.Occasion, OccasionLabel: n.OccasionLabel,
		EventDate: n.EventDate, Timezone: n.Timezone, CountdownDays: n.CountdownDays, FinalLocalTime: n.FinalLocalTime,
		Discovery: Discovery{Mode: discoverFirstRelease}, Theme: theme,
		Blocks: []Block{}, Releases: []Release{},
	}
	if n.Occasion != customOccasion {
		d.OccasionLabel = ""
	}
	if d.Title == "" {
		d.Title = occasion.Label
	}
	if d.Title == "" {
		d.Title = strings.TrimSpace(n.OccasionLabel)
	}
	// The dates have to be real before days can be counted from them.
	if err := r.normalise(&d); err != nil {
		return d, err
	}

	if n.AtelierPages != "" {
		if n.Blank || len(n.Slots) != 0 {
			return Document{}, invalidDocument("atelier_pages", "Choose collection pages or a different starting layout.")
		}
		return r.startAtelier(d, tpl, n.AtelierPages)
	}
	if n.Blank {
		return d, nil
	}

	slots := n.Slots
	if slots == nil {
		slots = occasion.SuggestedSlots
	}
	if len(slots) == 0 {
		slots = []StarterSlot{{Time: targetTime, Kinds: []string{"letter"}}}
	}
	if len(slots) > r.Limits.Releases {
		return Document{}, invalidDocument("slots", fmt.Sprintf("A design holds up to %d chapters.", r.Limits.Releases))
	}
	zone, err := loadZone(d.Timezone)
	if err != nil {
		return Document{}, invalidDocument("timezone", "Choose a timezone from the list.")
	}
	day, _ := parseDate(d.EventDate)
	for _, s := range slots {
		if err := r.checkSlot(s); err != nil {
			return Document{}, invalidDocument("slots", "One of the suggested days isn’t possible.")
		}
		rel := Release{ID: uuid.New(), LocalDate: day.AddDate(0, 0, s.DayOffset).Format(time.DateOnly),
			LocalTime: s.Time, Notify: true, BlockIDs: []uuid.UUID{}}
		if s.Time == targetTime {
			rel.LocalTime = d.FinalLocalTime
		}
		if s.DayOffset < -d.CountdownDays {
			continue
		}
		// A note the evening before a midnight finale is fine; one after the
		// finale's own hour on the day is not.
		if s.DayOffset == 0 && rel.LocalTime > d.FinalLocalTime {
			continue
		}
		if at, _, problem := resolveWall(rel.LocalDate, rel.LocalTime, zone, nil); problem == wallFine && !at.After(now) {
			continue
		}
		for _, kind := range s.Kinds {
			entry, _ := r.latestBlock(kind)
			b := Block{ID: uuid.New(), Kind: kind, Version: entry.Version, Variant: tpl.Variants[kind],
				Props: slices.Clone(r.definitions[blockKey{kind, entry.Version}].blank)}
			d.Blocks = append(d.Blocks, b)
			rel.BlockIDs = append(rel.BlockIDs, b.ID)
		}
		d.Releases = append(d.Releases, rel)
	}
	return d, r.normalise(&d)
}

// copyOf is a new draft made from an old one: fresh IDs throughout, moved to
// the new date, carrying only the photographs keep has a copy of.
func copyOf(d Document, date, timezone, title string, keep map[uuid.UUID]uuid.UUID) Document {
	out := rebase(d, date, timezone, d.FinalLocalTime)
	if title = strings.TrimSpace(title); title != "" {
		out.Title = title
	}
	ids := map[uuid.UUID]uuid.UUID{}
	out.Blocks = slices.Clone(d.Blocks)
	for i := range out.Blocks {
		b := &out.Blocks[i]
		ids[b.ID] = uuid.New()
		b.ID = ids[b.ID]
		b.payload = b.payload.withPhotos(func(p PhotoRef) (PhotoRef, bool) {
			id, ok := keep[p.AssetID]
			p.AssetID = id
			return p, ok
		})
		b.Props = encodeProps(b.payload)
	}
	swap := func(old []uuid.UUID) []uuid.UUID {
		fresh := make([]uuid.UUID, len(old))
		for i, id := range old {
			fresh[i] = ids[id]
		}
		return fresh
	}
	for i := range out.Releases {
		r := &out.Releases[i]
		r.ID, r.BlockIDs, r.Scenes = uuid.New(), swap(r.BlockIDs), slices.Clone(r.Scenes)
		for j := range r.Scenes {
			r.Scenes[j].ID, r.Scenes[j].BlockIDs = uuid.New(), swap(r.Scenes[j].BlockIDs)
		}
	}
	return out
}
