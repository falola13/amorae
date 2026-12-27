package birthday

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"
)

// Kept is a birthday gone by, everything it held still together: what the
// day was made of, to be opened again by the one it was for, or looked back
// on by the one who planned it.
type Kept struct {
	Birthday time.Time
	Turning  *int
	Letter   *Letter
	// Notes, then moments, then reasons, each in the order they opened.
	Opened []Surprise
	Photos []Photo
	// Mine only: a wish was written down. What it was waits for the next birthday.
	Wished bool
}

// KeptBirthdays is both people's, newest first. Partner holds only what the
// viewer gave.
type KeptBirthdays struct {
	Mine, Partner []Kept
}

func (s *Service) Kept(ctx context.Context, userID uuid.UUID) (KeptBirthdays, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return KeptBirthdays{}, err
	}
	letters, err := s.repo.Letters(ctx, h.coupleID)
	if err != nil {
		return KeptBirthdays{}, err
	}
	out := KeptBirthdays{Mine: []Kept{}, Partner: []Kept{}}
	if h.me != nil {
		if out.Mine, err = s.kept(ctx, h, userID, *h.me, letters); err != nil {
			return KeptBirthdays{}, err
		}
		wishes, err := s.repo.Wishes(ctx, userID)
		if err != nil {
			return KeptBirthdays{}, err
		}
		for i := range out.Mine {
			out.Mine[i].Wished = slices.ContainsFunc(wishes, func(w Wish) bool {
				return w.Text != "" && w.Birthday.Equal(out.Mine[i].Birthday)
			})
		}
	}
	if h.partner != nil {
		if out.Partner, err = s.kept(ctx, h, userID, *h.partner, letters); err != nil {
			return KeptBirthdays{}, err
		}
	}
	return out, nil
}

// kept gathers one person's birthdays before today. Theirs, seen by their
// partner, are only what that partner wrote.
func (s *Service) kept(ctx context.Context, h household, viewerID uuid.UUID, p Person, letters []Letter) ([]Kept, error) {
	surprises, err := s.repo.PastSurprises(ctx, h.coupleID, p.ID, h.today)
	if err != nil {
		return nil, err
	}
	photos, err := s.repo.PastPhotos(ctx, h.coupleID, p.ID, h.today)
	if err != nil {
		return nil, err
	}

	seen := func(authorID uuid.UUID) bool { return p.ID == viewerID || authorID == viewerID }
	days := map[time.Time]*Kept{}
	on := func(birthday time.Time) *Kept {
		k, ok := days[birthday]
		if !ok {
			k = &Kept{Birthday: birthday, Opened: []Surprise{}, Photos: []Photo{}}
			if p.Year != nil && birthday.Year() > *p.Year {
				age := birthday.Year() - *p.Year
				k.Turning = &age
			}
			days[birthday] = k
		}
		return k
	}

	for _, l := range letters {
		if l.RecipientID == p.ID && l.OpensOn.Before(h.today) && seen(l.AuthorID) {
			on(l.OpensOn).Letter = &l
		}
	}
	for _, kind := range []string{KindNote, KindMoment, KindReason} {
		for _, x := range ofKind(surprises, kind) {
			if seen(x.AuthorID) && x.Open(s.now()) {
				k := on(x.Birthday)
				k.Opened = append(k.Opened, x)
			}
		}
	}
	for _, x := range photos {
		if seen(x.AuthorID) {
			k := on(x.Birthday)
			k.Photos = append(k.Photos, x)
		}
	}

	out := make([]Kept, 0, len(days))
	for _, k := range days {
		out = append(out, *k)
	}
	slices.SortFunc(out, func(a, b Kept) int { return b.Birthday.Compare(a.Birthday) })
	return out, nil
}
