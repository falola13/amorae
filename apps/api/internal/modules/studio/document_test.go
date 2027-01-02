package studio

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

func registry(t *testing.T) *Registry {
	t.Helper()
	r, err := NewRegistry()
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func fixture(t *testing.T, name string) []byte {
	t.Helper()
	raw, err := os.ReadFile("contract/fixtures/" + name + ".json")
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func parsed(t *testing.T, name string) Document {
	t.Helper()
	d, err := registry(t).ParseDocument(fixture(t, name))
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	return d
}

func errorCode(err error) string {
	var e *apperr.Error
	if errors.As(err, &e) {
		return e.Code
	}
	return ""
}

func TestFixturesParseAndAreStable(t *testing.T) {
	r := registry(t)
	for _, name := range []string{"valentine", "birthday", "archive"} {
		first, err := r.ParseDocument(fixture(t, name))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		once, _ := json.Marshal(first)
		again, err := r.ParseDocument(once)
		if err != nil {
			t.Fatalf("%s, a second time: %v", name, err)
		}
		// Reading what was written must change nothing.
		if twice, _ := json.Marshal(again); !bytes.Equal(once, twice) {
			t.Errorf("%s changed on the second pass:\n%s\n%s", name, once, twice)
		}
	}
	// A block with no version is version one.
	if v := parsed(t, "archive").Blocks[0].Version; v != 1 {
		t.Errorf("version = %d, want 1", v)
	}
}

func TestParseDocumentRefuses(t *testing.T) {
	good := string(fixture(t, "valentine"))
	cases := map[string]struct{ from, to, code string }{
		"an unknown field":           {`"schema_version": 1,`, `"schema_version": 1, "couple_id": "x",`, "studio_invalid_document"},
		"a field inside a block":     {`"heading": "A week to go"`, `"heading": "x", "html": "<b>"`, "studio_invalid_document"},
		"a newer schema":             {`"schema_version": 1,`, `"schema_version": 2,`, "studio_unsupported_version"},
		"a newer block":              {`"kind": "hero", "version": 1`, `"kind": "hero", "version": 9`, "studio_unsupported_version"},
		"a block nobody knows":       {`"kind": "hero"`, `"kind": "script"`, "studio_invalid_document"},
		"an unknown occasion":        {`"valentine"`, `"eid"`, "studio_invalid_document"},
		"a day that does not exist":  {`"event_date": "2027-02-14"`, `"event_date": "2027-02-30"`, "studio_invalid_document"},
		"an unknown zone":            {`"Africa/Lagos"`, `"Mars/Base"`, "studio_invalid_document"},
		"the server's own zone":      {`"Africa/Lagos"`, `"Local"`, "studio_invalid_document"},
		"a palette nobody made":      {`"palette_id": "cream-ink"`, `"palette_id": "url(x)"`, "studio_invalid_document"},
		"a colour that is not one":   {`{"palette_id": "night-gold"}`, `{"colors": {"paper": "red;}", "ink": "#000000", "muted": "#000000", "accent": "#000000"}}`, "studio_invalid_document"},
		"two blocks with one ID":     {`0000000000b2", "kind"`, `0000000000b1", "kind"`, "studio_invalid_document"},
		"a block in two chapters":    {`["00000000-0000-4000-8000-0000000000b1"], "notify"`, `["00000000-0000-4000-8000-0000000000b2"], "notify"`, "studio_invalid_document"},
		"a block that isn't there":   {`["00000000-0000-4000-8000-0000000000b1"], "notify"`, `["00000000-0000-4000-8000-0000000000bf"], "notify"`, "studio_invalid_document"},
		"scenes that do not match":   {`["00000000-0000-4000-8000-0000000000b3"], "layout"`, `[], "layout"`, "studio_invalid_document"},
		"a scene that hardly stays":  {`"dwell_ms": 5000`, `"dwell_ms": 10`, "studio_invalid_document"},
		"a NUL":                      {`A note first`, `A note\u0000first`, "studio_invalid_document"},
		"something after the end":    {"\n}\n", "\n}{}\n", "studio_invalid_document"},
		"a title past its limit":     {`Dinner, and one thing before it`, strings.Repeat("é", 101), "studio_invalid_document"},
		"more than it will carry":    {`Happy Valentine’s Day.`, strings.Repeat("x", 131072), "studio_document_too_large"},
		"an opening nobody made":     {`"intensity": "subtle"}`, `"intensity": "subtle", "opening": "fireworks"}`, "studio_invalid_document"},
		"a palette inside the theme": {`"intensity": "subtle"}`, `"intensity": "subtle", "appearance": {"palette_id": "night-gold"}}`, "studio_invalid_document"},
	}
	r := registry(t)
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			raw := strings.Replace(good, c.from, c.to, 1)
			if raw == good {
				t.Fatal("the fixture no longer contains what this case changes")
			}
			if _, err := r.ParseDocument([]byte(raw)); errorCode(err) != c.code {
				t.Errorf("err = %v, want %s", err, c.code)
			}
		})
	}
	// Characters are counted, not bytes.
	if _, err := r.ParseDocument([]byte(strings.Replace(good, "Dinner, and one thing before it", strings.Repeat("é", 100), 1))); err != nil {
		t.Errorf("a hundred accented letters: %v", err)
	}
}

