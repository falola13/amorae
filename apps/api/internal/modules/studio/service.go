package studio

import (
	"context"
	"log/slog"
	"slices"
	"time"

	"github.com/google/uuid"
)

// Couples answers which couple the caller is in now, and with whom.
type Couples interface {
	Space(ctx context.Context, userID uuid.UUID) (Space, error)
}

// Tx runs fn in one transaction, carried on the context.
type Tx interface {
	InTx(ctx context.Context, fn func(ctx context.Context) error) error
}

// Metrics counts how often, never who or what.
type Metrics interface {
	StudioPublished()
	StudioCleanupFailed()
}

// Repository is what creators need. Every method that takes an ID also takes
// whose it is, and answers ErrNotFound when it is not theirs.
type Repository interface {
	// HoldCouple keeps both memberships as they are until the transaction
	// ends, or answers ErrNotFound if either has ended.
	HoldCouple(ctx context.Context, s Space, userID uuid.UUID) error
	Own(ctx context.Context, s Space, userID, id uuid.UUID, lock bool) (Experience, error)
	OwnList(ctx context.Context, s Space, userID uuid.UUID, after *Cursor, limit int) ([]Summary, error)
	Drafts(ctx context.Context, userID uuid.UUID) (int, error)
	Create(ctx context.Context, e Experience) error
	SaveDraft(ctx context.Context, id uuid.UUID, d Document, revision int64, at time.Time) error
	SaveShell(ctx context.Context, e Experience, p Plan) error
	Cancel(ctx context.Context, e Experience, at time.Time) error
	Delete(ctx context.Context, id uuid.UUID) error

	AddVersion(ctx context.Context, id uuid.UUID, v Version, keepManual int) error
	Versions(ctx context.Context, id uuid.UUID) ([]Version, error)
	Version(ctx context.Context, id, versionID uuid.UUID) (Version, error)
	PublishedVersion(ctx context.Context, id uuid.UUID) (Version, error)

	Releases(ctx context.Context, id uuid.UUID) ([]Snapshot, error)
	// ReplaceFuture swaps every chapter that has not opened by now.
	ReplaceFuture(ctx context.Context, id uuid.UUID, with []Snapshot, now time.Time) error
	Reactions(ctx context.Context, id uuid.UUID) (map[uuid.UUID]string, error)

	LinkTo(ctx context.Context, id uuid.UUID, l Link) error
	Unlink(ctx context.Context, id uuid.UUID) error
	LinkOf(ctx context.Context, id uuid.UUID) (*Link, error)
	LinkedTo(ctx context.Context, s Space, userID, eventID uuid.UUID) ([]Summary, error)

	MediaUse(ctx context.Context, userID, id uuid.UUID, pendingSince time.Time) (MediaUse, error)
	AddAsset(ctx context.Context, id, userID uuid.UUID, a Asset) error
	ReadyAsset(ctx context.Context, id, assetID uuid.UUID, f StoredFile, at time.Time) (Asset, error)
	Assets(ctx context.Context, id uuid.UUID) ([]Asset, error)
	AssetInUse(ctx context.Context, id, assetID uuid.UUID) (bool, error)
	DeleteAsset(ctx context.Context, id, assetID uuid.UUID) error
	// VisibleAsset is a ready photograph this person may see at now.
	VisibleAsset(ctx context.Context, s Space, viewerID, id, assetID uuid.UUID, now time.Time) (Asset, error)

	Designs(ctx context.Context, s Space, userID uuid.UUID, after *Cursor, limit int) ([]SavedDesign, error)
	Design(ctx context.Context, s Space, userID, id uuid.UUID) (SavedDesign, error)
	AddDesign(ctx context.Context, s Space, userID uuid.UUID, d SavedDesign) error
	SaveDesign(ctx context.Context, s Space, userID uuid.UUID, d SavedDesign, expected int64) error
	DeleteDesign(ctx context.Context, s Space, userID, id uuid.UUID, expected int64) error
}

// ReaderRepository is all the recipient's side can ask for. It selects what is
// due at now, and there is no way through it to a draft.
type ReaderRepository interface {
	Received(ctx context.Context, s Space, viewerID uuid.UUID, now time.Time, after *Cursor, limit int) ([]ReceivedSummary, error)
	ReceivedFrom(ctx context.Context, s Space, viewerID, eventID uuid.UUID, now time.Time) ([]ReceivedSummary, error)
	ReceivedOne(ctx context.Context, s Space, viewerID, id uuid.UUID, now time.Time) (Received, error)
	MarkOpened(ctx context.Context, s Space, viewerID, id, releaseID uuid.UUID, now time.Time) error
	React(ctx context.Context, s Space, viewerID, id, releaseID uuid.UUID, reaction string, now time.Time) error
}

