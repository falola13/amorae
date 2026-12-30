package yearbook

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

// service is the handler's view of the service: only what HTTP calls.
type service interface {
	Years(ctx context.Context, userID uuid.UUID) ([]Summary, error)
	Get(ctx context.Context, userID uuid.UUID, year int) (Book, error)
	PhotoURL(p Photo) string
}

type Handler struct {
	svc service
}

func NewHandler(svc service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) RegisterRoutes(r *httpx.Router) {
	r.HandleAuthed("GET /yearbook", http.HandlerFunc(h.years))
	r.HandleAuthed("GET /yearbook/{year}", http.HandlerFunc(h.get))
}

type summaryDTO struct {
	Year int  `json:"year"`
	Over bool `json:"over"`
}

func (h *Handler) years(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	years, err := h.svc.Years(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	out := make([]summaryDTO, 0, len(years))
	for _, y := range years {
		out = append(out, summaryDTO(y))
	}
	httpx.Data(w, http.StatusOK, out)
}

// The shapes in apps/web/src/lib/api/types.ts.
type countsDTO struct {
	Prayed      int `json:"prayed"`
	PrayerWeeks int `json:"prayer_weeks"`
	Answered    int `json:"answered"`
	Requests    int `json:"requests"`
	Questions   int `json:"questions"`
	SpotOn      int `json:"spot_on"`
	Memories    int `json:"memories"`
	Plans       int `json:"plans"`
	Challenges  int `json:"challenges"`
	Notes       int `json:"notes"`
	Journal     int `json:"journal"`
	Goals       int `json:"goals"`
	Days        int `json:"days"`
}

type monthDTO struct {
	Month string `json:"month"`
	Days  int    `json:"days"`
}

type firstDTO struct {
	Type  string `json:"type"`
	Title string `json:"title"`
	Date  string `json:"date"`
}

type answerDTO struct {
	AuthorID string `json:"author_id"`
	Text     string `json:"text"`
}

type questionDTO struct {
	AskedOn  string      `json:"asked_on"`
	Question string      `json:"question"`
	Answers  []answerDTO `json:"answers"`
}

type answeredDTO struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Note  string `json:"note,omitempty"`
	On    string `json:"on"`
}

type noteDTO struct {
	ID     string `json:"id"`
	FromID string `json:"from_id"`
	Date   string `json:"date"`
	Text   string `json:"text"`
}

type entryDTO struct {
	ID       string `json:"id"`
	AuthorID string `json:"author_id"`
	Date     string `json:"date"`
	Tag      string `json:"tag"`
	Text     string `json:"text"`
}

type photoDTO struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Date  string `json:"date"`
	URL   string `json:"url"`
}

type bookDTO struct {
	Year      int           `json:"year"`
	Years     []int         `json:"years"`
	From      string        `json:"from"`
	To        string        `json:"to"`
	Over      bool          `json:"over"`
	Counts    countsDTO     `json:"counts"`
	Busiest   *monthDTO     `json:"busiest"`
	Months    []monthDTO    `json:"months"`
	First     *firstDTO     `json:"first"`
	Questions []questionDTO `json:"questions"`
	Answered  []answeredDTO `json:"answered"`
	Notes     []noteDTO     `json:"notes"`
	Journal   []entryDTO    `json:"journal"`
	Photos    []photoDTO    `json:"photos"`
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	// Anything that is not a plausible year is simply a year with no book.
	year, err := strconv.Atoi(r.PathValue("year"))
	if err != nil || year < 2000 || year > 9999 {
		httpx.Error(w, r, ErrNotOpen)
		return
	}
	book, err := h.svc.Get(r.Context(), userID, year)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, h.toDTO(book))
}

func (h *Handler) toDTO(b Book) bookDTO {
	date := func(t time.Time) string { return t.Format(time.DateOnly) }
	out := bookDTO{
		Year: b.Year, Years: b.Years, From: date(b.From), To: date(b.To), Over: b.Over,
		Counts:    countsDTO(b.Counts),
		Months:    make([]monthDTO, 0, len(b.Months)),
		Questions: make([]questionDTO, 0, len(b.Questions)),
		Answered:  make([]answeredDTO, 0, len(b.Answered)),
		Notes:     make([]noteDTO, 0, len(b.Notes)),
		Journal:   make([]entryDTO, 0, len(b.Journal)),
		Photos:    make([]photoDTO, 0, len(b.Photos)),
	}
	if b.Busiest != nil {
		out.Busiest = &monthDTO{Month: b.Busiest.Month, Days: b.Busiest.Days}
	}
	for _, m := range b.Months {
		out.Months = append(out.Months, monthDTO(m))
	}
	if b.First != nil {
		out.First = &firstDTO{Type: b.First.Type, Title: b.First.Title, Date: date(b.First.Date)}
	}
	for _, q := range b.Questions {
		answers := make([]answerDTO, 0, len(q.Answers))
		for _, a := range q.Answers {
			answers = append(answers, answerDTO{AuthorID: a.AuthorID.String(), Text: a.Text})
		}
		out.Questions = append(out.Questions, questionDTO{AskedOn: date(q.AskedOn), Question: q.Question, Answers: answers})
	}
	for _, a := range b.Answered {
		out.Answered = append(out.Answered, answeredDTO{ID: a.ID.String(), Title: a.Title, Note: a.Note, On: date(a.On)})
	}
	for _, n := range b.Notes {
		out.Notes = append(out.Notes, noteDTO{ID: n.ID.String(), FromID: n.FromID.String(), Date: date(n.Date), Text: n.Text})
	}
	for _, e := range b.Journal {
		out.Journal = append(out.Journal, entryDTO{ID: e.ID.String(), AuthorID: e.AuthorID.String(), Date: date(e.Date), Tag: e.Tag, Text: e.Text})
	}
	// A photograph with nowhere to be shown from is left out, not sent blank.
	for _, p := range b.Photos {
		if url := h.svc.PhotoURL(p); url != "" {
			out.Photos = append(out.Photos, photoDTO{ID: p.ID.String(), Title: p.Title, Date: date(p.Date), URL: url})
		}
	}
	return out
}

func caller(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	userID, ok := authctx.UserID(r.Context())
	if !ok {
		httpx.Error(w, r, apperr.Unauthenticated("unauthenticated", "Authentication required."))
		return uuid.UUID{}, false
	}
	return userID, true
}
