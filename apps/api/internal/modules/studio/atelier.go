package studio

import (
	_ "embed"
	"encoding/json"
	"slices"
	"strings"

	"github.com/google/uuid"
)

//go:embed contract/atelier.json
var atelierWords []byte

type sampleWords struct {
	Title, Eyebrow, Greeting, Letter, End string
}

func (r *Registry) startAtelier(d Document, tpl Template, mode string) (Document, error) {
	words := map[string]sampleWords{}
	if err := json.Unmarshal(atelierWords, &words); err != nil {
		return Document{}, err
	}
	key, atelier := strings.CutPrefix(tpl.ID, "atelier-")
	sample, available := words[key]
	if !atelier || !available || tpl.Version != 1 || (mode != "blank" && mode != "sample") {
		return Document{}, invalidDocument("atelier_pages", "Choose a starting layout for this collection.")
	}
	release := Release{
		ID: uuid.New(), LocalDate: d.EventDate, LocalTime: d.FinalLocalTime, Notify: true,
	}
	pages := []struct {
		kind  string
		words payload
	}{
		{"hero", heroProps{Title: sample.Title, Subtitle: sample.Eyebrow}},
		{"letter", letterProps{Heading: sample.Greeting, Paragraphs: strings.Split(sample.Letter, "\n\n")}},
		{"final", finalProps{Message: sample.End}},
	}
	for _, page := range pages {
		entry, _ := r.latestBlock(page.kind)
		props := encodeProps(page.words)
		if mode == "blank" {
			props = slices.Clone(r.definitions[blockKey{page.kind, entry.Version}].blank)
		}
		id := uuid.New()
		d.Blocks = append(d.Blocks, Block{
			ID: id, Kind: page.kind, Version: entry.Version, Variant: tpl.Variants[page.kind], Props: props,
		})
		release.BlockIDs = append(release.BlockIDs, id)
		release.Scenes = append(release.Scenes, Scene{
			ID: uuid.New(), BlockIDs: []uuid.UUID{id}, Layout: "stack", Advance: advanceManual,
		})
	}
	d.Releases = append(d.Releases, release)
	return d, r.normalise(&d)
}