// Version is a document as it stood.
type Version struct {
	ID        uuid.UUID
	Revision  int64
	Kind      string
	Title     string
	Document  Document
	CreatedAt time.Time
}

const (
	versionManual    = "manual"
	versionPublished = "published"
)

type MediaUse struct {
	Ready, Pending int
	UserBytes      int64
}

// Cursor is where a newest-first list left off.
type Cursor struct {
	At time.Time
	ID uuid.UUID
}

type Options struct {
	// Editing off closes every write except cancelling. What was already
	// scheduled still opens, and can still be read.
	Editing bool
	Storage Storage
	Metrics Metrics
	Log     *slog.Logger
}

type Service struct {
	repo     Repository
	couples  Couples
	events   EventSource
	tx       Tx
	registry *Registry
	now      func() time.Time
	editing  bool
	storage  Storage
	metrics  Metrics
	log      *slog.Logger
}

func NewService(repo Repository, couples Couples, events EventSource, tx Tx, registry *Registry, now func() time.Time, o Options) *Service {
	return &Service{repo: repo, couples: couples, events: events, tx: tx, registry: registry, now: now,
		editing: o.Editing, storage: o.Storage, metrics: o.Metrics, log: o.Log}
}

// Draft is an experience as its creator sees it.
type Draft struct {
	Experience
	Source *Source
	// Chapters that have opened, as they were written. Nothing in them can change.
	OpenedReleases []Release
	OpenedBlocks   []Block
	// What is published now, when something is.
	Published []PlannedRelease
	// What they left on a chapter, by its ID.
	Reactions  map[uuid.UUID]string
	Discovered bool
	Over       bool
}

func (s *Service) canEdit() error {
	if !s.editing {
		return ErrDisabled
	}
	return nil
}

func (s *Service) Editing() bool       { return s.editing }
func (s *Service) Photos() bool        { return s.storage != nil }
func (s *Service) Registry() *Registry { return s.registry }

func (s *Service) space(ctx context.Context, userID uuid.UUID) (Space, error) {
	sp, err := s.couples.Space(ctx, userID)
	if err != nil {
		return Space{}, err
	}
	if sp.PartnerID == uuid.Nil {
		return Space{}, ErrNoPartner
	}
	return sp, nil
}

func (s *Service) own(ctx context.Context, userID, id uuid.UUID) (Experience, error) {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return Experience{}, err
	}
	return s.repo.Own(ctx, sp, userID, id, false)
}

// change runs fn with the couple held together and the experience locked, so
// nobody else can publish, save, cancel or leave half way through.
func (s *Service) change(ctx context.Context, userID, id uuid.UUID, fn func(ctx context.Context, e Experience) error) error {
	return s.tx.InTx(ctx, func(ctx context.Context) error {
		sp, err := s.space(ctx, userID)
		if err != nil {
			return err
		}
		if err := s.repo.HoldCouple(ctx, sp, userID); err != nil {
			return err
		}
		e, err := s.repo.Own(ctx, sp, userID, id, true)
		if err != nil {
			return err
		}
		return fn(ctx, e)
	})
}

// edit is change for anything that moves the draft on by one revision.
func (s *Service) edit(ctx context.Context, userID, id uuid.UUID, expected int64, fn func(ctx context.Context, e *Experience) error) (Draft, error) {
	if err := s.canEdit(); err != nil {
		return Draft{}, err
	}
	err := s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		if e.Revision != expected {
			return ErrRevisionConflict
		}
		if err := fn(ctx, &e); err != nil {
			return err
		}
		return s.repo.SaveDraft(ctx, e.ID, e.Document, e.Revision+1, s.now())
	})
	if err != nil {
		return Draft{}, err
	}
	return s.Get(ctx, userID, id)
}

