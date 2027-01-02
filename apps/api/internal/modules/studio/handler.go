package studio

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

type Handler struct {
	svc    *Service
	reader *Reader
	now    func() time.Time
}

func NewHandler(svc *Service, reader *Reader, now func() time.Time) *Handler {
	return &Handler{svc: svc, reader: reader, now: now}
}

// RegisterRoutes takes two routers. Everything goes on r; once is the one
// without the idempotency ledger, for replies that carry a signature and so
// must not be kept. Put Member on both, ahead of anything that can replay.
func (h *Handler) RegisterRoutes(r, once *httpx.Router) {
	r.HandleAuthed("GET /studio/occasions", http.HandlerFunc(h.occasions))
	r.HandleAuthed("GET /studio/templates", http.HandlerFunc(h.templates))

	r.HandleAuthed("GET /studio/experiences", http.HandlerFunc(h.list))
	r.HandleAuthed("POST /studio/experiences", http.HandlerFunc(h.create))
	r.HandleAuthed("GET /studio/experiences/{id}", http.HandlerFunc(h.get))
	r.HandleAuthed("DELETE /studio/experiences/{id}", http.HandlerFunc(h.delete))
	r.HandleAuthed("PUT /studio/experiences/{id}/draft", http.HandlerFunc(h.save))
	r.HandleAuthed("POST /studio/experiences/{id}/checkpoints", http.HandlerFunc(h.checkpoint))
	r.HandleAuthed("GET /studio/experiences/{id}/versions", http.HandlerFunc(h.versions))
	r.HandleAuthed("POST /studio/experiences/{id}/restore", http.HandlerFunc(h.restore))
	r.HandleAuthed("POST /studio/experiences/{id}/validate", http.HandlerFunc(h.validate))
	r.HandleAuthed("POST /studio/experiences/{id}/publish", http.HandlerFunc(h.publish))
	r.HandleAuthed("POST /studio/experiences/{id}/cancel", http.HandlerFunc(h.cancel))
	r.HandleAuthed("POST /studio/experiences/{id}/duplicate", http.HandlerFunc(h.duplicate))
	r.HandleAuthed("PUT /studio/experiences/{id}/event-link", http.HandlerFunc(h.link))
	r.HandleAuthed("DELETE /studio/experiences/{id}/event-link", http.HandlerFunc(h.unlink))

	once.HandleAuthed("POST /studio/experiences/{id}/assets", http.HandlerFunc(h.reserve))
	r.HandleAuthed("GET /studio/experiences/{id}/assets", http.HandlerFunc(h.assets))
	r.HandleAuthed("PUT /studio/experiences/{id}/assets/{asset_id}/confirm", http.HandlerFunc(h.confirm))
	r.HandleAuthed("DELETE /studio/experiences/{id}/assets/{asset_id}", http.HandlerFunc(h.deleteAsset))
	r.HandleAuthed("GET /studio/media/{id}/{asset_id}", http.HandlerFunc(h.media))

	r.HandleAuthed("GET /studio/events/{id}/entries", http.HandlerFunc(h.entries))

	r.HandleAuthed("GET /studio/designs", http.HandlerFunc(h.designs))
	r.HandleAuthed("POST /studio/designs", http.HandlerFunc(h.addDesign))
	r.HandleAuthed("GET /studio/designs/{id}", http.HandlerFunc(h.design))
	r.HandleAuthed("PUT /studio/designs/{id}", http.HandlerFunc(h.saveDesign))
	r.HandleAuthed("DELETE /studio/designs/{id}", http.HandlerFunc(h.deleteDesign))

	r.HandleAuthed("GET /studio/received", http.HandlerFunc(h.received))
	r.HandleAuthed("GET /studio/received/{id}", http.HandlerFunc(h.receivedOne))
	r.HandleAuthed("POST /studio/received/{id}/releases/{release_id}/open", http.HandlerFunc(h.open))
	r.HandleAuthed("PUT /studio/received/{id}/releases/{release_id}/reaction", http.HandlerFunc(h.react))
}

