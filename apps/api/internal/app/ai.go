package app

import (
	"log/slog"
	"time"

	"github.com/falola13/amorae/apps/api/internal/config"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

// NewAI is the AI service the API and the worker share the shape of. Their
// limits are one and the same, being counted in the database.
func NewAI(cfg config.Config, db *database.DB, m *metrics.Metrics, log *slog.Logger) *ai.Service {
	return ai.New(ai.Options{
		Registry: cfg.AI.Registry, Credentials: cfg.AI.Credentials, Only: cfg.AI.Only,
		Ledger: ai.NewPostgresLedger(db), Observer: m, Log: log, Now: time.Now,
	})
}