func (s *Service) Get(ctx context.Context, userID, id uuid.UUID) (Draft, error) {
	e, err := s.own(ctx, userID, id)
	if err != nil {
		return Draft{}, err
	}
	link, err := s.repo.LinkOf(ctx, id)
	if err != nil {
		return Draft{}, err
	}
	out := Draft{Experience: e, Source: s.source(ctx, userID, link), Discovered: e.discovered(s.now()), Over: e.over(s.now())}
	before, err := s.published(ctx, e)
	if err != nil {
		return Draft{}, err
	}
	out.OpenedReleases, out.OpenedBlocks = before.opened(s.now())
	if before != nil {
		for _, r := range before.releases {
			if r.CancelledAt == nil {
				out.Published = append(out.Published, PlannedRelease{ReleaseID: r.ID, OpensAt: r.OpensAt,
					LocalDate: r.LocalDate, LocalTime: r.LocalTime, OffsetMinutes: r.OffsetMinutes, Blocks: len(r.Blocks)})
			}
		}
		if out.Reactions, err = s.repo.Reactions(ctx, id); err != nil {
			return Draft{}, err
		}
	}
	return out, nil
}

// published loads what is out, or nil when nothing ever was.
func (s *Service) published(ctx context.Context, e Experience) (*published, error) {
	if e.PublishedRevision == nil {
		return nil, nil
	}
	v, err := s.repo.PublishedVersion(ctx, e.ID)
	if err != nil {
		return nil, err
	}
	releases, err := s.repo.Releases(ctx, e.ID)
	if err != nil {
		return nil, err
	}
	return &published{document: v.Document, releases: releases}, nil
}

func (s *Service) List(ctx context.Context, userID uuid.UUID, after *Cursor, limit int) ([]Summary, error) {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.repo.OwnList(ctx, sp, userID, after, limit)
}

func (s *Service) Create(ctx context.Context, userID uuid.UUID, n NewExperience) (Draft, error) {
	if err := s.canEdit(); err != nil {
		return Draft{}, err
	}
	d, err := s.registry.start(n, s.now())
	if err != nil {
		return Draft{}, err
	}
	var id uuid.UUID
	err = s.tx.InTx(ctx, func(ctx context.Context) error {
		id, err = s.add(ctx, userID, d)
		if err != nil || n.Source == nil {
			return err
		}
		anchor, err := s.checkAnchor(ctx, userID, *n.Source)
		if err != nil {
			return err
		}
		if n.Source.Mode == linkUseEventTime && !anchor.agrees(d) {
			return ErrSourceChanged
		}
		return s.repo.LinkTo(ctx, id, Link{EventID: &n.Source.EventID, Reviewed: anchor, ReviewedAt: s.now()})
	})
	if err != nil {
		return Draft{}, err
	}
	return s.Get(ctx, userID, id)
}

// add stores a new draft. Call it inside a transaction.
func (s *Service) add(ctx context.Context, userID uuid.UUID, d Document) (uuid.UUID, error) {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return uuid.Nil, err
	}
	if err := s.repo.HoldCouple(ctx, sp, userID); err != nil {
		return uuid.Nil, err
	}
	drafts, err := s.repo.Drafts(ctx, userID)
	if err != nil {
		return uuid.Nil, err
	}
	if drafts >= s.registry.Limits.ActiveDrafts {
		return uuid.Nil, ErrTooMany
	}
	id, err := uuid.NewV7()
	if err != nil {
		return uuid.Nil, err
	}
	now := s.now()
	return id, s.repo.Create(ctx, Experience{ID: id, CoupleID: sp.CoupleID, CreatorID: userID, RecipientID: sp.PartnerID,
		State: StateDraft, Revision: 1, Document: d, CreatedAt: now, UpdatedAt: now})
}

func (s *Service) Save(ctx context.Context, userID, id uuid.UUID, expected int64, raw []byte) (Draft, error) {
	d, err := s.registry.ParseDocument(raw)
	if err != nil {
		return Draft{}, err
	}
	return s.edit(ctx, userID, id, expected, func(ctx context.Context, e *Experience) error {
		ready, err := s.ready(ctx, id)
		if err != nil {
			return err
		}
		for _, a := range d.assets() {
			if !ready[a] {
				return ErrAssetNotReady
			}
		}
		e.Document = d
		return nil
	})
}

func (s *Service) ready(ctx context.Context, id uuid.UUID) (map[uuid.UUID]bool, error) {
	all, err := s.repo.Assets(ctx, id)
	if err != nil {
		return nil, err
	}
	out := map[uuid.UUID]bool{}
	for _, a := range all {
		if a.State == AssetReady {
			out[a.ID] = true
		}
	}
	return out, nil
}

func (s *Service) Checkpoint(ctx context.Context, userID, id uuid.UUID, expected int64) (uuid.UUID, error) {
	if err := s.canEdit(); err != nil {
		return uuid.Nil, err
	}
	v := Version{ID: uuid.New(), Kind: versionManual, CreatedAt: s.now()}
	err := s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		if e.Revision != expected {
			return ErrRevisionConflict
		}
		v.Revision, v.Document = e.Revision, e.Document
		return s.repo.AddVersion(ctx, id, v, s.registry.Limits.Checkpoints)
	})
	return v.ID, err
}

