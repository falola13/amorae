package app

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/config"
	"github.com/falola13/amorae/apps/api/internal/modules/assist"
	"github.com/falola13/amorae/apps/api/internal/modules/couples"
	"github.com/falola13/amorae/apps/api/internal/modules/studio"
	"github.com/falola13/amorae/apps/api/internal/modules/user"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
)

// The adapters the "describe it" helper is given.

type assistPeople struct {
	couples *couples.Service
	users   *user.Service
}

func (a assistPeople) Person(ctx context.Context, userID uuid.UUID) (assist.Person, error) {
	mine, err := a.couples.GetMine(ctx, userID)
	if err != nil {
		return assist.Person{}, err
	}
	out := assist.Person{CoupleID: mine.Couple.ID, Location: time.UTC}
	if loc, err := time.LoadLocation(mine.Couple.Timezone); err == nil {
		out.Location = loc
	}
	for _, m := range mine.Members {
		u, err := a.users.Get(ctx, m.ID)
		if err != nil {
			return assist.Person{}, err
		}
		if m.ID == userID {
			out.Name = u.DisplayName
		} else {
			out.Partner = u.DisplayName
		}
	}
	return out, nil
}

// assistOptions is what Studio can make. The screen decides what to do with a
// surprise when Studio is off.
func assistOptions(r *studio.Registry) assist.Options {
	var out assist.Options
	for _, o := range r.Catalogue().Items {
		occ := assist.Occasion{Choice: assist.Choice{ID: o.ID, About: o.Label}}
		for _, c := range o.Collections {
			occ.Runs = append(occ.Runs, assist.Choice{ID: c.ID, About: c.Label})
		}
		out.Occasions = append(out.Occasions, occ)
	}
	for _, t := range r.Templates {
		// Nothing to see until something has been designed for it.
		if t.ID == studio.MadeTemplate {
			continue
		}
		out.Styles = append(out.Styles, assist.Choice{ID: t.ID, About: t.Description})
	}
	out.Cards = assist.Cards{
		Layouts: choices(r.Card.Layout), Patterns: choices(r.Card.Pattern), Strengths: choices(r.Card.Strength),
		Cases: choices(r.Card.Case), Sizes: choices(r.Card.Size), Tilts: choices(r.Card.Tilt), Edges: choices(r.Card.Edge),
	}
	for _, f := range r.HeadingFonts {
		out.Cards.Fonts = append(out.Cards.Fonts, assist.Choice{ID: f, About: lettering[f]})
	}
	return out
}

var lettering = map[string]string{
	"cormorant":  "fine, elegant serif",
	"newsreader": "quiet book serif",
	"manrope":    "clean modern sans",
	"caveat":     "casual handwriting",
	"bebas":      "tall, loud poster capitals",
	"fraunces":   "soft, warm, slightly old-fashioned serif",
}

func choices(from []studio.CardChoice) []assist.Choice {
	out := make([]assist.Choice, len(from))
	for i, c := range from {
		out[i] = assist.Choice(c)
	}
	return out
}

// assistHelpers is nobody at all unless the help is switched on by name. A key
// alone isn't enough: it was given for other things.
func assistHelpers(cfg config.Config, service *ai.Service, log *slog.Logger) assist.Helpers {
	var out assist.Helpers
	if !cfg.StudioAIEnabled {
		return out
	}
	// A nil *ai.Writer in an interface isn't nil, so each is only set when real.
	if w := service.Writer(ai.Structured, ai.Private); w != nil {
		out.Forms = w
	}
	if w := service.Writer(ai.Creative, ai.Private); w != nil {
		out.Words = w
	}
	if a := service.Artist(); a != nil {
		out.Pictures = a
	}
	out.SentTo = service.SentTo(ai.Structured, ai.Creative, ai.DrawImage)
	if len(out.SentTo) == 0 {
		log.Warn("STUDIO_AI_ENABLED is set with no AI provider that may be sent private words, so the help stays off")
	}
	return out
}
