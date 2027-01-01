package couples_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/falola13/amorae/apps/api/internal/modules/couples"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

// Every page reads the couple. Spending the limit that guards joining must
// never stop the app from opening.
func TestRoutes_ReadsDoNotSpendTheJoinLimit(t *testing.T) {
	mux := http.NewServeMux()
	// Stands in for auth, so no handler runs: reaching it is enough.
	reached := func(http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	}
	spent := func(http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTooManyRequests) })
	}
	r := httpx.NewRouter(mux, reached, metrics.New())
	couples.NewHandler(nil, nil).RegisterRoutes(r.With(spent), r)

	for _, tt := range []struct {
		method, path string
		want         int
	}{
		{"GET", "/couples/me", http.StatusNoContent},
		{"GET", "/couples/archived", http.StatusNoContent},
		{"POST", "/couples/join", http.StatusTooManyRequests},
		{"POST", "/couples/invite", http.StatusTooManyRequests},
		{"DELETE", "/couples/me", http.StatusTooManyRequests},
	} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(tt.method, tt.path, nil))
		if w.Code != tt.want {
			t.Errorf("%s %s = %d, want %d", tt.method, tt.path, w.Code, tt.want)
		}
	}
}