func (s *Service) Versions(ctx context.Context, userID, id uuid.UUID) ([]Version, error) {
	if _, err := s.own(ctx, userID, id); err != nil {
		return nil, err
	}
	return s.repo.Versions(ctx, id)
}

// Restore puts an old document back as the draft. What is published stays.
func (s *Service) Restore(ctx context.Context, userID, id, versionID uuid.UUID, expected int64) (Draft, error) {
	return s.edit(ctx, userID, id, expected, func(ctx context.Context, e *Experience) error {
		v, err := s.repo.Version(ctx, id, versionID)
		e.Document = v.Document
		return err
	})
}

// Validate is the review screen: everything publishing would do, doing none of it.
func (s *Service) Validate(ctx context.Context, userID, id uuid.UUID, expected int64) (Review, error) {
	e, err := s.own(ctx, userID, id)
	if err != nil {
		return Review{}, err
	}
	if e.Revision != expected {
		return Review{}, ErrRevisionConflict
	}
	before, err := s.published(ctx, e)
	if err != nil {
		return Review{}, err
	}
	ready, err := s.ready(ctx, id)
	if err != nil {
		return Review{}, err
	}
	now := s.now()
	rev := s.registry.review(e, e.Document, before, ready, now)
	if err := frozen(e, e.Document, before, now); err != nil {
		var is issues = rev.Errors
		is.add(errorCodeOf(err), "schedule", messageOf(err))
		rev.Errors = is
	}
	return rev, nil
}

// Published is the result of a publication.
type Published struct {
	Revision    int64
	DiscoveryAt time.Time
	FinalAt     time.Time
	Releases    int
}

// Publish copies the draft out, whole or not at all. Chapters that have opened
// keep the copy they opened with.
func (s *Service) Publish(ctx context.Context, userID, id uuid.UUID, expected int64, releaseNow []uuid.UUID) (Published, error) {
	if err := s.canEdit(); err != nil {
		return Published{}, err
	}
	var out Published
	err := s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		if e.Revision != expected {
			return ErrRevisionConflict
		}
		if e.State == StateCancelled && e.DiscoveryAt != nil {
			return ErrCancelled
		}
		// Read once, now that nobody else can move anything.
		now := s.now()
		before, err := s.published(ctx, e)
		if err != nil {
			return err
		}
		link, err := s.repo.LinkOf(ctx, id)
		if err != nil {
			return err
		}
		if src := s.source(ctx, userID, link); src != nil && src.Status != SourceCurrent {
			return ErrSourceChanged
		}
		d, err := openNow(e.Document, releaseNow, e.discovered(now), now)
		if err != nil {
			return err
		}
		if err := frozen(e, d, before, now); err != nil {
			return err
		}
		ready, err := s.ready(ctx, id)
		if err != nil {
			return err
		}
		rev := s.registry.review(e, d, before, ready, now)
		if len(rev.Errors) > 0 {
			return invalidPublish(rev.Errors)
		}

		e.Revision++
		e.PublishedRevision, e.State, e.Document = &e.Revision, StatePublished, d
		if !e.discovered(now) {
			e.DiscoveryAt, e.FinalAt = &rev.Plan.DiscoveryAt, &rev.Plan.FinalAt
		}
		if err := s.repo.SaveDraft(ctx, id, d, e.Revision, now); err != nil {
			return err
		}
		if err := s.repo.SaveShell(ctx, e, rev.Plan); err != nil {
			return err
		}
		v := Version{ID: uuid.New(), Kind: versionPublished, Revision: e.Revision, Document: d, CreatedAt: now}
		if err := s.repo.AddVersion(ctx, id, v, s.registry.Limits.Checkpoints); err != nil {
			return err
		}
		if err := s.repo.ReplaceFuture(ctx, id, s.registry.snapshots(d, rev.Plan, before, e.Revision, now), now); err != nil {
			return err
		}
		out = Published{Revision: e.Revision, DiscoveryAt: *e.DiscoveryAt, FinalAt: *e.FinalAt, Releases: len(rev.Plan.Releases)}
		return nil
	})
	if err == nil {
		s.metrics.StudioPublished()
	}
	return out, err
}

