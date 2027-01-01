package themes

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

type service interface {
	List(ctx context.Context, userID uuid.UUID) ([]Summary, error)
	Get(ctx context.Context, userID uuid.UUID, year int) (View, error)
	AddLine(ctx context.Context, userID uuid.UUID, year int, kind, text string) (Line, error)
	UpdateLine(ctx context.Context, userID, id uuid.UUID, text string) (Line, error)
	DeleteLine(ctx context.Context, userID, id uuid.UUID) error
	AddEntry(ctx context.Context, userID uuid.UUID, year int, n NewEntry) (Entry, error)
	UpdateEntry(ctx context.Context, userID, id uuid.UUID, text string, private bool) (Entry, error)
	DeleteEntry(ctx context.Context, userID, id uuid.UUID) error
}

type Handler struct {
	svc service
}

func NewHandler(svc service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) RegisterRoutes(r *httpx.Router) {
	r.HandleAuthed("GET /themes", http.HandlerFunc(h.list))
	r.HandleAuthed("GET /themes/{year}", http.HandlerFunc(h.get))
	r.HandleAuthed("POST /themes/{year}/lines", http.HandlerFunc(h.addLine))
	r.HandleAuthed("PUT /themes/lines/{id}", http.HandlerFunc(h.updateLine))
	r.HandleAuthed("DELETE /themes/lines/{id}", http.HandlerFunc(h.deleteLine))
	r.HandleAuthed("POST /themes/{year}/entries", http.HandlerFunc(h.addEntry))
	r.HandleAuthed("PUT /themes/entries/{id}", http.HandlerFunc(h.updateEntry))
	r.HandleAuthed("DELETE /themes/entries/{id}", http.HandlerFunc(h.deleteEntry))
}

// The shapes in apps/web/src/lib/api/types.ts.
type scriptureDTO struct {
	Reference string `json:"reference"`
	Version   string `json:"version"`
	Text      string `json:"text"`
}