const idempotencyHeader = "Idempotency-Key"

// Member asks who the caller is with before anything can answer for them. An
// idempotent replay is a stored reply, so it has to be earned again each time:
// after leaving a couple the key no longer opens it, and in a new couple the
// same key is a different one.
func (h *Handler) Member(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Header.Get(idempotencyHeader)
		if r.Method == http.MethodGet || len(key) < 8 {
			next.ServeHTTP(w, r) // the service checks for itself
			return
		}
		userID, ok := caller(w, r)
		if !ok {
			return
		}
		sp, err := h.svc.couples.Space(r.Context(), userID)
		if err != nil {
			httpx.Error(w, r, err)
			return
		}
		r = r.Clone(r.Context())
		r.Header.Set(idempotencyHeader, sp.CoupleID.String()+":"+sp.PartnerID.String()+":"+key)
		next.ServeHTTP(w, r)
	})
}

func caller(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	userID, ok := authctx.UserID(r.Context())
	if !ok {
		httpx.Error(w, r, apperr.Unauthenticated("unauthenticated", "Authentication required."))
	}
	return userID, ok
}

// ids reads the caller and the named path values. A malformed ID gets the
// same answer as one that isn't there.
func ids(w http.ResponseWriter, r *http.Request, names ...string) (uuid.UUID, []uuid.UUID, bool) {
	userID, ok := caller(w, r)
	if !ok {
		return uuid.Nil, nil, false
	}
	out := make([]uuid.UUID, len(names))
	for i, name := range names {
		id, err := uuid.Parse(r.PathValue(name))
		if err != nil {
			httpx.Error(w, r, ErrNotFound)
			return uuid.Nil, nil, false
		}
		out[i] = id
	}
	return userID, out, true
}

// answer sends a value or the error that came instead of it.
func answer(w http.ResponseWriter, r *http.Request, status int, v any, err error) {
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if v == nil {
		httpx.NoContent(w)
		return
	}
	httpx.Data(w, status, v)
}

func (h *Handler) draft(w http.ResponseWriter, r *http.Request, status int, d Draft, err error) {
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, status, toDraftDTO(d, h.now()))
}

const (
	defaultPage = 20
	maxPage     = 50
)

func paging(r *http.Request) (*Cursor, int, error) {
	limit := defaultPage
	if raw := r.URL.Query().Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 {
			return nil, 0, invalidDocument("limit", "Ask for between 1 and 50.")
		}
		limit = min(n, maxPage)
	}
	c, err := parseCursor(r.URL.Query().Get("cursor"))
	return c, limit, err
}

func expectedRevision(r *http.Request) (int64, error) {
	n, err := strconv.ParseInt(r.URL.Query().Get("expected_revision"), 10, 64)
	if err != nil {
		return 0, invalidDocument("expected_revision", "Reload Studio and try again.")
	}
	return n, nil
}

func (h *Handler) occasions(w http.ResponseWriter, r *http.Request) {
	c := h.svc.Registry().Catalogue()
	httpx.Data(w, http.StatusOK, struct {
		Catalogue
		// Whether Studio is open for making things, and whether photos work.
		Editing bool `json:"editing"`
		Photos  bool `json:"photos"`
	}{c, h.svc.Editing(), h.svc.Photos()})
}