// Cancel stops everything that has not opened. It works with editing off and
// with the event gone: taking something back must never be the thing that fails.
func (s *Service) Cancel(ctx context.Context, userID, id uuid.UUID, expected int64) (Draft, error) {
	err := s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		if e.Revision != expected {
			return ErrRevisionConflict
		}
		now := s.now()
		if e.State != StatePublished || e.over(now) {
			return ErrNotCancellable
		}
		if !e.discovered(now) {
			// Nobody ever knew, so it can be scheduled again.
			e.DiscoveryAt, e.FinalAt = nil, nil
		}
		return s.repo.Cancel(ctx, e, now)
	})
	if err != nil {
		return Draft{}, err
	}
	return s.Get(ctx, userID, id)
}

// Delete removes something they have never been shown, photographs and all.
func (s *Service) Delete(ctx context.Context, userID, id uuid.UUID) error {
	if err := s.canEdit(); err != nil {
		return err
	}
	return s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		if e.discovered(s.now()) {
			return ErrAlreadySeen
		}
		return s.repo.Delete(ctx, id)
	})
}

// CopyRequest is a new draft from an old one.
type CopyRequest struct {
	EventDate string `json:"event_date"`
	Timezone  string `json:"timezone"`
	Title     string `json:"title"`
	CopyMedia bool   `json:"copy_media"`
}

// Duplicate starts again from an old design. It carries no event, nothing that
// was seen or sent, and photographs only when asked to.
func (s *Service) Duplicate(ctx context.Context, userID, id uuid.UUID, req CopyRequest) (Draft, error) {
	if err := s.canEdit(); err != nil {
		return Draft{}, err
	}
	if _, ok := parseDate(req.EventDate); !ok {
		return Draft{}, invalidDocument("event_date", "Choose a real date.")
	}
	if _, err := loadZone(req.Timezone); err != nil {
		return Draft{}, invalidDocument("timezone", "Choose a timezone from the list.")
	}
	var fresh uuid.UUID
	err := s.change(ctx, userID, id, func(ctx context.Context, e Experience) error {
		keep := map[uuid.UUID]uuid.UUID{}
		var copies []Asset
		if req.CopyMedia {
			all, err := s.repo.Assets(ctx, id)
			if err != nil {
				return err
			}
			used := e.Document.assets()
			for _, a := range all {
				if a.State == AssetReady && slices.Contains(used, a.ID) {
					keep[a.ID] = uuid.New()
					a.ID, a.CreatedAt = keep[a.ID], s.now()
					copies = append(copies, a)
				}
			}
		}
		d := copyOf(e.Document, req.EventDate, req.Timezone, req.Title, keep)
		if err := s.registry.normalise(&d); err != nil {
			return err
		}
		var err error
		if fresh, err = s.add(ctx, userID, d); err != nil {
			return err
		}
		for _, a := range copies {
			// The same file under a new ID: files never change, and one is only
			// deleted when the last row that names it has gone.
			if err := s.repo.AddAsset(ctx, fresh, userID, a); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Draft{}, err
	}
	return s.Get(ctx, userID, fresh)
}

// LinkEvent attaches a calendar event, and moves the draft to its date only
// when the creator reviewed exactly that.
func (s *Service) LinkEvent(ctx context.Context, userID, id uuid.UUID, expected int64, req LinkRequest, proposed []byte) (Draft, error) {
	return s.edit(ctx, userID, id, expected, func(ctx context.Context, e *Experience) error {
		anchor, err := s.checkAnchor(ctx, userID, req)
		if err != nil {
			return err
		}
		if req.Mode == linkUseEventTime {
			d, err := s.registry.ParseDocument(proposed)
			if err != nil {
				return err
			}
			if !onlyRebased(e.Document, d, anchor) {
				return invalidDocument("document", "Only the dates can change here. Reload Studio and try again.")
			}
			if e.discovered(s.now()) && !samePromise(e.Document, d) {
				return ErrScheduleFrozen
			}
			e.Document = d
		}
		return s.repo.LinkTo(ctx, id, Link{EventID: &req.EventID, Reviewed: anchor, ReviewedAt: s.now()})
	})
}

func (s *Service) UnlinkEvent(ctx context.Context, userID, id uuid.UUID, expected int64) (Draft, error) {
	return s.edit(ctx, userID, id, expected, func(ctx context.Context, e *Experience) error {
		return s.repo.Unlink(ctx, id)
	})
}

// LinkedTo is the caller's own experiences for an event they can read.
func (s *Service) LinkedTo(ctx context.Context, userID, eventID uuid.UUID) ([]Summary, error) {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return nil, err
	}
	if _, err := s.events.ReadAnchor(ctx, userID, eventID); isNotFound(err) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, err
	}
	return s.repo.LinkedTo(ctx, sp, userID, eventID)
}

