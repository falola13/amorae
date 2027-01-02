package assist

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"
)

const pictureKind = "assist-pictures"

// The date column holds the couple's calendar date. Reset is an actual instant.
func allowanceDay(now time.Time) (day, reset time.Time) {
	y, m, d := now.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC), time.Date(y, m, d+1, 0, 0, 0, 0, now.Location())
}

// Left is how much of one kind of help a person has for the rest of their day.
type Left struct {
	Remaining int       `json:"remaining"`
	Limit     int       `json:"limit"`
	ResetsAt  time.Time `json:"resets_at"`
}

func (s *Service) left(ctx context.Context, userID uuid.UUID, kind string, limit int) (Left, error) {
	who, err := s.people.Person(ctx, userID)
	if err != nil {
		return Left{}, err
	}
	day, reset := allowanceDay(s.now().In(who.Location))
	used, err := s.allowed.Used(ctx, who.CoupleID, userID, kind, day)
	if err != nil {
		return Left{}, err
	}
	return Left{Remaining: max(0, limit-used), Limit: limit, ResetsAt: reset}, nil
}

type PictureOptions struct {
	Left
	Styles []PictureStyle `json:"styles"`
}

func (s *Service) PictureOptions(ctx context.Context, userID uuid.UUID) (PictureOptions, error) {
	if s.help.Pictures == nil {
		return PictureOptions{}, ErrOff
	}
	left, err := s.left(ctx, userID, pictureKind, PicturesPerDay)
	if err != nil {
		return PictureOptions{}, err
	}
	return PictureOptions{Left: left, Styles: pictureStyles}, nil
}

// Keep the picker and the accepted directions together. Only the short hints
// travel to Studio, and only a server-defined direction goes to the artist.
type PictureStyle struct {
	ID        string `json:"id"`
	Group     string `json:"group"`
	Label     string `json:"label"`
	Hint      string `json:"hint"`
	direction string
}

// Some media need to lead the prompt and supply their own composition.
func picturePrompt(style, scene string) string {
	before, after, custom := strings.Cut(style, "{scene}")
	if !custom {
		before = ""
		after = ". " + style + ". One clear focal point just off centre, breathing room around it, quiet edges for cropping. Full bleed, natural imperfections, no synthetic gloss"
	}
	return before + scene + after + ". Still scene, no people, no faces, no hands, no writing, lettering, logos or borders."
}

func pictureDirection(id string) string {
	for _, style := range pictureStyles {
		if style.ID == id {
			return style.direction
		}
	}
	return ""
}

var pictureStyles = []PictureStyle{
	{"gouache", "Painting", "Bold painting", "Thick paint and strong colours.",
		"Full-bleed close crop inside a wet palette gouache painting of {scene}. Matte opaque colour blocks cover the entire surface, including all four corners. Broken dry-brush ochre grasses overlap broad sage and ivory shapes, with small vermilion accents. Only paint and paper texture edge to edge. Unsigned, unlettered surface"},
	{"watercolour", "Painting", "Watercolour", "Light, soft and a little runny.",
		"Plein air watercolour. Thin overlapping washes of blue grey and burnt sienna, pigment settling in the cold press grain. Leave the brightest shapes untouched"},
	{"old-master", "Painting", "Dark and candlelit", "Like an old oil painting, with deep shadows.",
		"17th-century Dutch oil painting of {scene}. An asymmetrical sweep of overlapping forms emerges from near-black umber. Candlelight picks out only a few edges. Thin brown glazes, muted reds, small broken strokes of lead white, visible brushed pigment on linen"},
	{"pastel", "Painting", "Soft chalk", "Dusty pinks and greens, with rough edges.",
		"Macro photograph of a physical oil-free soft pastel sketch on coarse grey sanded paper. Subject: {scene}. Large rough chalk strokes, dusty smears, chunky warm pink pigment pressed flat across the paper grain. Broad gestural masses merge together, paper grain breaks every contour. Loose gestural landscape in apricot, muted coral and moss green"},
	{"film", "Photography", "Warm photo", "Looks like a holiday photo in the sun.",
		"An unposed travel photograph of {scene}. From standing height in hazy afternoon sun, worn surfaces in the foreground, distant detail soft in the air. Faded warm colour print, olive shadows, pale straw highlights, fine 35 mm grain throughout, cropped edge to edge"},
	{"editorial", "Photography", "Clear photo", "Looks real, sharp and bright.",
		"High shutter speed location photograph. {scene}. One uninterrupted scene in flat overcast daylight. Focus extends across the whole image, resolving tiny scattered flecks, fine granular texture, irregular traces of movement and reflected light even in the quiet areas. Muted natural colours"},
	{"blue-hour", "Photography", "Evening photo", "Looks real, just after the sun goes down.",
		"Available light photograph of {scene} at dusk. Expose for the subject in the last warm side light, preserving midtone detail. Cool blue surroundings and open shadows"},
	{"silver", "Photography", "Black and white photo", "Like a picture from long ago.",
		"Black and white darkroom print. Raking light describes surface texture, luminous silver greys against a single mass of deep black. Quiet documentary framing, subtle film grain"},
	{"ink", "Drawing & print", "Black ink", "A few brush lines on plain paper.",
		"Brush and ink sketch on warm cream paper. Vary the pressure from a hairline to a pool of black. One diluted wash anchors the subject, leave the rest largely bare"},
	{"pencil", "Drawing & print", "Coloured pencil", "A careful drawing by hand.",
		"Observational coloured pencil drawing on flax paper. Build volume with overlapping indigo and rust hatching following the form. A faint first outline remains beside the finished one"},
	{"linocut", "Drawing & print", "Green stamp print", "Bold shapes, pressed like a stamp.",
		"Close detail from a hand pulled two-colour linocut depicting {scene}. Carved channels follow the form, uneven ink pressure leaves ivory specks within deep green ink. Crop inside the inked area on all four sides"},
	{"risograph", "Drawing & print", "Pink and blue print", "Bright, grainy and modern.",
		"Full bleed two-ink risograph detail of {scene}. Misaligned coral and cobalt layers overlap into violet. A solid coral foreground meets a coarse cobalt halftone. The image continues beyond every edge"},
	{"cut-paper", "Paper & fabric", "Cut paper", "Simple shapes, cut out and layered.",
		"A flat handmade construction-paper illustration of {scene}. Every object is a silhouette cut from coloured paper, overlapping sheets cast tiny shadows on the backing paper. Straight overhead scan"},
	{"tissue", "Paper & fabric", "Tissue paper", "See-through layers in sunny colours.",
		"Flat translucent tissue-paper illustration of {scene}. Broad overlapping coloured sheets, torn outlines and creases, yellow and pale blue layers turn green where they cross. Scan of the handmade collage"},
	{"linen", "Paper & fabric", "Stitched fabric", "Sewn from pieces of cloth.",
		"Textile illustration of {scene}, assembled entirely from irregular shapes of dyed linen sewn onto an oat-coloured linen panel. Visible seams and short running stitches follow each contour. Front-facing scan"},
	{"cyanotype", "Paper & fabric", "Blue sun print", "White shapes on deep blue.",
		"Antique cyanotype negative on coarse rag paper. White silhouettes of {scene} against very dark indigo. The paper was coated by hand with a bristle brush, leaving vertical streaks in the blue. Small uneven pinholes of white, cloudy iron stains, rubbed corners. Delicate pale veins inside the silhouettes. The whole composition is a flat blue and white contact print"},
}
