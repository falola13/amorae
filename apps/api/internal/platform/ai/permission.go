package ai

import (
	"context"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// ErrNotAgreed is for a feature that would send what both of them wrote,
// before both of them have said yes.
var ErrNotAgreed = apperr.Conflict("ai_not_agreed", "This needs a yes from both of you first. You’ll find it in Settings.")

// Permission is whether both people in a couple have agreed to what the two
// of them have written being sent. Whatever sends such words asks it first.
type Permission func(ctx context.Context, coupleID uuid.UUID) (bool, error)

// Check is nil only for a clear yes: having nobody to ask is a no.
func (p Permission) Check(ctx context.Context, coupleID uuid.UUID) error {
	if p == nil {
		return ErrNotAgreed
	}
	ok, err := p(ctx, coupleID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotAgreed
	}
	return nil
}