func (s *Service) Designs(ctx context.Context, userID uuid.UUID, after *Cursor, limit int) ([]SavedDesign, error) {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.repo.Designs(ctx, sp, userID, after, limit)
}

func (s *Service) Design(ctx context.Context, userID, id uuid.UUID) (SavedDesign, error) {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return SavedDesign{}, err
	}
	return s.repo.Design(ctx, sp, userID, id)
}

// SaveDesign adds a design when id is the zero ID, and replaces one otherwise.
func (s *Service) SaveDesign(ctx context.Context, userID, id uuid.UUID, expected int64, name string, raw []byte) (SavedDesign, error) {
	if err := s.canEdit(); err != nil {
		return SavedDesign{}, err
	}
	name, err := s.registry.parseDesignName(name)
	if err != nil {
		return SavedDesign{}, err
	}
	d, err := s.registry.ParseDesign(raw)
	if err != nil {
		return SavedDesign{}, err
	}
	sp, err := s.space(ctx, userID)
	if err != nil {
		return SavedDesign{}, err
	}
	out := SavedDesign{ID: id, Name: name, Revision: expected + 1, Design: d, UpdatedAt: s.now()}
	if id == uuid.Nil {
		out.ID, out.Revision = uuid.New(), 1
		return out, s.repo.AddDesign(ctx, sp, userID, out)
	}
	return out, s.repo.SaveDesign(ctx, sp, userID, out, expected)
}

func (s *Service) DeleteDesign(ctx context.Context, userID, id uuid.UUID, expected int64) error {
	sp, err := s.space(ctx, userID)
	if err != nil {
		return err
	}
	return s.repo.DeleteDesign(ctx, sp, userID, id, expected)
}

// Reader is the recipient's side. It is built from a ReaderRepository alone,
// so it has nothing to load a draft with.
type Reader struct {
	repo    ReaderRepository
	couples Couples
	reacts  []string
	now     func() time.Time
}

func NewReader(repo ReaderRepository, couples Couples, registry *Registry, now func() time.Time) *Reader {
	return &Reader{repo: repo, couples: couples, reacts: registry.Reactions, now: now}
}

func (r *Reader) space(ctx context.Context, userID uuid.UUID) (Space, error) {
	sp, err := r.couples.Space(ctx, userID)
	if err == nil && sp.PartnerID == uuid.Nil {
		err = ErrNotFound
	}
	return sp, err
}

func (r *Reader) List(ctx context.Context, userID uuid.UUID, after *Cursor, limit int) ([]ReceivedSummary, error) {
	sp, err := r.couples.Space(ctx, userID)
	if err != nil || sp.PartnerID == uuid.Nil {
		return nil, err
	}
	return r.repo.Received(ctx, sp, userID, r.now(), after, limit)
}

// ForEvent is what this person may already open that was made for an event.
func (r *Reader) ForEvent(ctx context.Context, userID, eventID uuid.UUID) ([]ReceivedSummary, error) {
	sp, err := r.space(ctx, userID)
	if err != nil {
		return nil, err
	}
	return r.repo.ReceivedFrom(ctx, sp, userID, eventID, r.now())
}

// Get also answers with the server's time, which is the only clock that counts.
func (r *Reader) Get(ctx context.Context, userID, id uuid.UUID) (Received, time.Time, error) {
	sp, err := r.space(ctx, userID)
	if err != nil {
		return Received{}, time.Time{}, err
	}
	now := r.now()
	out, err := r.repo.ReceivedOne(ctx, sp, userID, id, now)
	return out, now, err
}

func (r *Reader) Open(ctx context.Context, userID, id, releaseID uuid.UUID) error {
	sp, err := r.space(ctx, userID)
	if err != nil {
		return err
	}
	return r.repo.MarkOpened(ctx, sp, userID, id, releaseID, r.now())
}

// React leaves a reaction, or takes it back when there is none.
func (r *Reader) React(ctx context.Context, userID, id, releaseID uuid.UUID, reaction string) error {
	if reaction != "" && !slices.Contains(r.reacts, reaction) {
		return invalidDocument("reaction", "Choose a reaction from the list.")
	}
	sp, err := r.space(ctx, userID)
	if err != nil {
		return err
	}
	return r.repo.React(ctx, sp, userID, id, releaseID, reaction, r.now())
}
