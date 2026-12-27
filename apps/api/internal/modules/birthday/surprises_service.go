package birthday

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"
)

// Plan is the writer's view of their partner's coming birthday, text and all.
type Plan struct {
	Person   Person
	Occasion Occasion
	Writable bool
	// Mornings still free for a new note.
	NoteDates []string
	Notes     []Surprise
	Moments   []Surprise
	Reasons   []Surprise
	// For the opening, in the order they were chosen.
	Photos []Photo
}

// Received is the recipient's view of their own birthday: what has opened,
// and no more than the times of what they may know is coming.
type Received struct {
	Occasion Occasion
	// Notes, then moments, then reasons, each in the order they open.
	Opened []Surprise
	// Carries the text; the handler sends only id, kind and opens_at.
	Upcoming []Sealed
	// The rest is only on the day itself.
	Photos []Photo
	// This birthday's wish, once made; and the last one, if it was written down.
	Wish, LastWish *Wish
}

// Sealed is all the recipient is told about something not yet open. It has no
// text field on purpose.
type Sealed struct {
	ID      uuid.UUID
	Kind    string
	OpensAt string
}

type Surprises struct {
	ForPartner *Plan
	ForMe      *Received
}

func (s *Service) Surprises(ctx context.Context, userID uuid.UUID) (Surprises, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return Surprises{}, err
	}
	var out Surprises
	if h.partner == nil {
		return out, nil
	}
	now := s.now()

	if o, ok := Next(*h.partner, h.today); ok && o.DaysUntil <= WriteAhead {
		all, err := s.repo.Surprises(ctx, h.coupleID, h.partner.ID, o.On)
		if err != nil {
			return Surprises{}, err
		}
		all = slices.DeleteFunc(all, func(x Surprise) bool { return x.AuthorID != userID })
		plan := &Plan{
			Person: *h.partner, Occasion: o, Writable: true,
			NoteDates: []string{},
			Notes:     ofKind(all, KindNote),
			Moments:   ofKind(all, KindMoment),
			Reasons:   ofKind(all, KindReason),
		}
		for _, d := range openNoteDates(o.On, now, h.zone, all) {
			plan.NoteDates = append(plan.NoteDates, d.Format(time.DateOnly))
		}
		if plan.Photos, err = s.photosBy(ctx, h, userID, o); err != nil {
			return Surprises{}, err
		}
		out.ForPartner = plan
	}

	if h.me == nil {
		return out, nil
	}
	o, ok := Next(*h.me, h.today)
	if !ok {
		return out, nil
	}
	all, err := s.repo.Surprises(ctx, h.coupleID, userID, o.On)
	if err != nil {
		return Surprises{}, err
	}
	out.ForMe = receive(o, all, s.now())
	if o.DaysUntil == 0 {
		if err := s.onTheDay(ctx, h, userID, out.ForMe); err != nil {
			return Surprises{}, err
		}
	}
	return out, nil
}

// onTheDay adds what the recipient is told nothing of before it: the
// photographs, and their own wishes.
func (s *Service) onTheDay(ctx context.Context, h household, userID uuid.UUID, r *Received) error {
	var err error
	if r.Photos, err = s.repo.Photos(ctx, h.coupleID, userID, r.Occasion.On); err != nil {
		return err
	}
	wishes, err := s.repo.Wishes(ctx, userID)
	if err != nil {
		return err
	}
	for i := range wishes {
		w := &wishes[i]
		switch {
		case w.Birthday.Equal(r.Occasion.On):
			r.Wish = w
		case w.Birthday.Before(r.Occasion.On) && w.Text != "" && r.LastWish == nil:
			r.LastWish = w
		}
	}
	return nil
}

func ofKind(all []Surprise, kind string) []Surprise {
	out := []Surprise{}
	for _, x := range all {
		if x.Kind == kind {
			out = append(out, x)
		}
	}
	return out
}

// receive is where the seal is kept. all is in the order things open. Before
// anything has opened the recipient learns nothing: the next note is named
// only once one has opened, moments only on the day, reasons never.
func receive(o Occasion, all []Surprise, now time.Time) *Received {
	r := &Received{Occasion: o, Opened: []Surprise{}, Upcoming: []Sealed{}}

	noteOpened := false
	for _, kind := range []string{KindNote, KindMoment, KindReason} {
		for _, x := range ofKind(all, kind) {
			if x.Open(now) {
				r.Opened = append(r.Opened, x)
				noteOpened = noteOpened || kind == KindNote
			}
		}
	}

	nextNote := false
	for _, x := range all {
		if x.Open(now) {
			continue
		}
		switch {
		case x.Kind == KindNote && noteOpened && !nextNote:
			nextNote = true
		case x.Kind == KindMoment && o.DaysUntil == 0:
		default:
			continue
		}
		r.Upcoming = append(r.Upcoming, Sealed{ID: x.ID, Kind: x.Kind, OpensAt: x.OpensAt.UTC().Format(time.RFC3339)})
	}
	return r
}

