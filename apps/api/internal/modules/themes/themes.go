// Package themes owns Our Season: a theme for each year, with its artwork and
// scripture, the declarations and prayer points a couple keeps under it, and
// what they write down as the year goes.
//
// The themes themselves are rows (migration 00049), the same for everybody.
// Everything written under one belongs to a couple, and a private reflection
// to one person: the server never sends it to the other.
package themes

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

var (
	ErrNoTheme  = apperr.NotFound("not_found", "There’s no theme for that year.")
	ErrNotFound = apperr.NotFound("not_found", "That isn’t here any more.")
)

const (
	maxLineRunes  = 300
	maxEntryRunes = 2000
)

type Theme struct {
	ID               uuid.UUID
	Year             int
	Title            string
	ScriptureRef     string
	ScriptureVersion string
	ScriptureText    string
	ArtworkURL       string
	ArtworkAlt       string
	ArtworkWidth     int
	ArtworkHeight    int
	CardURL          string
}

type LineKind string

const (
	Declaration LineKind = "declaration"
	Prayer      LineKind = "prayer"
)

// Line is one declaration or prayer point. AuthorID is nil on the theme's own.
type Line struct {
	ID        uuid.UUID
	AuthorID  *uuid.UUID
	Kind      LineKind
	Title     string
	Text      string
	Reference string
}

type EntryKind string

const (
	Reflection EntryKind = "reflection"
	Answered   EntryKind = "answered"
	Testimony  EntryKind = "testimony"
)

type Entry struct {
	ID       uuid.UUID
	AuthorID uuid.UUID
	Kind     EntryKind
	Private  bool
	LineID   *uuid.UUID
	Text     string
	Date     time.Time
}

// Summary is a theme in a list. Latest is the last thing the other partner
// shared under it, and is only looked up for the year they are in.
type Summary struct {
	Theme  Theme
	Active bool
	Latest *Latest
}

type Latest struct {
	Kind EntryKind
	Date time.Time
}

// View is one year's theme as one partner sees it.
type View struct {
	Theme   Theme
	Active  bool
	Lines   []Line
	Entries []Entry
}

// NewEntry is what somebody asks to have written down.
type NewEntry struct {
	Kind    string
	Text    string
	Private bool
	LineID  *uuid.UUID
}

func cleanText(text, empty string, limit int) (string, error) {
	text = strings.TrimSpace(text)
	switch {
	case text == "":
		return "", apperr.Validation(map[string]string{"text": empty})
	case utf8.RuneCountInString(text) > limit:
		return "", apperr.Validation(map[string]string{"text": fmt.Sprintf("Keep it under %d characters.", limit)})
	}
	return text, nil
}

func validateLine(text string) (string, error) {
	return cleanText(text, "Write a line first.", maxLineRunes)
}

func validateKind(kind string) (LineKind, error) {
	switch k := LineKind(kind); k {
	case Declaration, Prayer:
		return k, nil
	}
	return "", apperr.Validation(map[string]string{"kind": "Choose a declaration or a prayer point."})
}

func validateEntry(n NewEntry) (EntryKind, string, error) {
	kind := EntryKind(n.Kind)
	switch kind {
	case Reflection, Answered, Testimony:
	default:
		return "", "", apperr.Validation(map[string]string{"kind": "Choose a reflection, an answered prayer or a testimony."})
	}
	if err := validatePrivate(kind, n.Private); err != nil {
		return "", "", err
	}
	if n.LineID != nil && kind != Answered {
		return "", "", apperr.Validation(map[string]string{"line_id": "Only an answered prayer belongs to a prayer point."})
	}
	text, err := cleanText(n.Text, "Write a little first.", maxEntryRunes)
	return kind, text, err
}

// validatePrivate: the journal is for both of them, so only a reflection can
// be kept to oneself.
func validatePrivate(kind EntryKind, private bool) error {
	if private && kind != Reflection {
		return apperr.Validation(map[string]string{"private": "Only a reflection can be kept to yourself."})
	}
	return nil
}
