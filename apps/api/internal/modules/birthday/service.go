package birthday

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
)

type Repository interface {
	// Couple is the zone their calendar runs in and who is in it now.
	Couple(ctx context.Context, coupleID uuid.UUID) (timezone string, people []Person, err error)
	Letters(ctx context.Context, coupleID uuid.UUID) ([]Letter, error)
	Keep(ctx context.Context, l Letter, at time.Time) (Letter, error)

	Surprises(ctx context.Context, coupleID, recipientID uuid.UUID, birthday time.Time) ([]Surprise, error)
	PastSurprises(ctx context.Context, coupleID, recipientID uuid.UUID, before time.Time) ([]Surprise, error)
	Surprise(ctx context.Context, coupleID, id uuid.UUID) (Surprise, error)
	AddSurprise(ctx context.Context, s Surprise, at time.Time) (Surprise, error)
	ChangeSurprise(ctx context.Context, s Surprise, at time.Time) (Surprise, error)
	RemoveSurprise(ctx context.Context, id uuid.UUID, at time.Time) error
	OpenSurprise(ctx context.Context, id uuid.UUID, at time.Time) (Surprise, error)

	Photos(ctx context.Context, coupleID, recipientID uuid.UUID, birthday time.Time) ([]Photo, error)
	PastPhotos(ctx context.Context, coupleID, recipientID uuid.UUID, before time.Time) ([]Photo, error)
	Photo(ctx context.Context, coupleID, id uuid.UUID) (Photo, error)
	AddPhoto(ctx context.Context, p Photo, at time.Time) (Photo, error)
	AttachPhoto(ctx context.Context, id uuid.UUID, photoID string, at time.Time) (Photo, error)
	CaptionPhoto(ctx context.Context, id uuid.UUID, caption string) (Photo, error)
	ClosePhoto(ctx context.Context, p Photo, closing bool) error
	RemovePhoto(ctx context.Context, id uuid.UUID) error

	Wishes(ctx context.Context, userID uuid.UUID) ([]Wish, error)
	MakeWish(ctx context.Context, userID uuid.UUID, w Wish, at time.Time) (Wish, error)
}

// Years counts what the couple did between two dates. The anniversary's
// repository already does, and a birthday's year is counted the same way.
type Years interface {
	Year(ctx context.Context, coupleID uuid.UUID, from, to, today time.Time) (anniversary.Year, error)
}

type Couples interface {
	CoupleFor(ctx context.Context, userID uuid.UUID) (uuid.UUID, error)
}

type Service struct {
	repo    Repository
	years   Years
	couples Couples
	// nil when Cloudinary isn't configured.
	pictures Pictures
	now      func() time.Time
}

// NewService takes no Poker, unlike the anniversary's: keeping a birthday
// letter is announced to nobody, so the birthday person gets no hint of it.
func NewService(repo Repository, years Years, couples Couples, pictures Pictures, now func() time.Time) *Service {
	return &Service{repo: repo, years: years, couples: couples, pictures: pictures, now: now}
}

// View is the two birthdays as one person sees them. Either is nil when that
// person has none saved, or there is no partner.
type View struct {
	Mine    *Day
	Partner *Day
}

// Day is one person's birthday, seen by one of the two.
type Day struct {
	Person   Person
	Occasion Occasion
	// Only ever true of the partner's: nobody writes their own.
	Writable bool
	// The letter for this birthday. On the viewer's own day it is here only
	// once open; LetterSealed says one is waiting without saying what.
	Letter       *Letter
	LetterSealed bool
	// Letters to this person from earlier birthdays, all open, newest first.
	Past []Letter
	// Only on the day itself.
	Year *anniversary.Year
}

type household struct {
	coupleID    uuid.UUID
	today       time.Time
	zone        *time.Location
	me, partner *Person
}

func (s *Service) household(ctx context.Context, userID uuid.UUID) (household, error) {
	coupleID, err := s.couples.CoupleFor(ctx, userID)
	if err != nil {
		return household{}, err
	}
	timezone, people, err := s.repo.Couple(ctx, coupleID)
	if err != nil {
		return household{}, err
	}
	zone, err := time.LoadLocation(timezone)
	if err != nil {
		zone = time.UTC
	}
	h := household{coupleID: coupleID, today: anniversary.LocalToday(s.now(), timezone), zone: zone}
	for _, p := range people {
		p := p
		if p.ID == userID {
			h.me = &p
		} else {
			h.partner = &p
		}
	}
	return h, nil
}

func (s *Service) Get(ctx context.Context, userID uuid.UUID) (View, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return View{}, err
	}
	letters, err := s.repo.Letters(ctx, h.coupleID)
	if err != nil {
		return View{}, err
	}
	var v View
	if v.Mine, err = s.day(ctx, h, userID, h.me, letters); err != nil {
		return View{}, err
	}
	if v.Partner, err = s.day(ctx, h, userID, h.partner, letters); err != nil {
		return View{}, err
	}
	return v, nil
}

func (s *Service) day(ctx context.Context, h household, viewerID uuid.UUID, p *Person, letters []Letter) (*Day, error) {
	if p == nil {
		return nil, nil
	}
	occasion, ok := Next(*p, h.today)
	if !ok {
		return nil, nil
	}
	d := assemble(viewerID, *p, occasion, h.today, letters)
	if occasion.DaysUntil == 0 {
		year, err := s.years.Year(ctx, h.coupleID, occasion.Previous, occasion.On, h.today)
		if err != nil {
			return nil, err
		}
		d.Year = &year
	}
	return &d, nil
}

// assemble is where the seal is kept: the birthday person is only given the
// letter for this birthday once it is open. Its writer always has it.
func assemble(viewerID uuid.UUID, p Person, o Occasion, today time.Time, letters []Letter) Day {
	mine := p.ID == viewerID
	d := Day{
		Person:   p,
		Occasion: o,
		Writable: !mine && o.DaysUntil <= WriteAhead,
		Past:     []Letter{},
	}
	for _, l := range letters {
		l := l
		switch {
		case l.RecipientID != p.ID:
		case l.OpensOn.Equal(o.On):
			if !mine && l.AuthorID != viewerID {
				continue
			}
			if mine && !l.Open(today) {
				d.LetterSealed = true
				continue
			}
			d.Letter = &l
		case l.OpensOn.Before(o.On) && l.Open(today):
			d.Past = append(d.Past, l)
		}
	}
	return d
}

// Write keeps this person's letter for their partner's coming birthday.
func (s *Service) Write(ctx context.Context, userID uuid.UUID, text string) (Letter, error) {
	clean, err := ValidateLetter(text)
	if err != nil {
		return Letter{}, err
	}
	h, err := s.household(ctx, userID)
	if err != nil {
		return Letter{}, err
	}
	if h.partner == nil {
		return Letter{}, errNoBirthday("")
	}
	occasion, ok := Next(*h.partner, h.today)
	switch {
	case !ok:
		return Letter{}, errNoBirthday(h.partner.FirstName())
	case occasion.DaysUntil == 0:
		return Letter{}, ErrLetterOpen
	case occasion.DaysUntil > WriteAhead:
		return Letter{}, errTooEarly(occasion.WritableFrom())
	}
	return s.repo.Keep(ctx, Letter{
		CoupleID:    h.coupleID,
		AuthorID:    userID,
		RecipientID: h.partner.ID,
		OpensOn:     occasion.On,
		Text:        clean,
	}, s.now())
}
