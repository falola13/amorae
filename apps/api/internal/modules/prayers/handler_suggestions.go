package prayers

import (
	"net/http"

	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

// The shape in the web's prayers types.
type suggestRequest struct {
	Request string `json:"request"`
}

type suggestionsDTO struct {
	Points []PointIdea `json:"points"`
}

func (h *Handler) suggest(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	// The field is optional, so an empty body is "just suggest".
	var req suggestRequest
	if err := httpx.DecodeOptional(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	points, err := h.suggestions.Suggest(r.Context(), userID, req.Request)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if points == nil {
		points = []PointIdea{}
	}
	httpx.Data(w, http.StatusOK, suggestionsDTO{Points: points})
}
