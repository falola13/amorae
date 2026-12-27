package birthday

import (
	"net/http"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

type keptDTO struct {
	Birthday string     `json:"birthday"`
	Turning  *int       `json:"turning"`
	Letter   *letterDTO `json:"letter"`
	Opened   []itemDTO  `json:"opened"`
	Photos   []photoDTO `json:"photos"`
	Wished   bool       `json:"wished"`
}

type keptBirthdaysDTO struct {
	Mine    []keptDTO `json:"mine"`
	Partner []keptDTO `json:"partner"`
}

func (h *Handler) toKeptDTOs(all []Kept) []keptDTO {
	out := make([]keptDTO, 0, len(all))
	for _, k := range all {
		dto := keptDTO{
			Birthday: k.Birthday.Format(time.DateOnly),
			Turning:  k.Turning,
			Opened:   toItemDTOs(k.Opened),
			Photos:   h.toPhotoDTOs(k.Photos),
			Wished:   k.Wished,
		}
		if k.Letter != nil {
			l := toLetterDTO(*k.Letter)
			dto.Letter = &l
		}
		out = append(out, dto)
	}
	return out
}

func (h *Handler) kept(w http.ResponseWriter, r *http.Request) {
	userID, ok := caller(w, r)
	if !ok {
		return
	}
	k, err := h.svc.Kept(r.Context(), userID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Data(w, http.StatusOK, keptBirthdaysDTO{Mine: h.toKeptDTOs(k.Mine), Partner: h.toKeptDTOs(k.Partner)})
}