// writing is the partner's birthday, when it is near enough to plan for.
func (s *Service) writing(ctx context.Context, userID uuid.UUID) (household, Occasion, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return household{}, Occasion{}, err
	}
	if h.partner == nil {
		return household{}, Occasion{}, errNoBirthday("")
	}
	o, ok := Next(*h.partner, h.today)
	switch {
	case !ok:
		return household{}, Occasion{}, errNoBirthday(h.partner.FirstName())
	case o.DaysUntil > WriteAhead:
		return household{}, Occasion{}, errTooEarly(o.WritableFrom())
	}
	return h, o, nil
}

// AddSurprise seals something new for the partner's coming birthday. Nobody
// is told.
func (s *Service) AddSurprise(ctx context.Context, userID uuid.UUID, d Draft) (Surprise, error) {
	text, err := validateSurprise(d.Kind, d.Text)
	if err != nil {
		return Surprise{}, err
	}
	h, o, err := s.writing(ctx, userID)
	if err != nil {
		return Surprise{}, err
	}

	now := s.now()
	x := Surprise{
		CoupleID: h.coupleID, AuthorID: userID, RecipientID: h.partner.ID,
		Birthday: o.On, Kind: d.Kind, Text: text,
	}
	switch d.Kind {
	case KindNote:
		x.OpensAt, err = noteOpensAt(d.On, o.On, now, h.zone)
	case KindMoment:
		x.OpensAt, err = momentOpensAt(d.At, o.On, now, h.zone)
	case KindReason:
		x.OpensAt = clockOn(o.On, 0, 0, h.zone)
		if !x.OpensAt.After(now) {
			err = ErrAlreadyOpen
		}
	}
	if err != nil {
		return Surprise{}, err
	}

	if d.Kind != KindNote {
		all, err := s.repo.Surprises(ctx, h.coupleID, h.partner.ID, o.On)
		if err != nil {
			return Surprise{}, err
		}
		count := 0
		for _, other := range all {
			if other.AuthorID == userID && other.Kind == d.Kind {
				count++
			}
		}
		switch {
		case d.Kind == KindMoment && count >= maxMoments:
			return Surprise{}, errMomentLimit
		case d.Kind == KindReason && count >= maxReasons:
			return Surprise{}, errReasonLimit
		}
	}
	return s.repo.AddSurprise(ctx, x, now)
}

// sealedOwn is one of this person's own surprises that can still change.
func (s *Service) sealedOwn(ctx context.Context, h household, userID, id uuid.UUID) (Surprise, error) {
	x, err := s.repo.Surprise(ctx, h.coupleID, id)
	if err != nil {
		return Surprise{}, err
	}
	if x.AuthorID != userID {
		return Surprise{}, ErrSurpriseNotFound
	}
	if x.Open(s.now()) {
		return Surprise{}, ErrAlreadyOpen
	}
	return x, nil
}

// ChangeSurprise rewrites a sealed one, and moves it if d says where.
func (s *Service) ChangeSurprise(ctx context.Context, userID, id uuid.UUID, d Draft) (Surprise, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return Surprise{}, err
	}
	x, err := s.sealedOwn(ctx, h, userID, id)
	if err != nil {
		return Surprise{}, err
	}
	if x.Text, err = validateSurprise(x.Kind, d.Text); err != nil {
		return Surprise{}, err
	}
	now := s.now()
	switch {
	case x.Kind == KindNote && d.On != nil:
		x.OpensAt, err = noteOpensAt(d.On, x.Birthday, now, h.zone)
	case x.Kind == KindMoment && d.At != nil:
		x.OpensAt, err = momentOpensAt(d.At, x.Birthday, now, h.zone)
	}
	if err != nil {
		return Surprise{}, err
	}
	return s.repo.ChangeSurprise(ctx, x, now)
}

// RemoveSurprise takes back a sealed one.
func (s *Service) RemoveSurprise(ctx context.Context, userID, id uuid.UUID) error {
	h, err := s.household(ctx, userID)
	if err != nil {
		return err
	}
	if _, err := s.sealedOwn(ctx, h, userID, id); err != nil {
		return err
	}
	return s.repo.RemoveSurprise(ctx, id, s.now())
}

// OpenSurprise records that the recipient has read an open one. A sealed one
// is answered exactly like one that isn't there.
func (s *Service) OpenSurprise(ctx context.Context, userID, id uuid.UUID) (Surprise, error) {
	h, err := s.household(ctx, userID)
	if err != nil {
		return Surprise{}, err
	}
	x, err := s.repo.Surprise(ctx, h.coupleID, id)
	if err != nil {
		return Surprise{}, err
	}
	now := s.now()
	if x.RecipientID != userID || !x.Open(now) {
		return Surprise{}, ErrSurpriseNotFound
	}
	return s.repo.OpenSurprise(ctx, id, now)
}
