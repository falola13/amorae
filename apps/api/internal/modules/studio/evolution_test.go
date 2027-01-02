package studio

import (
	"encoding/json"
	"go/parser"
	"go/token"
	"strings"
	"testing"
)

// A newer version of a template or a block sits beside the old one. What was
// made with the old one keeps it, and only something new gets the newer.
func TestANewerVersionLeavesOldWorkAlone(t *testing.T) {
	m, _ := contractFiles.ReadFile("contract/manifest.json")
	c, _ := contractFiles.ReadFile("contract/occasions.json")
	var next manifest
	if err := json.Unmarshal(m, &next); err != nil {
		t.Fatal(err)
	}
	old := parsed(t, "valentine")
	kind := old.Blocks[0].Kind

	tpl, _ := registry(t).template(old.Theme.TemplateID, 0)
	tpl.Version, tpl.Theme.TemplateVersion = 2, 2
	next.Templates = append(next.Templates, tpl)
	entry, _ := registry(t).latestBlock(kind)
	entry.Version = 2
	entry.Variants = append([]string{"test-only"}, entry.Variants...)
	next.Blocks = append(next.Blocks, entry)
	defs := definitions()
	for _, d := range definitions() {
		if d.Kind == kind {
			d.Version = 2
			defs = append(defs, d)
		}
	}
	m, _ = json.Marshal(next)
	r, err := buildRegistry(m, c, defs)
	if err != nil {
		t.Fatal(err)
	}

	before, _ := json.Marshal(old)
	// Twice, since reading it must settle rather than drift.
	after := before
	for range 2 {
		d, err := r.ParseDocument(after)
		if err != nil {
			t.Fatal(err)
		}
		after, _ = json.Marshal(d)
	}
	if string(before) != string(after) {
		t.Error("reading an old document with a newer registry changed it")
	}
	if got, _ := r.template(tpl.ID, 0); got.Version != 2 {
		t.Errorf("something new starts from version %d", got.Version)
	}
	if got, _ := r.latestBlock(kind); got.Version != 2 {
		t.Errorf("a new %s is version %d", kind, got.Version)
	}
	// A registry that has not heard of the version says so and keeps its hands off.
	old.Blocks[0].Version = 2
	raw, _ := json.Marshal(old)
	if _, err := registry(t).ParseDocument(raw); err == nil {
		t.Error("an older registry accepted a block version it cannot read")
	}
}

// The rules know nothing of Postgres, HTTP or the photo provider.
func TestTheRulesImportNoInfrastructure(t *testing.T) {
	for _, file := range []string{
		"blocks.go", "designs.go", "document.go", "presentation.go", "publish.go",
		"registry.go", "schedule.go", "service.go", "starter.go", "studio.go",
	} {
		f, err := parser.ParseFile(token.NewFileSet(), file, nil, parser.ImportsOnly)
		if err != nil {
			t.Fatal(err)
		}
		for _, i := range f.Imports {
			for _, banned := range []string{"pgx", "net/http", "database", "httpx", "platform/photos", "internal/modules"} {
				if strings.Contains(i.Path.Value, banned) {
					t.Errorf("%s imports %s", file, i.Path.Value)
				}
			}
		}
	}
}