type artworkDTO struct {
	URL     string `json:"url"`
	Alt     string `json:"alt"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
	CardURL string `json:"card_url,omitempty"`
}

type themeDTO struct {
	Year      int          `json:"year"`
	Title     string       `json:"title"`
	Active    bool         `json:"active"`
	Scripture scriptureDTO `json:"scripture"`
	Artwork   artworkDTO   `json:"artwork"`
}

type latestDTO struct {
	Kind EntryKind `json:"kind"`
	Date string    `json:"date"`
}

type summaryDTO struct {
	themeDTO
	Latest *latestDTO `json:"latest"`
}

type lineDTO struct {
	ID        string   `json:"id"`
	Kind      LineKind `json:"kind"`
	Title     string   `json:"title,omitempty"`
	Text      string   `json:"text"`
	Reference string   `json:"reference,omitempty"`
	// Ours is false on the theme's own lines, which nobody can change.
	Ours bool `json:"ours"`
}

type entryDTO struct {
	ID       string    `json:"id"`
	AuthorID string    `json:"author_id"`
	Kind     EntryKind `json:"kind"`
	Private  bool      `json:"private"`
	LineID   *string   `json:"line_id"`
	Text     string    `json:"text"`
	Date     string    `json:"date"`
}

type viewDTO struct {
	themeDTO
	Lines   []lineDTO  `json:"lines"`
	Entries []entryDTO `json:"entries"`
}

func toThemeDTO(t Theme, active bool) themeDTO {
	return themeDTO{
		Year:      t.Year,
		Title:     t.Title,
		Active:    active,
		Scripture: scriptureDTO{Reference: t.ScriptureRef, Version: t.ScriptureVersion, Text: t.ScriptureText},
		Artwork:   artworkDTO{URL: t.ArtworkURL, Alt: t.ArtworkAlt, Width: t.ArtworkWidth, Height: t.ArtworkHeight, CardURL: t.CardURL},
	}
}

func toLineDTO(l Line) lineDTO {
	return lineDTO{ID: l.ID.String(), Kind: l.Kind, Title: l.Title, Text: l.Text, Reference: l.Reference, Ours: l.AuthorID != nil}
}

func toEntryDTO(e Entry) entryDTO {
	out := entryDTO{
		ID: e.ID.String(), AuthorID: e.AuthorID.String(), Kind: e.Kind, Private: e.Private,
		Text: e.Text, Date: e.Date.Format(time.DateOnly),
	}
	if e.LineID != nil {
		id := e.LineID.String()
		out.LineID = &id
	}
	return out
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	found, err := h.svc.List(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	out := make([]summaryDTO, 0, len(found))
	for _, s := range found {
		d := summaryDTO{themeDTO: toThemeDTO(s.Theme, s.Active)}
		if s.Latest != nil {
			d.Latest = &latestDTO{Kind: s.Latest.Kind, Date: s.Latest.Date.Format(time.DateOnly)}
		}
		out = append(out, d)
	}
	httpx.Data(w, http.StatusOK, out)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	userID, year, ok := callerAndYear(w, r)
	if !ok {
		return
	}
	v, err := h.svc.Get(r.Context(), userID, year)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	out := viewDTO{
		themeDTO: toThemeDTO(v.Theme, v.Active),
		Lines:    make([]lineDTO, 0, len(v.Lines)),
		Entries:  make([]entryDTO, 0, len(v.Entries)),
	}
	for _, l := range v.Lines {
		out.Lines = append(out.Lines, toLineDTO(l))
	}
	for _, e := range v.Entries {
		out.Entries = append(out.Entries, toEntryDTO(e))
	}
	httpx.Data(w, http.StatusOK, out)
}

type lineRequest struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
}

type lineTextRequest struct {
	Text string `json:"text"`
}

type entryRequest struct {
	Kind    string  `json:"kind"`
	Text    string  `json:"text"`
	Private bool    `json:"private"`
	LineID  *string `json:"line_id"`
}

type entryEditRequest struct {
	Text    string `json:"text"`
	Private bool   `json:"private"`
}

func (h *Handler) addLine(w http.ResponseWriter, r *http.Request) {
	userID, year, ok := callerAndYear(w, r)
	if !ok {
		return
	}
	var req lineRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	l, err := h.svc.AddLine(r.Context(), userID, year, req.Kind, req.Text)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusCreated, toLineDTO(l))
}

func (h *Handler) updateLine(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndID(w, r)
	if !ok {
		return
	}
	var req lineTextRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	l, err := h.svc.UpdateLine(r.Context(), userID, id, req.Text)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toLineDTO(l))
}

func (h *Handler) deleteLine(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndID(w, r)
	if !ok {
		return
	}
	if err := h.svc.DeleteLine(r.Context(), userID, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h *Handler) addEntry(w http.ResponseWriter, r *http.Request) {
	userID, year, ok := callerAndYear(w, r)
	if !ok {
		return
	}
	var req entryRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	n := NewEntry{Kind: req.Kind, Text: req.Text, Private: req.Private}
	if req.LineID != nil {
		id, err := uuid.Parse(*req.LineID)
		if err != nil {
			httpx.Error(w, r, ErrNotFound)
			return
		}
		n.LineID = &id
	}
	e, err := h.svc.AddEntry(r.Context(), userID, year, n)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusCreated, toEntryDTO(e))
}

func (h *Handler) updateEntry(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndID(w, r)
	if !ok {
		return
	}
	var req entryEditRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	e, err := h.svc.UpdateEntry(r.Context(), userID, id, req.Text, req.Private)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toEntryDTO(e))
}

func (h *Handler) deleteEntry(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndID(w, r)
	if !ok {
		return
	}
	if err := h.svc.DeleteEntry(r.Context(), userID, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func caller(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	userID, ok := authctx.UserID(r.Context())
	if !ok {
		httpx.Error(w, r, apperr.Unauthenticated("unauthenticated", "Authentication required."))
		return uuid.UUID{}, false
	}
	return userID, true
}

func callerAndYear(w http.ResponseWriter, r *http.Request) (uuid.UUID, int, bool) {
	userID, ok := caller(w, r)
	if !ok {
		return uuid.UUID{}, 0, false
	}
	year, err := strconv.Atoi(r.PathValue("year"))
	if err != nil {
		httpx.Error(w, r, ErrNoTheme)
		return uuid.UUID{}, 0, false
	}
	return userID, year, true
}

func callerAndID(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	userID, ok := caller(w, r)
	if !ok {
		return uuid.UUID{}, uuid.UUID{}, false
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httpx.Error(w, r, ErrNotFound)
		return uuid.UUID{}, uuid.UUID{}, false
	}
	return userID, id, true
}