// A new occasion is a record and nothing else.
func TestANewOccasionIsOnlyData(t *testing.T) {
	m, _ := contractFiles.ReadFile("contract/manifest.json")
	c, _ := contractFiles.ReadFile("contract/occasions.json")
	c = bytes.Replace(c, []byte(`"items": [`), []byte(`"items": [
		{"id": "eid", "version": 1, "label_key": "occasion.eid", "label": "Eid", "template_ids": ["botanical"],
		 "suggested_slots": [{"day_offset": 0, "time": "target", "kinds": ["hero", "letter"]}]},`), 1)
	r, err := buildRegistry(m, c, definitions())
	if err != nil {
		t.Fatal(err)
	}
	raw := bytes.Replace(fixture(t, "valentine"), []byte(`"valentine"`), []byte(`"eid"`), 1)
	if _, err := r.ParseDocument(raw); err != nil {
		t.Errorf("the new occasion: %v", err)
	}
	if _, err := registry(t).ParseDocument(raw); errorCode(err) != "studio_invalid_document" {
		t.Errorf("without its record: %v", err)
	}
}

// Every definition has to read its own starting point, list nested photos and
// belong to exactly one manifest entry.
func TestDefinitionsAreComplete(t *testing.T) {
	r := registry(t)
	for _, d := range definitions() {
		p, err := d.decode(d.blank)
		if err != nil {
			t.Errorf("%s: %v", d.Kind, err)
			continue
		}
		if !p.empty() {
			t.Errorf("%s does not start empty", d.Kind)
		}
		p.bounds(&r.Limits, func(field, m string) { t.Errorf("%s starts out invalid: %s %s", d.Kind, field, m) })
	}
	m, _ := contractFiles.ReadFile("contract/manifest.json")
	c, _ := contractFiles.ReadFile("contract/occasions.json")
	if _, err := buildRegistry(m, c, definitions()[1:]); err == nil {
		t.Error("a block with no definition was accepted")
	}
	if _, err := buildRegistry(m, c, append(definitions(), definitions()[0])); err == nil {
		t.Error("a block defined twice was accepted")
	}
	for _, tpl := range r.Templates {
		if err := r.checkTheme(&tpl.Theme); err != nil {
			t.Errorf("template %s: %v", tpl.ID, err)
		}
		for kind, v := range tpl.Variants {
			b, ok := r.latestBlock(kind)
			if !ok || !strings.Contains(strings.Join(b.Variants, " "), v) {
				t.Errorf("template %s asks %s for %q", tpl.ID, kind, v)
			}
		}
		if len(tpl.Variants) != len(r.Blocks) {
			t.Errorf("template %s covers %d of %d blocks", tpl.ID, len(tpl.Variants), len(r.Blocks))
		}
	}
}

func TestMadeCard(t *testing.T) {
	r := registry(t)
	tpl, ok := r.template(MadeTemplate, 0)
	if !ok {
		t.Fatal("there is no template for a made card")
	}
	good := Card{Layout: "label", Pattern: "checks", Strength: "bold", Case: "upper", Size: "huge", Tilt: "left", Edge: "line"}
	theme := tpl.Theme
	theme.Design = &good
	if err := r.checkTheme(&theme); err != nil {
		t.Fatal(err)
	}
	if got := r.settleTheme(theme, nil); got.Design == nil || *got.Design != good {
		t.Errorf("the design was lost when settled: %+v", got.Design)
	}
	for _, spoil := range []func(*Card){
		func(c *Card) { c.Layout = "" }, func(c *Card) { c.Pattern = "url(x)" }, func(c *Card) { c.Edge = "dashed" },
	} {
		bad := good
		spoil(&bad)
		theme.Design = &bad
		if err := r.checkTheme(&theme); err == nil {
			t.Errorf("%+v was accepted", bad)
		}
	}
	theme = r.Templates[0].Theme
	theme.Design = &good
	if err := r.checkTheme(&theme); err == nil {
		t.Error("another look was given a design")
	}
}

func TestAssetsAreFoundWhereverTheyAreNested(t *testing.T) {
	raw := bytes.Replace(fixture(t, "archive"), []byte(`"paragraphs": [
          "Kept from last year."
        ]`), []byte(`"items": [{"date": "2026-01-01", "title": "x", "body": "", "photo": {"asset_id": "00000000-0000-4000-8000-0000000000f1", "alt": ""}}]`), 1)
	raw = bytes.Replace(raw, []byte(`"letter",
      "variant": "editorial"`), []byte(`"timeline",
      "variant": "chapters"`), 1)
	d, err := registry(t).ParseDocument(raw)
	if err != nil {
		t.Fatal(err)
	}
	if got := d.assets(); len(got) != 1 {
		t.Errorf("assets = %v", got)
	}
}
