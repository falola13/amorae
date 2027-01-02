package studio

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
)

// Snapshot is one chapter as it was published: everything the reader needs,
// owing nothing to the draft, the template or the palette list.
type Snapshot struct {
	ID                  uuid.UUID
	PublishedRevision   int64
	Position            int
	OpensAt             time.Time
	LocalDate           string
	LocalTime           string
	OffsetMinutes       int
	Label               string
	PresentationVersion int
	Theme               Theme
	Scenes              []Scene
	Blocks              []Block
	Notify              bool
	CancelledAt         *time.Time
	CreatedAt           time.Time
}

func (s Snapshot) due(now time.Time) bool {
	return s.CancelledAt == nil && !s.OpensAt.After(now)
}

// Review is what publishing now would do, and what stands in its way.
type Review struct {
	Errors   []Issue
	Warnings []Issue
	Plan     Plan
}

// published is what is already out: the document it came from and the
// chapters copied from it.
type published struct {
	document Document
	releases []Snapshot
}

// opened is the chapters that have opened, as they were written. They are
// frozen, so the editor shows them and lets go of any edit to them.
func (p *published) opened(now time.Time) ([]Release, []Block) {
	releases, blocks := []Release{}, []Block{}
	if p == nil {
		return releases, blocks
	}
	byID := p.document.blocksByID()
	for _, r := range p.document.Releases {
		if !p.due(r.ID, now) {
			continue
		}
		releases = append(releases, r)
		for _, id := range r.BlockIDs {
			blocks = append(blocks, byID[id])
		}
	}
	return releases, blocks
}

func (p *published) due(id uuid.UUID, now time.Time) bool {
	return p != nil && slices.ContainsFunc(p.releases, func(s Snapshot) bool { return s.ID == id && s.due(now) })
}

// openNow moves chapters to this minute. If that leaves one of them the last,
// and nobody has been promised a later finale, the finale is now too: a single
// letter sent tonight is the whole of it.
func openNow(d Document, ids []uuid.UUID, discovered bool, now time.Time) (Document, error) {
	if len(ids) == 0 {
		return d, nil
	}
	zone, err := loadZone(d.Timezone)
	if err != nil {
		return d, invalidDocument("timezone", "Choose a timezone from the list.")
	}
	local := now.In(zone)
	date, clock, offset := local.Format(time.DateOnly), local.Format("15:04"), offsetMinutes(now, zone)

	d.Releases = slices.Clone(d.Releases)
	for _, id := range ids {
		i := slices.IndexFunc(d.Releases, func(r Release) bool { return r.ID == id })
		if i < 0 {
			return d, invalidDocument("release_now_ids", "That chapter isn’t in this design.")
		}
		d.Releases[i].LocalDate, d.Releases[i].LocalTime, d.Releases[i].UTCOffsetMinutes = date, clock, &offset
	}
	if discovered {
		return d, nil
	}
	p, _ := plan(d)
	if n := len(p.Releases); n == len(d.Releases) && n > 0 && !p.Releases[n-1].OpensAt.After(now) {
		d.EventDate, d.FinalLocalTime, d.FinalUTCOffsetMinutes = date, clock, &offset
	}
	return d, nil
}

// review checks everything publishing requires. ready says which photographs
// have arrived; before is nil until something has been published.
func (r *Registry) review(e Experience, d Document, before *published, ready map[uuid.UUID]bool, now time.Time) Review {
	var errs, warns issues
	if blankText(d.Title) {
		errs.add("incomplete", "title", "Give this a title. Only you see it.")
	}
	if d.Occasion == customOccasion && blankText(d.OccasionLabel) {
		errs.add("incomplete", "occasion_label", "Name the occasion.")
	}
	if len(d.Releases) == 0 {
		errs.add("incomplete", "releases", "Add a chapter.")
	}

	p, clock := plan(d)
	errs = append(errs, clock...)
	discovered := e.discovered(now)

	placed := map[uuid.UUID]bool{}
	byID := d.blocksByID()
	for _, rel := range d.Releases {
		if before.due(rel.ID, now) {
			for _, id := range rel.BlockIDs {
				placed[id] = true
			}
			continue
		}
		if len(rel.BlockIDs) == 0 {
			errs.release(rel.ID, "incomplete", "block_ids", "This chapter is empty. Add something, or take it out.")
		}
		for _, id := range rel.BlockIDs {
			placed[id] = true
			r.reviewBlock(byID[id], d, ready, &errs, &warns)
		}
		for _, s := range rel.Scenes {
			if len(s.BlockIDs) == 0 {
				errs.release(rel.ID, "incomplete", "scenes", "One of the scenes is empty. Add something, or take it out.")
			}
			if s.Advance != advanceTimed {
				continue
			}
			if s.DwellMS == nil {
				errs.release(rel.ID, "incomplete", "scenes", "Choose how long the timed scene stays.")
			}
			for _, id := range s.BlockIDs {
				if b, _ := r.block(byID[id].Kind, byID[id].Version); b.Reading {
					errs.release(rel.ID, "timed_reading", "scenes", "A scene with words to read waits for a tap, not a timer.")
					break
				}
			}
		}
	}
	for _, b := range d.Blocks {
		if !placed[b.ID] {
			errs.block(b.ID, "unplaced", "release", "This isn’t in any chapter. Move it into one, or take it out.")
		}
	}

	for _, rel := range p.Releases {
		if !rel.OpensAt.After(now) && !before.due(rel.ReleaseID, now) && !isThisMinute(rel.OpensAt, now) {
			errs.release(rel.ReleaseID, "in_the_past", "local_date", "This time has passed. Open it now, or choose a later one.")
		}
	}
	if !discovered && len(clock) == 0 && len(p.Releases) > 0 && !p.Releases[len(p.Releases)-1].OpensAt.Equal(p.FinalAt) {
		errs.add("finale_mismatch", "final_local_time", "Nothing opens at the final moment. Move the last chapter to it, or end earlier.")
	}
	if p.FinalAt.After(now.AddDate(0, 0, r.Limits.PlanningDays)) {
		errs.add("too_far", "event_date", "Studio plans up to two years ahead.")
	}
	if d.Discovery.Mode == discoverCountdown && !discovered {
		if d.Discovery.TeaserTitle == "" {
			warns.add("plain_teaser", "discovery.teaser_title", "The countdown has no title, so it says “Something is waiting for you”.")
		}
		if !p.StartsAt.IsZero() && !p.StartsAt.After(now) {
			warns.add("countdown_now", "discovery.mode", "The countdown has already begun, so they’ll see it as soon as you schedule this.")
		}
	}
	return Review{Errors: errs, Warnings: warns, Plan: p}
}

