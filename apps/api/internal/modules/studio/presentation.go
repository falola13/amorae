package studio

import (
	"github.com/google/uuid"
)

// Presentation is settled when a chapter is published, not when it is read.
// A snapshot names its colours outright, so a palette that changes later
// cannot repaint something already sent.

// settle writes out the colours an override refers to by name. A palette and
// custom colours at the same scope: the custom colours win.
func (r *Registry) settle(a *Appearance) *Appearance {
	if a == nil {
		return nil
	}
	out := *a
	if out.PaletteID != "" && out.Colors == nil {
		colors, _ := r.palette(out.PaletteID)
		out.Colors = &colors
	}
	return &out
}

// settleTheme folds the template's defaults, the design's own choices and the
// chapter's overrides into one theme with nothing left to inherit.
func (r *Registry) settleTheme(t Theme, over *Appearance) Theme {
	base, _ := r.template(t.TemplateID, t.TemplateVersion)
	out := t
	look := Appearance{}
	if base.Theme.Appearance != nil {
		look = *base.Theme.Appearance
	}
	merge(&look, t.Appearance)
	if look.Colors == nil {
		colors, _ := r.palette(t.PaletteID)
		look.Colors = &colors
	}
	if over = r.settle(over); over != nil {
		if over.PaletteID != "" {
			out.PaletteID = over.PaletteID
		}
		if over.HeadingFont != "" {
			out.HeadingFont = over.HeadingFont
		}
		if over.BodyFont != "" {
			out.BodyFont = over.BodyFont
		}
		if over.Motion != "" {
			out.Motion = over.Motion
		}
		merge(&look, over)
	}
	// These live on the theme itself.
	look.PaletteID, look.HeadingFont, look.BodyFont, look.Motion = "", "", "", ""
	out.Appearance = &look
	return out
}

// merge lays what over sets on top of base.
func merge(base, over *Appearance) {
	if over == nil {
		return
	}
	if over.Colors != nil {
		base.Colors = over.Colors
	}
	for _, f := range []struct {
		to   *string
		from string
	}{
		{&base.PaletteID, over.PaletteID}, {&base.HeadingFont, over.HeadingFont}, {&base.BodyFont, over.BodyFont},
		{&base.Scale, over.Scale}, {&base.Spacing, over.Spacing}, {&base.Width, over.Width}, {&base.Align, over.Align},
		{&base.Frame, over.Frame}, {&base.DecorationID, over.DecorationID}, {&base.Motion, over.Motion},
	} {
		if f.from != "" {
			*f.to = f.from
		}
	}
	if over.DelayMS != nil {
		base.DelayMS = over.DelayMS
	}
	if over.DurationMS != nil {
		base.DurationMS = over.DurationMS
	}
}

// scenesOf is a chapter's scenes with their looks settled. A chapter nobody
// arranged reads as one ordered stack.
func (r *Registry) scenesOf(rel Release) []Scene {
	if len(rel.Scenes) == 0 {
		return []Scene{{
			// From the chapter's own ID, so the same chapter always gets the same one.
			ID:       uuid.NewSHA1(rel.ID, []byte("scene")),
			BlockIDs: rel.BlockIDs, Layout: "stack", Advance: advanceManual,
		}}
	}
	out := make([]Scene, len(rel.Scenes))
	for i, s := range rel.Scenes {
		s.Appearance = r.settle(s.Appearance)
		out[i] = s
	}
	return out
}

// blocksOf is a chapter's blocks in reading order, looks settled.
func (r *Registry) blocksOf(d Document, rel Release) []Block {
	byID := d.blocksByID()
	out := make([]Block, 0, len(rel.BlockIDs))
	for _, id := range rel.BlockIDs {
		b := byID[id]
		b.Appearance = r.settle(b.Appearance)
		out = append(out, b)
	}
	return out
}
