package birthday

import (
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

type itemDTO struct {
	ID        string  `json:"id"`
	Kind      string  `json:"kind"`
	Birthday  string  `json:"birthday"`
	OpensAt   string  `json:"opens_at"`
	Text      string  `json:"text"`
	OpenedAt  *string `json:"opened_at"`
	UpdatedAt string  `json:"updated_at"`
}

type sealedDTO struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	OpensAt string `json:"opens_at"`
}

type planDTO struct {
	Birthday  string     `json:"birthday"`
	FirstName string     `json:"first_name"`
	Turning   *int       `json:"turning"`
	Writable  bool       `json:"writable"`
	NoteDates []string   `json:"note_dates"`
	Notes     []itemDTO  `json:"notes"`
	Moments   []itemDTO  `json:"moments"`
	Reasons   []itemDTO  `json:"reasons"`
	Photos    []photoDTO `json:"photos"`
}

type receivedDTO struct {
	Birthday  string      `json:"birthday"`
	DaysUntil int         `json:"days_until"`
	Opened    []itemDTO   `json:"opened"`
	Upcoming  []sealedDTO `json:"upcoming"`
	// Empty and null until the day.
	Photos   []photoDTO `json:"photos"`
	Wish     *wishDTO   `json:"wish"`
	LastWish *wishDTO   `json:"last_wish"`
}

type surprisesDTO struct {
	ForPartner *planDTO     `json:"for_partner"`
	ForMe      *receivedDTO `json:"for_me"`
}

func toItemDTO(s Surprise) itemDTO {
	out := itemDTO{
		ID:        s.ID.String(),
		Kind:      s.Kind,
		Birthday:  s.Birthday.Format(time.DateOnly),
		OpensAt:   s.OpensAt.UTC().Format(time.RFC3339),
		Text:      s.Text,
		UpdatedAt: s.UpdatedAt.UTC().Format(time.RFC3339),
	}
	if s.OpenedAt != nil {
		at := s.OpenedAt.UTC().Format(time.RFC3339)
		out.OpenedAt = &at
	}
	return out
}

func toItemDTOs(all []Surprise) []itemDTO {
	out := make([]itemDTO, 0, len(all))
	for _, s := range all {
		out = append(out, toItemDTO(s))
	}
	return out
}

func (h *Handler) toSurprisesDTO(s Surprises) surprisesDTO {
	var out surprisesDTO
	if p := s.ForPartner; p != nil {
		out.ForPartner = &planDTO{
			Birthday:  p.Occasion.On.Format(time.DateOnly),
			FirstName: p.Person.FirstName(),
			Turning:   p.Occasion.Turning,
			Writable:  p.Writable,
			NoteDates: p.NoteDates,
			Notes:     toItemDTOs(p.Notes),
			Moments:   toItemDTOs(p.Moments),
			Reasons:   toItemDTOs(p.Reasons),
			Photos:    h.toPhotoDTOs(p.Photos),
		}
	}
	if r := s.ForMe; r != nil {
		me := &receivedDTO{
			Birthday:  r.Occasion.On.Format(time.DateOnly),
			DaysUntil: r.Occasion.DaysUntil,
			Opened:    toItemDTOs(r.Opened),
			Upcoming:  make([]sealedDTO, 0, len(r.Upcoming)),
			Photos:    h.toPhotoDTOs(r.Photos),
			Wish:      toWishDTO(r.Wish),
			LastWish:  toWishDTO(r.LastWish),
		}
		for _, u := range r.Upcoming {
			me.Upcoming = append(me.Upcoming, sealedDTO{ID: u.ID.String(), Kind: u.Kind, OpensAt: u.OpensAt})
		}
		out.ForMe = me
	}
	return out
}

type surpriseRequest struct {
	Kind string  `json:"kind"`
	On   *string `json:"on"`
	At   *string `json:"at"`
	Text string  `json:"text"`
}

// changeRequest has no kind: what something is never changes.
type changeRequest struct {
	On   *string `json:"on"`
	At   *string `json:"at"`
	Text string  `json:"text"`
}

func (h *Handler) surprises(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	s, err := h.svc.Surprises(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, h.toSurprisesDTO(s))
}

func (h *Handler) addSurprise(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	var req surpriseRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	s, err := h.svc.AddSurprise(r.Context(), userID, Draft{Kind: req.Kind, On: req.On, At: req.At, Text: req.Text})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusCreated, toItemDTO(s))
}

func (h *Handler) changeSurprise(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndSurprise(w, r)
	if !ok {
		return
	}
	var req changeRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	s, err := h.svc.ChangeSurprise(r.Context(), userID, id, Draft{On: req.On, At: req.At, Text: req.Text})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toItemDTO(s))
}

func (h *Handler) removeSurprise(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndSurprise(w, r)
	if !ok {
		return
	}
	if err := h.svc.RemoveSurprise(r.Context(), userID, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) openSurprise(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := callerAndSurprise(w, r)
	if !ok {
		return
	}
	s, err := h.svc.OpenSurprise(r.Context(), userID, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toItemDTO(s))
}

func callerAndSurprise(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	userID, ok := caller(w, r)
	if !ok {
		return uuid.UUID{}, uuid.UUID{}, false
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httpx.Error(w, r, ErrSurpriseNotFound)
		return uuid.UUID{}, uuid.UUID{}, false
	}
	return userID, id, true
}