// isThisMinute allows for a chapter opened now: its time is written to the
// minute, which has always just begun.
func isThisMinute(at, now time.Time) bool { return now.Sub(at) < time.Minute }

func (r *Registry) reviewBlock(b Block, d Document, ready map[uuid.UUID]bool, errs, warns *issues) {
	b.payload.missing(func(field, message string) { errs.block(b.ID, "incomplete", field, message) })
	if b.Kind == "countdown" && d.Discovery.Mode != discoverCountdown {
		errs.block(b.ID, "countdown_hidden", "kind", "A countdown shows the date. Turn on the countdown in Schedule, or take this out.")
	}
	for _, ph := range b.payload.photos() {
		if !ready[ph.AssetID] {
			errs.block(b.ID, "photo_not_ready", "photo", "A photo hasn’t finished uploading.")
		}
		if blankText(ph.Alt) {
			warns.block(b.ID, "no_alt", "alt", "Describe the photo for anyone who can’t see it.")
		}
	}
}

// frozen refuses a change to anything they have already been shown: a chapter
// that has opened, or the date and countdown once it has been discovered.
func frozen(e Experience, d Document, before *published, now time.Time) error {
	if before == nil {
		return nil
	}
	old := before.document
	for _, rel := range old.Releases {
		if !before.due(rel.ID, now) {
			continue
		}
		mine, ok := d.release(rel.ID)
		if !ok || !sameChapter(old, rel, d, mine) {
			return ErrReleaseOpened
		}
	}
	if e.discovered(now) && !samePromise(old, d) {
		return ErrScheduleFrozen
	}
	return nil
}

func samePromise(a, b Document) bool {
	return a.EventDate == b.EventDate && a.Timezone == b.Timezone && a.CountdownDays == b.CountdownDays &&
		a.FinalLocalTime == b.FinalLocalTime && a.Discovery == b.Discovery &&
		sameOffset(a.FinalUTCOffsetMinutes, b.FinalUTCOffsetMinutes)
}

func sameOffset(a, b *int) bool { return a == b || (a != nil && b != nil && *a == *b) }

// sameChapter compares what the creator wrote, before any default is applied:
// a template whose defaults change is not the creator changing a chapter.
func sameChapter(da Document, a Release, db Document, b Release) bool {
	type written struct {
		Release Release
		Blocks  []Block
	}
	pick := func(d Document, r Release) []byte {
		byID := d.blocksByID()
		w := written{Release: r}
		for _, id := range r.BlockIDs {
			w.Blocks = append(w.Blocks, byID[id])
		}
		raw, _ := json.Marshal(w) // both came from JSON
		return raw
	}
	return bytes.Equal(pick(da, a), pick(db, b))
}

// snapshots copies every chapter that has not opened yet. The ones that have
// are left exactly as they are stored.
func (r *Registry) snapshots(d Document, p Plan, before *published, revision int64, now time.Time) []Snapshot {
	out := []Snapshot{}
	for i, planned := range p.Releases {
		if before.due(planned.ReleaseID, now) {
			continue
		}
		rel, _ := d.release(planned.ReleaseID)
		out = append(out, Snapshot{
			ID: rel.ID, PublishedRevision: revision, Position: i,
			OpensAt: planned.OpensAt, LocalDate: rel.LocalDate, LocalTime: rel.LocalTime, OffsetMinutes: planned.OffsetMinutes,
			Label: rel.Label, PresentationVersion: r.PresentationVersion,
			Theme: r.settleTheme(d.Theme, rel.Appearance), Scenes: r.scenesOf(rel), Blocks: r.blocksOf(d, rel),
			Notify: rel.Notify, CreatedAt: now,
		})
	}
	return out
}

// decodeBlocks reads stored blocks back with their payloads, so a snapshot
// passes through the same definitions on its way out as it did going in.
func (r *Registry) decodeBlocks(raw []byte) ([]Block, error) {
	var blocks []Block
	if err := json.Unmarshal(raw, &blocks); err != nil {
		return nil, fmt.Errorf("reading stored blocks: %w", err)
	}
	for i := range blocks {
		if err := r.decodeBlock(&blocks[i]); err != nil {
			return nil, err
		}
	}
	return blocks, nil
}
