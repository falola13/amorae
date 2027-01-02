package assist

import (
	"net/http"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

type Handler struct {
	svc    *Service
	shared *Shared
}

func NewHandler(svc *Service, shared *Shared) *Handler { return &Handler{svc: svc, shared: shared} }

func (h *Handler) RegisterRoutes(r *httpx.Router) {
	r.HandleAuthed("GET /assist", http.HandlerFunc(h.status))
	r.HandleAuthed("PUT /assist/consent", http.HandlerFunc(h.agree))
	r.HandleAuthed("DELETE /assist/consent", http.HandlerFunc(h.withdraw))
	r.HandleAuthed("GET /assist/shared", http.HandlerFunc(h.sharedStatus))
	r.HandleAuthed("PUT /assist/shared", http.HandlerFunc(h.sharedAgree))
	r.HandleAuthed("DELETE /assist/shared", http.HandlerFunc(h.sharedWithdraw))
	r.HandleAuthed("POST /assist", http.HandlerFunc(h.suggest))
	r.HandleAuthed("POST /assist/words", http.HandlerFunc(h.words))
	r.HandleAuthed("GET /assist/designs", http.HandlerFunc(h.designsLeft))
	r.HandleAuthed("POST /assist/designs", http.HandlerFunc(h.design))
	r.HandleAuthed("GET /assist/pictures", http.HandlerFunc(h.pictureOptions))
	r.HandleAuthed("POST /assist/pictures", http.HandlerFunc(h.picture))
}

// answer reads the body into req, if there is one to read, and sends back
// what do makes of it. Nothing suggested is ever stored on the way.
func answer[Req any](w http.ResponseWriter, r *http.Request, do func(userID uuid.UUID, req Req) (any, error)) {
	userID, ok := authctx.UserID(r.Context())
	if !ok {
		httpx.Error(w, r, apperr.Unauthenticated("unauthenticated", "Authentication required."))
		return
	}
	var req Req
	if r.Method == http.MethodPost || r.Method == http.MethodPut {
		if err := httpx.Decode(w, r, &req); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	out, err := do(userID, req)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.Data(w, http.StatusOK, out)
}

// status is whether anything typed would be sent anywhere, and where, which
// the screen has to say before somebody types.
func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, _ struct{}) (any, error) { return h.svc.Status(r.Context(), id) })
}

type agreement struct {
	Notice string `json:"notice"`
}

func (h *Handler) agree(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, req agreement) (any, error) {
		if err := h.svc.Agree(r.Context(), id, req.Notice); err != nil {
			return nil, err
		}
		return h.svc.Status(r.Context(), id)
	})
}

func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, _ struct{}) (any, error) {
		if err := h.svc.Withdraw(r.Context(), id); err != nil {
			return nil, err
		}
		return h.svc.Status(r.Context(), id)
	})
}

func (h *Handler) sharedStatus(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, _ struct{}) (any, error) { return h.shared.Status(r.Context(), id) })
}

func (h *Handler) sharedAgree(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, req agreement) (any, error) {
		if err := h.shared.Agree(r.Context(), id, req.Notice); err != nil {
			return nil, err
		}
		return h.shared.Status(r.Context(), id)
	})
}

func (h *Handler) sharedWithdraw(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, _ struct{}) (any, error) {
		if err := h.shared.Withdraw(r.Context(), id); err != nil {
			return nil, err
		}
		return h.shared.Status(r.Context(), id)
	})
}

type line struct {
	Text string `json:"text"`
}

func (h *Handler) suggest(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, req line) (any, error) { return h.svc.Suggest(r.Context(), id, req.Text) })
}

func (h *Handler) words(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, req Ask) (any, error) {
		text, err := h.svc.Write(r.Context(), id, req)
		return line{text}, err
	})
}

func (h *Handler) design(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, req DesignAsk) (any, error) { return h.svc.Design(r.Context(), id, req) })
}

func (h *Handler) designsLeft(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, _ struct{}) (any, error) { return h.svc.DesignsLeft(r.Context(), id) })
}

func (h *Handler) picture(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, req Scene) (any, error) { return h.svc.Draw(r.Context(), id, req) })
}

func (h *Handler) pictureOptions(w http.ResponseWriter, r *http.Request) {
	answer(w, r, func(id uuid.UUID, _ struct{}) (any, error) { return h.svc.PictureOptions(r.Context(), id) })
}