func (h *Handler) templates(w http.ResponseWriter, r *http.Request) {
	type templateDTO struct {
		ID          string `json:"id"`
		Version     int    `json:"version"`
		Title       string `json:"title"`
		Description string `json:"description"`
		Defaults    Theme  `json:"defaults"`
	}
	reg := h.svc.Registry()
	out := struct {
		RegistryVersion int           `json:"registry_version"`
		Templates       []templateDTO `json:"templates"`
	}{RegistryVersion: reg.RegistryVersion}
	for _, t := range reg.Templates {
		out.Templates = append(out.Templates, templateDTO{t.ID, t.Version, t.Title, t.Description, t.Theme})
	}
	httpx.Data(w, http.StatusOK, out)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	after, limit, err := paging(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	rows, err := h.svc.List(r.Context(), userID, after, limit+1)
	now := h.now()
	answer(w, r, http.StatusOK, page(rows, limit,
		func(s Summary) summaryDTO { return toSummaryDTO(s, now) },
		func(s Summary) Cursor { return Cursor{s.UpdatedAt, s.ID} }), err)
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	var body NewExperience
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	d, err := h.svc.Create(r.Context(), userID, body)
	h.draft(w, r, http.StatusCreated, d, err)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	d, err := h.svc.Get(r.Context(), userID, id[0])
	h.draft(w, r, http.StatusOK, d, err)
}

func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	answer(w, r, 0, nil, h.svc.Delete(r.Context(), userID, id[0]))
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Expected int64           `json:"expected_revision"`
		Document json.RawMessage `json:"document"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	d, err := h.svc.Save(r.Context(), userID, id, body.Expected, body.Document)
	h.draft(w, r, http.StatusOK, d, err)
}

// body is the caller, the experience and the request, for every write that
// needs all three.
func (h *Handler) body(w http.ResponseWriter, r *http.Request, dst any) (uuid.UUID, uuid.UUID, bool) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return uuid.Nil, uuid.Nil, false
	}
	if err := httpx.Decode(w, r, dst); err != nil {
		httpx.Error(w, r, err)
		return uuid.Nil, uuid.Nil, false
	}
	return userID, id[0], true
}

type expectedBody struct {
	Expected int64 `json:"expected_revision"`
}

func (h *Handler) checkpoint(w http.ResponseWriter, r *http.Request) {
	var body expectedBody
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	version, err := h.svc.Checkpoint(r.Context(), userID, id, body.Expected)
	answer(w, r, http.StatusCreated, map[string]uuid.UUID{"version_id": version}, err)
}

func (h *Handler) versions(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	found, err := h.svc.Versions(r.Context(), userID, id[0])
	out := []versionDTO{}
	for _, v := range found {
		out = append(out, versionDTO{v.ID, v.Revision, v.Kind, v.Title, v.CreatedAt.UTC()})
	}
	answer(w, r, http.StatusOK, out, err)
}

func (h *Handler) restore(w http.ResponseWriter, r *http.Request) {
	var body struct {
		VersionID uuid.UUID `json:"version_id"`
		Expected  int64     `json:"expected_revision"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	d, err := h.svc.Restore(r.Context(), userID, id, body.VersionID, body.Expected)
	h.draft(w, r, http.StatusOK, d, err)
}

func (h *Handler) validate(w http.ResponseWriter, r *http.Request) {
	var body expectedBody
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	rev, err := h.svc.Validate(r.Context(), userID, id, body.Expected)
	answer(w, r, http.StatusOK, toReviewDTO(rev), err)
}

var errNotConfirmed = apperr.Invalid("studio_not_confirmed", "Confirm this before it goes ahead.")

func (h *Handler) publish(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Expected   int64       `json:"expected_revision"`
		ReleaseNow []uuid.UUID `json:"release_now_ids"`
		Confirm    bool        `json:"confirm"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	if !body.Confirm {
		httpx.Error(w, r, errNotConfirmed)
		return
	}
	p, err := h.svc.Publish(r.Context(), userID, id, body.Expected, body.ReleaseNow)
	answer(w, r, http.StatusOK, struct {
		Revision    int64     `json:"published_revision"`
		DiscoveryAt time.Time `json:"discovery_at"`
		FinalAt     time.Time `json:"final_at"`
		Releases    int       `json:"release_count"`
	}{p.Revision, p.DiscoveryAt, p.FinalAt, p.Releases}, err)
}

func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Expected int64 `json:"expected_revision"`
		Confirm  bool  `json:"confirm"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	if !body.Confirm {
		httpx.Error(w, r, errNotConfirmed)
		return
	}
	d, err := h.svc.Cancel(r.Context(), userID, id, body.Expected)
	h.draft(w, r, http.StatusOK, d, err)
}

