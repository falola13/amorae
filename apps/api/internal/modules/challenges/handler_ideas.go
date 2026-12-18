package challenges

import (
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

var errSayYesOrNo = apperr.Validation(map[string]string{"accept": "Say yes or not now."})

// The shape in apps/web/src/lib/api/types.ts.
type suggestionDTO struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Why         string   `json:"why"`
	Category    string   `json:"category"`
	Kind        string   `json:"kind"`
	Days        int      `json:"days"`
	Measure     string   `json:"measure"`
	Unit        string   `json:"unit"`
	DailyTarget *float64 `json:"daily_target"`
	Prompts     []string `json:"prompts"`
	CreatedAt   string   `json:"created_at"`
	ExpiresAt   string   `json:"expires_at"`
	TweaksLeft  int      `json:"tweaks_left"`
}

func toSuggestionDTO(s Suggestion) suggestionDTO {
	prompts := s.Prompts
	if prompts == nil {
		prompts = []string{}
	}
	return suggestionDTO{
		ID: s.ID.String(), Title: s.Title, Why: s.Why, Category: s.Category, Kind: string(s.Kind),
		Days: s.Days, Measure: string(s.Measure), Unit: s.Unit, DailyTarget: s.DailyTarget, Prompts: prompts,
		CreatedAt: s.CreatedAt.UTC().Format(time.RFC3339), ExpiresAt: s.ExpiresAt.UTC().Format(time.RFC3339),
		TweaksLeft: s.TweaksLeft,
	}
}

type tweakRequest struct {
	Request string `json:"request"`
}

type acceptRequest struct {
	Title       *string  `json:"title"`
	Days        *int     `json:"days"`
	Unit        *string  `json:"unit"`
	DailyTarget *float64 `json:"daily_target"`
	Kind        *string  `json:"kind"`
	StartedOn   *string  `json:"started_on"`
	Prompts     []string `json:"prompts"`
}

type respondRequest struct {
	Accept *bool `json:"accept"`
}

func (h *Handler) currentSuggestion(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	s, found, err := h.ideas.Current(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if !found {
		httpx.Data(w, http.StatusOK, nil)
		return
	}
	httpx.Data(w, http.StatusOK, toSuggestionDTO(s))
}

func (h *Handler) askSuggestion(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	s, err := h.ideas.Ask(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusCreated, toSuggestionDTO(s))
}

func (h *Handler) tweakSuggestion(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := suggestionCaller(w, r)
	if !ok {
		return
	}
	var req tweakRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	s, err := h.ideas.Tweak(r.Context(), userID, id, req.Request)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toSuggestionDTO(s))
}

func (h *Handler) acceptSuggestion(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := suggestionCaller(w, r)
	if !ok {
		return
	}
	// Every field is optional, so an empty body is "as it is".
	var req acceptRequest
	if err := httpx.DecodeOptional(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	v, err := h.ideas.Accept(r.Context(), userID, id, AcceptInput{
		Title: req.Title, Days: req.Days, Unit: req.Unit, DailyTarget: req.DailyTarget,
		Kind: req.Kind, StartedOn: req.StartedOn, Prompts: req.Prompts,
	})
	h.respond(w, r, v, err, http.StatusCreated)
}

func (h *Handler) dismissSuggestion(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := suggestionCaller(w, r)
	if !ok {
		return
	}
	if err := h.ideas.Dismiss(r.Context(), userID, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h *Handler) respondTo(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httpx.Error(w, r, ErrNoSuchChallenge)
		return
	}
	var req respondRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if req.Accept == nil {
		httpx.Error(w, r, errSayYesOrNo)
		return
	}
	v, err := h.svc.Respond(r.Context(), userID, id, *req.Accept)
	h.respond(w, r, v, err, http.StatusOK)
}

func suggestionCaller(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	userID, ok := caller(w, r)
	if !ok {
		return uuid.UUID{}, uuid.UUID{}, false
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httpx.Error(w, r, ErrNoSuggestion)
		return uuid.UUID{}, uuid.UUID{}, false
	}
	return userID, id, true
}
