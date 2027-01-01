package themes

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
)

type Repository interface {
	Timezone(ctx context.Context, coupleID uuid.UUID) (string, error)
	// Themes is every theme up to and including a year, newest first.
	Themes(ctx context.Context, upTo int) ([]Theme, error)
	LatestShared(ctx context.Context, themeID, coupleID, notBy uuid.UUID) (*Latest, error)

	Lines(ctx context.Context, themeID, coupleID uuid.UUID) ([]Line, error)
	AddLine(ctx context.Context, themeID, coupleID uuid.UUID, l Line, at time.Time) (Line, error)
	UpdateLine(ctx context.Context, coupleID, id uuid.UUID, text string, at time.Time) (Line, error)
	DeleteLine(ctx context.Context, coupleID, id uuid.UUID) error

	// Entries leaves out what the other partner kept to themselves.
	Entries(ctx context.Context, themeID, coupleID, reader uuid.UUID) ([]Entry, error)
	Entry(ctx context.Context, coupleID, authorID, id uuid.UUID) (Entry, error)
	AddEntry(ctx context.Context, themeID, coupleID uuid.UUID, e Entry, at time.Time) (Entry, error)
	UpdateEntry(ctx context.Context, coupleID uuid.UUID, e Entry, at time.Time) (Entry, error)
	DeleteEntry(ctx context.Context, coupleID, authorID, id uuid.UUID) error
}

type Couples interface {
	CoupleFor(ctx context.Context, userID uuid.UUID) (uuid.UUID, error)
}

type Service struct {
	repo    Repository
	couples Couples
	now     func() time.Time
}

func NewService(repo Repository, couples Couples, now func() time.Time) *Service {
	return &Service{repo: repo, couples: couples, now: now}
}

func (s *Service) today(ctx context.Context, userID uuid.UUID) (uuid.UUID, time.Time, error) {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	timezone, err := s.repo.Timezone(ctx, coupleID)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	return coupleID, anniversary.LocalToday(s.now(), timezone), nil
}

// List is every theme the couple's calendar has reached, newest first. One
// written ahead for next year stays out until its 1 January.
func (s *Service) List(ctx context.Context, userID uuid.UUID) ([]Summary, error) {
	coupleID, today, err := s.today(ctx, userID)
	if err != nil {
		return nil, err
	}
	themes, err := s.repo.Themes(ctx, today.Year())
	if err != nil {
		return nil, err
	}
	out := make([]Summary, 0, len(themes))
	for _, t := range themes {
		sum := Summary{Theme: t, Active: t.Year == today.Year()}
		if sum.Active {
			if sum.Latest, err = s.repo.LatestShared(ctx, t.ID, coupleID, userID); err != nil {
				return nil, err
			}
		}
		out = append(out, sum)
	}
	return out, nil
}

// theme finds one year's theme. A year that has not come, and a year without
// one, are the same answer.
func (s *Service) theme(ctx context.Context, userID uuid.UUID, year int) (Theme, uuid.UUID, time.Time, error) {
	coupleID, today, err := s.today(ctx, userID)
	if err != nil {
		return Theme{}, uuid.Nil, time.Time{}, err
	}
	themes, err := s.repo.Themes(ctx, today.Year())
	if err != nil {
		return Theme{}, uuid.Nil, time.Time{}, err
	}
	for _, t := range themes {
		if t.Year == year {
			return t, coupleID, today, nil
		}
	}
	return Theme{}, uuid.Nil, time.Time{}, ErrNoTheme
}

func (s *Service) Get(ctx context.Context, userID uuid.UUID, year int) (View, error) {
	t, coupleID, today, err := s.theme(ctx, userID, year)
	if err != nil {
		return View{}, err
	}
	lines, err := s.repo.Lines(ctx, t.ID, coupleID)
	if err != nil {
		return View{}, err
	}
	entries, err := s.repo.Entries(ctx, t.ID, coupleID, userID)
	if err != nil {
		return View{}, err
	}
	return View{Theme: t, Active: t.Year == today.Year(), Lines: lines, Entries: entries}, nil
}

func (s *Service) AddLine(ctx context.Context, userID uuid.UUID, year int, kind, text string) (Line, error) {
	k, err := validateKind(kind)
	if err != nil {
		return Line{}, err
	}
	clean, err := validateLine(text)
	if err != nil {
		return Line{}, err
	}
	t, coupleID, _, err := s.theme(ctx, userID, year)
	if err != nil {
		return Line{}, err
	}
	return s.repo.AddLine(ctx, t.ID, coupleID, Line{AuthorID: &userID, Kind: k, Text: clean}, s.now())
}

// UpdateLine and DeleteLine: the lines are shared, so either partner may. The
// theme's own lines have no couple and are simply not found.
func (s *Service) UpdateLine(ctx context.Context, userID, id uuid.UUID, text string) (Line, error) {
	clean, err := validateLine(text)
	if err != nil {
		return Line{}, err
	}
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Line{}, err
	}
	return s.repo.UpdateLine(ctx, coupleID, id, clean, s.now())
}

func (s *Service) DeleteLine(ctx context.Context, userID, id uuid.UUID) error {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return err
	}
	return s.repo.DeleteLine(ctx, coupleID, id)
}

// AddEntry writes under any year's theme, past ones too: prayers are answered
// in their own time.
func (s *Service) AddEntry(ctx context.Context, userID uuid.UUID, year int, n NewEntry) (Entry, error) {
	kind, text, err := validateEntry(n)
	if err != nil {
		return Entry{}, err
	}
	t, coupleID, today, err := s.theme(ctx, userID, year)
	if err != nil {
		return Entry{}, err
	}
	if n.LineID != nil {
		lines, err := s.repo.Lines(ctx, t.ID, coupleID)
		if err != nil {
			return Entry{}, err
		}
		if !hasPrayer(lines, *n.LineID) {
			return Entry{}, ErrNotFound
		}
	}
	return s.repo.AddEntry(ctx, t.ID, coupleID, Entry{
		AuthorID: userID, Kind: kind, Private: n.Private, LineID: n.LineID, Text: text, Date: today,
	}, s.now())
}

func hasPrayer(lines []Line, id uuid.UUID) bool {
	for _, l := range lines {
		if l.ID == id && l.Kind == Prayer {
			return true
		}
	}
	return false
}

// UpdateEntry changes the words, and whether a reflection is shared. Author
// only; anyone else's is not found.
func (s *Service) UpdateEntry(ctx context.Context, userID, id uuid.UUID, text string, private bool) (Entry, error) {
	clean, err := cleanText(text, "Write a little first.", maxEntryRunes)
	if err != nil {
		return Entry{}, err
	}
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return Entry{}, err
	}
	e, err := s.repo.Entry(ctx, coupleID, userID, id)
	if err != nil {
		return Entry{}, err
	}
	if err := validatePrivate(e.Kind, private); err != nil {
		return Entry{}, err
	}
	e.Text, e.Private = clean, private
	return s.repo.UpdateEntry(ctx, coupleID, e, s.now())
}

func (s *Service) DeleteEntry(ctx context.Context, userID, id uuid.UUID) error {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return err
	}
	return s.repo.DeleteEntry(ctx, coupleID, userID, id)
}
