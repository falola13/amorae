package birthday

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/photos"
)

type service interface {
	Get(ctx context.Context, userID uuid.UUID) (View, error)
	Write(ctx context.Context, userID uuid.UUID, text string) (Letter, error)
	Surprises(ctx context.Context, userID uuid.UUID) (Surprises, error)
	Kept(ctx context.Context, userID uuid.UUID) (KeptBirthdays, error)
	AddSurprise(ctx context.Context, userID uuid.UUID, d Draft) (Surprise, error)
	ChangeSurprise(ctx context.Context, userID, id uuid.UUID, d Draft) (Surprise, error)
	RemoveSurprise(ctx context.Context, userID, id uuid.UUID) error
	OpenSurprise(ctx context.Context, userID, id uuid.UUID) (Surprise, error)
	AddPhoto(ctx context.Context, userID uuid.UUID) (Photo, photos.Ticket, error)
	AttachPhoto(ctx context.Context, userID, id uuid.UUID) (Photo, error)
	CaptionPhoto(ctx context.Context, userID, id uuid.UUID, text string) (Photo, error)
	ClosePhoto(ctx context.Context, userID, id uuid.UUID, closing bool) (Photo, error)
	RemovePhoto(ctx context.Context, userID, id uuid.UUID) error
	PhotoURL(p Photo) string
	MakeWish(ctx context.Context, userID uuid.UUID, text string) (Wish, error)
}

type Handler struct {
	svc service
}

func NewHandler(svc service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) RegisterRoutes(r *httpx.Router) {
	r.HandleAuthed("GET /birthday", http.HandlerFunc(h.get))
	r.HandleAuthed("PUT /birthday/letter", http.HandlerFunc(h.write))
	r.HandleAuthed("GET /birthday/surprises", http.HandlerFunc(h.surprises))
	r.HandleAuthed("GET /birthday/kept", http.HandlerFunc(h.kept))
	r.HandleAuthed("POST /birthday/surprises", http.HandlerFunc(h.addSurprise))
	r.HandleAuthed("PUT /birthday/surprises/{id}", http.HandlerFunc(h.changeSurprise))
	r.HandleAuthed("DELETE /birthday/surprises/{id}", http.HandlerFunc(h.removeSurprise))
	r.HandleAuthed("POST /birthday/surprises/{id}/open", http.HandlerFunc(h.openSurprise))
	r.HandleAuthed("POST /birthday/photos", http.HandlerFunc(h.addPhoto))
	r.HandleAuthed("PUT /birthday/photos/{id}", http.HandlerFunc(h.attachPhoto))
	r.HandleAuthed("PUT /birthday/photos/{id}/caption", http.HandlerFunc(h.captionPhoto))
	r.HandleAuthed("PUT /birthday/photos/{id}/closing", http.HandlerFunc(h.closePhoto))
	r.HandleAuthed("DELETE /birthday/photos/{id}", http.HandlerFunc(h.removePhoto))
	r.HandleAuthed("PUT /birthday/wish", http.HandlerFunc(h.makeWish))
}

// The shapes in apps/web/src/lib/api/types.ts.
type letterDTO struct {
	ID          string `json:"id"`
	AuthorID    string `json:"author_id"`
	RecipientID string `json:"recipient_id"`
	OpensOn     string `json:"opens_on"`
	Text        string `json:"text"`
	UpdatedAt   string `json:"updated_at"`
}

type dayDTO struct {
	PersonID     string               `json:"person_id"`
	FirstName    string               `json:"first_name"`
	On           string               `json:"on"`
	DaysUntil    int                  `json:"days_until"`
	Turning      *int                 `json:"turning"`
	Writable     bool                 `json:"writable"`
	WritableFrom string               `json:"writable_from"`
	Letter       *letterDTO           `json:"letter"`
	LetterSealed bool                 `json:"letter_sealed"`
	Past         []letterDTO          `json:"past"`
	Year         *anniversary.YearDTO `json:"year"`
}

type viewDTO struct {
	Mine    *dayDTO `json:"mine"`
	Partner *dayDTO `json:"partner"`
}

func toLetterDTO(l Letter) letterDTO {
	return letterDTO{
		ID:          l.ID.String(),
		AuthorID:    l.AuthorID.String(),
		RecipientID: l.RecipientID.String(),
		OpensOn:     l.OpensOn.Format(time.DateOnly),
		Text:        l.Text,
		UpdatedAt:   l.UpdatedAt.UTC().Format(time.RFC3339),
	}
}

func toDayDTO(d *Day) *dayDTO {
	if d == nil {
		return nil
	}
	out := dayDTO{
		PersonID:     d.Person.ID.String(),
		FirstName:    d.Person.FirstName(),
		On:           d.Occasion.On.Format(time.DateOnly),
		DaysUntil:    d.Occasion.DaysUntil,
		Turning:      d.Occasion.Turning,
		Writable:     d.Writable,
		WritableFrom: d.Occasion.WritableFrom().Format(time.DateOnly),
		LetterSealed: d.LetterSealed,
		Past:         make([]letterDTO, 0, len(d.Past)),
	}
	if d.Letter != nil {
		l := toLetterDTO(*d.Letter)
		out.Letter = &l
	}
	for _, l := range d.Past {
		out.Past = append(out.Past, toLetterDTO(l))
	}
	if d.Year != nil {
		y := anniversary.ToYearDTO(*d.Year)
		out.Year = &y
	}
	return &out
}

type writeRequest struct {
	Text string `json:"text"`
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	v, err := h.svc.Get(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, viewDTO{Mine: toDayDTO(v.Mine), Partner: toDayDTO(v.Partner)})
}

func (h *Handler) write(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	var req writeRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Error(w, r, err)
		return
	}
	l, err := h.svc.Write(r.Context(), userID, req.Text)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, toLetterDTO(l))
}

func caller(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	userID, ok := authctx.UserID(r.Context())
	if !ok {
		httpx.Error(w, r, apperr.Unauthenticated("unauthenticated", "Authentication required."))
		return uuid.UUID{}, false
	}
	return userID, true
}
