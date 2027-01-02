package studio

import "testing"

func TestSettleThemeInheritsThenOverrides(t *testing.T) {
	r := registry(t)
	d := parsed(t, "valentine")
	got := r.settleTheme(d.Theme, nil)
	// From the template: what the design never set.
	if got.Appearance.Scale != "large" || got.Appearance.DecorationID != "hairline" {
		t.Errorf("defaults did not come through: %+v", got.Appearance)
	}
	// Colours are written out, so the palette can change later.
	if got.Appearance.Colors == nil || got.Appearance.Colors.Paper != "#f7f1e6" {
		t.Errorf("colours = %+v", got.Appearance.Colors)
	}

	d.Theme.Appearance = &Appearance{Scale: "small"}
	got = r.settleTheme(d.Theme, &Appearance{PaletteID: "night-gold", HeadingFont: "manrope", Motion: "none"})
	if got.PaletteID != "night-gold" || got.HeadingFont != "manrope" || got.Motion != "none" ||
		got.Appearance.Scale != "small" || got.Appearance.Colors.Paper != "#14100e" {
		t.Errorf("chapter overrides: %+v %+v", got, got.Appearance)
	}
	if got.Appearance.PaletteID != "" || got.Appearance.Motion != "" {
		t.Error("a settled theme says its palette or motion twice")
	}

	own := Colors{Paper: "#ffffff", Ink: "#000000", Muted: "#333333", Accent: "#111111"}
	if got = r.settleTheme(d.Theme, &Appearance{PaletteID: "night-gold", Colors: &own}); *got.Appearance.Colors != own {
		t.Error("custom colours should win over a palette at the same scope")
	}
	// A settled theme is still a valid one, and settling it again changes nothing.
	if err := r.checkTheme(&got); err != nil {
		t.Errorf("settled theme: %v", err)
	}
	if again := r.settleTheme(got, nil); *again.Appearance.Colors != *got.Appearance.Colors || again.Appearance.Scale != got.Appearance.Scale {
		t.Error("settling twice changed the theme")
	}
}

func TestAChapterWithNoScenesIsOneStack(t *testing.T) {
	r := registry(t)
	rel := parsed(t, "archive").Releases[0]
	a, b := r.scenesOf(rel), r.scenesOf(rel)
	if len(a) != 1 || a[0].Layout != "stack" || a[0].ID != b[0].ID || len(a[0].BlockIDs) != 1 {
		t.Errorf("scenes = %+v", a)
	}
}
