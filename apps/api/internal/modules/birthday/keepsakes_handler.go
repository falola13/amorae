package birthday

import (
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/photos"
)

type photoDTO struct {
	ID      string `json:"id"`
	URL     string `json:"url"`
	Caption string `json:"caption"`
	Closing bool   `json:"closing"`
}

type closingRequest struct {
	Closing bool `json:"closing"`
}

func (h *Handler) toPhotoDTO(p Photo) photoDTO {
	return photoDTO{ID: p.ID.String(), URL: h.svc.PhotoURL(p), Caption: p.Caption, Closing: p.Closing}
}

type photoTicketDTO struct {
	ID     string        `json:"id"`
	Ticket photos.Ticket `json:"ticket"`
}

type wishDTO struct {
	Birthday string `json:"birthday"`
	Text     string `json:"text"`
	MadeAt   string `json:"made_at"`
}

// toPhotoDTOs leaves out any photo there is no address for.
func (h *Handler) toPhotoDTOs(all []Photo) []photoDTO {
	out := make([]photoDTO, 0, len(all))
	for _, p := range all {
		if dto := h.toPhotoDTO(p); dto.URL != "" {
			out = append(out, dto)
		}
	}
	return out
}

func toWishDTO(w *Wish) *wishDTO {
	if w == nil {
		return nil
	}
	return &wishDTO{
		Birthday: w.Birthday.Format(time.DateOnly),
		Text:     w.Text,
		MadeAt:   w.CreatedAt.UTC().Format(time.RFC3339),
	}
}

func (h *Handler) addPhoto(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	p, ticket, err := h.svc.AddPhoto(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusCreated, photoTicketDTO{ID: p.ID.String(), Ticket: ticket})
}

func (h *Handler) attachPhoto(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndPhoto(w, r)
	if !ok {
		return
	}
	p, err := h.svc.AttachPhoto(r.Context(), userID, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, h.toPhotoDTO(p))
}

func (h *Handler) captionPhoto(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndPhoto(w, r)
	if !ok {
		return
	}
	var req writeRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.svc.CaptionPhoto(r.Context(), userID, id, req.Text)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, h.toPhotoDTO(p))
}

func (h *Handler) closePhoto(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndPhoto(w, r)
	if !ok {
		return
	}
	var req closingRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.svc.ClosePhoto(r.Context(), userID, id, req.Closing)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, h.toPhotoDTO(p))
}

func (h *Handler) removePhoto(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndPhoto(w, r)
	if !ok {
		return
	}
	if err := h.svc.RemovePhoto(r.Context(), userID, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) makeWish(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	var req writeRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	wish, err := h.svc.MakeWish(r.Context(), userID, req.Text)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toWishDTO(&wish))
}

func callerAndPhoto(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	userID, ok := caller(w, r)
	if !ok {
		return uuid.UUID{}, uuid.UUID{}, false
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httpx.Error(w, r, ErrPhotoNotFound)
		return uuid.UUID{}, uuid.UUID{}, false
	}
	return userID, id, true
}