func (h *Handler) duplicate(w http.ResponseWriter, r *http.Request) {
	var body CopyRequest
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	d, err := h.svc.Duplicate(r.Context(), userID, id, body)
	h.draft(w, r, http.StatusCreated, d, err)
}

func (h *Handler) link(w http.ResponseWriter, r *http.Request) {
	var body struct {
		LinkRequest
		Expected int64           `json:"expected_revision"`
		Document json.RawMessage `json:"document"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	d, err := h.svc.LinkEvent(r.Context(), userID, id, body.Expected, body.LinkRequest, body.Document)
	h.draft(w, r, http.StatusOK, d, err)
}

func (h *Handler) unlink(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	expected, err := expectedRevision(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	d, err := h.svc.UnlinkEvent(r.Context(), userID, id[0], expected)
	h.draft(w, r, http.StatusOK, d, err)
}

func (h *Handler) reserve(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Kind  string `json:"kind"`
		MIME  string `json:"mime_type"`
		Bytes int64  `json:"byte_count"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	if body.Kind != "image" {
		httpx.Error(w, r, ErrAssetRejected)
		return
	}
	a, ticket, err := h.svc.Reserve(r.Context(), userID, id, body.MIME, body.Bytes)
	answer(w, r, http.StatusCreated, struct {
		ID     uuid.UUID    `json:"id"`
		Ticket UploadTicket `json:"ticket"`
	}{a.ID, ticket}, err)
}

func (h *Handler) assets(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	found, err := h.svc.Assets(r.Context(), userID, id[0])
	out := []assetDTO{}
	for _, a := range found {
		out = append(out, toAssetDTO(id[0], a))
	}
	answer(w, r, http.StatusOK, out, err)
}

func (h *Handler) confirm(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id", "asset_id")
	if !ok {
		return
	}
	a, err := h.svc.Confirm(r.Context(), userID, id[0], id[1])
	answer(w, r, http.StatusOK, toAssetDTO(id[0], a), err)
}

func (h *Handler) deleteAsset(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id", "asset_id")
	if !ok {
		return
	}
	answer(w, r, 0, nil, h.svc.DeleteAsset(r.Context(), userID, id[0], id[1]))
}

func (h *Handler) media(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id", "asset_id")
	if !ok {
		return
	}
	width := 0
	if raw := r.URL.Query().Get("w"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n <= 0 {
			httpx.Error(w, r, ErrNotFound)
			return
		}
		width = n
	}
	m, err := h.svc.OpenMedia(r.Context(), userID, id[0], id[1], width)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	defer func() { _ = m.Body.Close() }()
	head := w.Header()
	head.Set("Content-Type", m.MIME)
	head.Set("Cache-Control", "private, no-store")
	head.Set("X-Content-Type-Options", "nosniff")
	head.Set("Content-Disposition", "inline")
	if m.Bytes >= 0 {
		head.Set("Content-Length", strconv.FormatInt(m.Bytes, 10))
	}
	w.WriteHeader(http.StatusOK)
	// Nothing to be done about a copy that stops half way: the headers have gone.
	_, _ = io.Copy(w, io.LimitReader(m.Body, int64(h.svc.Registry().Limits.ImageBytes)))
}

// entries is one person's own view of an event: their drafts for it, and what
// has already opened to them. For the other person, with nothing open, it is
// exactly what it would be if nothing had been made.
func (h *Handler) entries(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	mine, err := h.svc.LinkedTo(r.Context(), userID, id[0])
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	received, err := h.reader.ForEvent(r.Context(), userID, id[0])
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	type ownDTO struct {
		ID    uuid.UUID `json:"id"`
		Title string    `json:"title"`
		State string    `json:"state"`
	}
	out := struct {
		Mine     []ownDTO             `json:"mine"`
		Received []receivedSummaryDTO `json:"received"`
	}{[]ownDTO{}, []receivedSummaryDTO{}}
	now := h.now()
	for _, s := range mine {
		out.Mine = append(out.Mine, ownDTO{s.ID, s.Title, wireState(s.State, s.FinalAt, now)})
	}
	for _, s := range received {
		out.Received = append(out.Received, toReceivedSummaryDTO(s))
	}
	httpx.Data(w, http.StatusOK, out)
}

func (h *Handler) designs(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	after, limit, err := paging(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	rows, err := h.svc.Designs(r.Context(), userID, after, limit+1)
	answer(w, r, http.StatusOK, page(rows, limit,
		func(d SavedDesign) designSummaryDTO {
			return designSummaryDTO{d.ID, d.Name, d.Revision, d.Design.Kind, d.UpdatedAt.UTC()}
		},
		func(d SavedDesign) Cursor { return Cursor{d.UpdatedAt, d.ID} }), err)
}

func (h *Handler) savedDesign(w http.ResponseWriter, r *http.Request, status int, d SavedDesign, err error) {
	answer(w, r, status, designDTO{d.ID, d.Name, d.Revision, d.Design}, err)
}

func (h *Handler) design(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	d, err := h.svc.Design(r.Context(), userID, id[0])
	h.savedDesign(w, r, http.StatusOK, d, err)
}

func (h *Handler) addDesign(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	var body struct {
		Name   string          `json:"name"`
		Design json.RawMessage `json:"design"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	d, err := h.svc.SaveDesign(r.Context(), userID, uuid.Nil, 0, body.Name, body.Design)
	h.savedDesign(w, r, http.StatusCreated, d, err)
}

func (h *Handler) saveDesign(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Expected int64           `json:"expected_revision"`
		Name     string          `json:"name"`
		Design   json.RawMessage `json:"design"`
	}
	userID, id, ok := h.body(w, r, &body)
	if !ok {
		return
	}
	if id == uuid.Nil {
		httpx.Error(w, r, ErrNotFound)
		return
	}
	d, err := h.svc.SaveDesign(r.Context(), userID, id, body.Expected, body.Name, body.Design)
	h.savedDesign(w, r, http.StatusOK, d, err)
}

func (h *Handler) deleteDesign(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	expected, err := expectedRevision(r)
	if err == nil {
		err = h.svc.DeleteDesign(r.Context(), userID, id[0], expected)
	}
	answer(w, r, 0, nil, err)
}

func (h *Handler) received(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	after, limit, err := paging(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	rows, err := h.reader.List(r.Context(), userID, after, limit+1)
	answer(w, r, http.StatusOK, page(rows, limit, toReceivedSummaryDTO,
		func(s ReceivedSummary) Cursor { return Cursor{s.Ordered, s.ID} }), err)
}

func (h *Handler) receivedOne(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	found, now, err := h.reader.Get(r.Context(), userID, id[0])
	answer(w, r, http.StatusOK, toReaderDTO(found, now), err)
}

func (h *Handler) open(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id", "release_id")
	if !ok {
		return
	}
	answer(w, r, 0, nil, h.reader.Open(r.Context(), userID, id[0], id[1]))
}

func (h *Handler) react(w http.ResponseWriter, r *http.Request) {
	userID, id, ok := ids(w, r, "id", "release_id")
	if !ok {
		return
	}
	var body struct {
		Reaction *string `json:"reaction"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	reaction := ""
	if body.Reaction != nil {
		reaction = *body.Reaction
	}
	answer(w, r, 0, nil, h.reader.React(r.Context(), userID, id[0], id[1], reaction))
}
