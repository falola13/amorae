// Package studio lets one partner make something for the other and choose
// when each part of it opens. Three ideas carry the whole module:
//
//   - A document is the creator's private draft. Saving it never changes what
//     the other person sees.
//   - A release is the unit of access. Publishing copies each one into a
//     snapshot; once it has opened, that snapshot never changes.
//   - The reader's queries select only what is due, by the server's clock, so
//     there is nothing for a client to filter and nothing to leak.
//
// See docs/adr/0005-studio.md.
package studio

import (
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// State is where an experience is in its life. It never grants access: the
// reader goes by what is due.
type State string

const (
	StateDraft     State = "draft"
	StatePublished State = "published"
	StateCancelled State = "cancelled"
)

var (
	// ErrNotFound is the one answer to anything that isn't the caller's, has
	// not opened yet or never existed, so the three cannot be told apart.
	ErrNotFound = apperr.NotFound("studio_not_found", "That isn’t here.")

	ErrRevisionConflict = apperr.Conflict("studio_revision_conflict",
		"This was changed somewhere else. Reload to see the latest version.")
	ErrSourceChanged = apperr.Conflict("studio_source_changed",
		"The event in your calendar has changed. Review the dates before you schedule this.")
	ErrReleaseOpened = apperr.Conflict("studio_release_opened",
		"A chapter has already opened, so it can’t be changed. Your other edits are safe.")
	ErrScheduleFrozen = apperr.Conflict("studio_schedule_frozen",
		"They can already see this, so its date and countdown stay as promised. Duplicate it to use a new date.")
	ErrNotCancellable = apperr.Conflict("studio_nothing_to_cancel", "There’s nothing left to cancel.")
	ErrCancelled      = apperr.Conflict("studio_cancelled",
		"The rest of this was cancelled. Duplicate it to schedule it again.")
	ErrAlreadySeen = apperr.Conflict("studio_already_seen",
		"They can already see this, so it can’t be deleted. You can cancel what’s left.")
	ErrNoPartner = apperr.Conflict("studio_no_partner", "Studio opens once your partner has joined you.")
	ErrTooMany   = apperr.Conflict("studio_too_many_drafts",
		"You have as many drafts as Studio keeps. Finish or delete one first.")
	ErrDisabled = apperr.Forbidden("studio_disabled",
		"Studio is closed for changes right now. Anything already scheduled still opens.")
	ErrUnsupportedVersion = apperr.Conflict("studio_unsupported_version",
		"This was made with a newer version of Studio. Refresh Amorae to open it.")
	ErrDocumentTooLarge = apperr.TooLarge("studio_document_too_large",
		"This design is bigger than Studio can save. Shorten it or split it in two.")

	ErrMediaUnavailable = apperr.Unavailable("studio_media_unavailable", "Photos aren’t available right now.")
	ErrAssetNotReady    = apperr.Conflict("studio_asset_not_ready", "A photo hasn’t finished uploading.")
	ErrAssetReferenced  = apperr.Conflict("studio_asset_in_use",
		"That photo is used in this design or a saved version. Take it out first.")
	ErrAssetRejected = apperr.Invalid("studio_asset_rejected",
		"That photo couldn’t be used. Choose a JPEG, PNG or WebP under 10 MB.")
	ErrAssetTooLarge  = apperr.TooLarge("studio_asset_too_large", "That photo is over 10 MB.")
	ErrTooManyDesigns = apperr.Conflict("studio_too_many_designs", "You have as many saved designs as Studio keeps. Delete one first.")
	ErrQuota          = apperr.Conflict("studio_quota_exceeded", "That’s as many photos as Studio keeps here. Delete some first.")
	ErrDesignConflict = apperr.Conflict("studio_revision_conflict", "This design was changed somewhere else. Reload to see it.")
)

func invalidDocument(field, message string) error {
	return &apperr.Error{Kind: apperr.KindInvalid, Code: "studio_invalid_document", Message: message,
		Fields: map[string]string{field: message}}
}

func tooLong(field string, most int) error {
	return invalidDocument(field, fmt.Sprintf("Keep this under %d characters.", most))
}

// invalidPublish answers a publish that isn't ready, naming the first problem
// under each field. The editor asks the validate endpoint for the whole list.
func invalidPublish(found []Issue) error {
	fields := map[string]string{}
	for _, i := range found {
		key := i.Field
		if i.BlockID != nil {
			key = "blocks." + i.BlockID.String() + "." + i.Field
		} else if i.ReleaseID != nil {
			key = "releases." + i.ReleaseID.String() + "." + i.Field
		}
		if _, ok := fields[key]; !ok {
			fields[key] = i.Message
		}
	}
	return &apperr.Error{Kind: apperr.KindInvalid, Code: "studio_not_ready",
		Message: "Some things need finishing before this can be scheduled.", Fields: fields}
}

// Space is the caller's couple, as much of it as Studio needs.
type Space struct {
	CoupleID  uuid.UUID
	PartnerID uuid.UUID
	Timezone  string
}

// Experience is one thing being made, with the shell that was published.
type Experience struct {
	ID                uuid.UUID
	CoupleID          uuid.UUID
	CreatorID         uuid.UUID
	RecipientID       uuid.UUID
	State             State
	Revision          int64
	PublishedRevision *int64
	// The draft says something the published version doesn't.
	Ahead    bool
	Document Document
	// Nil until something is published.
	DiscoveryAt *time.Time
	FinalAt     *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

// discovered is whether the recipient can know about it yet.
func (e Experience) discovered(now time.Time) bool {
	return e.DiscoveryAt != nil && !e.DiscoveryAt.After(now)
}

// over is whether everything in it has had its moment.
func (e Experience) over(now time.Time) bool {
	return e.State == StateCancelled || (e.FinalAt != nil && !e.FinalAt.After(now))
}

// Summary is an experience in its creator's own list.
type Summary struct {
	ID                uuid.UUID
	Title             string
	Occasion          string
	OccasionLabel     string
	EventDate         string
	State             State
	Revision          int64
	PublishedRevision *int64
	Ahead             bool
	TemplateID        string
	DiscoveryAt       *time.Time
	FinalAt           *time.Time
	UpdatedAt         time.Time
}

// errorCodeOf and the message below it let the review screen list a refusal
// beside the other things to fix.
func errorCodeOf(err error) string {
	var e *apperr.Error
	if errors.As(err, &e) {
		return e.Code
	}
	return "internal"
}

func messageOf(err error) string {
	var e *apperr.Error
	if errors.As(err, &e) {
		return e.Message
	}
	return ""
}
