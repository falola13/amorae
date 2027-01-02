// Package app is the composition root: the only place that constructs a
// concrete repository, service or handler and wires them together. Every
// other package depends on an interface it declares itself; only here does
// a concrete type get handed to one of those interfaces.
package app

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/falola13/amorae/apps/api/internal/config"
	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/modules/appreciation"
	"github.com/falola13/amorae/apps/api/internal/modules/assist"
	"github.com/falola13/amorae/apps/api/internal/modules/auth"
	"github.com/falola13/amorae/apps/api/internal/modules/birthday"
	"github.com/falola13/amorae/apps/api/internal/modules/challenges"
	"github.com/falola13/amorae/apps/api/internal/modules/couples"
	"github.com/falola13/amorae/apps/api/internal/modules/events"
	"github.com/falola13/amorae/apps/api/internal/modules/export"
	"github.com/falola13/amorae/apps/api/internal/modules/goals"
	"github.com/falola13/amorae/apps/api/internal/modules/health"
	"github.com/falola13/amorae/apps/api/internal/modules/journal"
	"github.com/falola13/amorae/apps/api/internal/modules/memories"
	"github.com/falola13/amorae/apps/api/internal/modules/milestones"
	"github.com/falola13/amorae/apps/api/internal/modules/newyear"
	"github.com/falola13/amorae/apps/api/internal/modules/notifications"
	"github.com/falola13/amorae/apps/api/internal/modules/prayers"
	"github.com/falola13/amorae/apps/api/internal/modules/questions"
	"github.com/falola13/amorae/apps/api/internal/modules/studio"
	"github.com/falola13/amorae/apps/api/internal/modules/themes"
	"github.com/falola13/amorae/apps/api/internal/modules/timeline"
	"github.com/falola13/amorae/apps/api/internal/modules/user"
	"github.com/falola13/amorae/apps/api/internal/modules/yearbook"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/idempotency"
	"github.com/falola13/amorae/apps/api/internal/platform/mailer"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
	"github.com/falola13/amorae/apps/api/internal/platform/middleware"
	"github.com/falola13/amorae/apps/api/internal/platform/photos"
	"github.com/falola13/amorae/apps/api/internal/platform/push"
	"github.com/falola13/amorae/apps/api/internal/platform/ratelimit"
	"github.com/falola13/amorae/apps/api/internal/platform/server"
)

type App struct {
	db            *database.DB
	server        *server.Server
	metricsServer *server.Server
	purger        *couples.Purger
	log           *slog.Logger
}

func New(ctx context.Context, cfg config.Config, log *slog.Logger) (*App, error) {
	db, err := database.Connect(ctx, cfg.DatabaseURL, cfg.DBMaxConns)
	if err != nil {
		return nil, fmt.Errorf("connecting to database: %w", err)
	}

	// --- Mailer ---
	// No API key: mail is logged, not sent — that log line contains reset
	// links, so config.Load refuses to start production without a key.
	var mail auth.Mailer = mailer.NewLog(log)
	if cfg.RESEND_API_KEY != "" {
		mail = mailer.NewResend(cfg.RESEND_API_KEY, cfg.DefaultFrom)
	}

	// --- repositories ---
	// One postgres type backs two consumer-declared interfaces (see the ISP
	// note on auth.UserRepository).
	userRepo := user.NewPostgresRepository(db)
	sessionRepo := auth.NewPostgresSessionRepository(db)
	resetRepo := auth.NewPostgresPasswordResetRepository(db)
	consentRepo := auth.NewPostgresConsentRepository(db)
	hasher := auth.NewBcryptHasher(cfg.BCryptCost)

	// Product counters (services) and HTTP metrics (router) share this registry.
	m := metrics.New()

	// One Cloudinary account backs memories', profiles' and birthdays' photos;
	// nil when it isn't configured, so photo endpoints say so and the rest of
	// the app still works (FR-MEM-003, Q-06). Built once, handed to each
	// module's own interface below.
	photoStore := photos.New(cfg.CloudinaryCloudName, cfg.CloudinaryAPIKey, cfg.CloudinaryAPISecret)
	var memoryPictures memories.Photos
	var userPictures user.Photos
	var birthdayPictures birthday.Pictures
	var yearPictures yearbook.Pictures
	if photoStore != nil {
		memoryPictures = photoStore
		userPictures = photoStore
		birthdayPictures = photoStore
		yearPictures = photoStore
	} else {
		log.Info("no Cloudinary credentials: memories, profiles and birthdays will have no photos")
	}

	// --- services ---
	// Truncated to match Postgres's microsecond precision, so a timestamp
	// returned on write equals the one returned on later reads.
	now := func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }

	// Everything that asks a model asks through this: it decides who answers,
	// keeps to the free allowances, and keeps private words from any provider
	// that learns from them.
	aiService := NewAI(cfg, db, m, log)
	userSvc := user.NewService(userRepo, userPictures, now)

	// In-memory rate limits, per process (swap for a Redis-backed limiter behind
	// the same Allow(key) interface when scaling out).
	//   loginAttempts:  per account, stops password guessing across IPs.
	//   authRequests:   per client IP across /auth/*, caps bcrypt load and enumeration.
	//   joinAttempts:   per person, stops invite-code guessing (Q-08).
	//   coupleRequests: per client IP across changes to /couples/*.
	//   coupleReads:    per client IP for reading them, which every page does.
	loginAttempts := ratelimit.New(10, 15*time.Minute, time.Now)
	authRequests := ratelimit.New(20, time.Minute, time.Now)
	joinAttempts := ratelimit.New(10, 15*time.Minute, time.Now)
	coupleRequests := ratelimit.New(60, time.Minute, time.Now)
	coupleReads := ratelimit.New(600, time.Minute, time.Now)

	couplesRepo := couples.NewPostgresRepository(db)
	couplesSvc := couples.NewService(couplesRepo, now, joinAttempts, m)

	notificationsRepo := notifications.NewPostgresRepository(db)
	// One sender for both ways a notification leaves: the tick, and a nudge
	// a partner sends by hand.
	var pushSender push.Sender = push.NewLog(log)
	if cfg.VAPIDPrivateKey != "" {
		pushSender = push.NewWebPush(cfg.VAPIDPublicKey, cfg.VAPIDPrivateKey, cfg.VAPIDSubject)
	} else {
		log.Warn("no VAPID keys: notifications will be logged, not sent")
	}
	notificationsSvc := notifications.NewService(notificationsRepo, pushSender, log, now)

	// One worker, built once: the cron endpoint below drives it on a
	// schedule, and every write path that can produce a partner-facing
	// notification pokes the same instance to run a pass sooner, through
	// the small Poker interface each of those modules declares for itself.
	notificationsWorker := notifications.NewWorker(notificationsRepo, pushSender, now, log)

	togetherCouples := prayersCouples{couples: couplesSvc}

	prayersRepo := prayers.NewPostgresRepository(db)
	prayersSvc := prayers.NewService(prayersRepo, togetherCouples, now, notificationsWorker)

	eventsRepo := events.NewPostgresRepository(db)
	eventsSvc := events.NewService(eventsRepo, togetherCouples, now, notificationsWorker)

	goalsRepo := goals.NewPostgresRepository(db)
	goalsSvc := goals.NewService(goalsRepo, togetherCouples, now, notificationsWorker)

	challengesRepo := challenges.NewPostgresRepository(db)
	challengesSvc := challenges.NewService(challengesRepo, togetherCouples, now, notificationsWorker)

	// What reads the words of both needs a yes from both.
	sharedAI := assist.NewShared(togetherCouples, assist.NewPostgresSharedConsents(db), aiService.SentTo(ai.Structured), now)

	// Challenge ideas: asked for both on demand and now and then on the
	// worker's pass (a chore, so the cron tick drives it too).
	ideaModel := challenges.IdeaModel(aiService.Writer(ai.Structured, ai.Private), cfg.AppEnv, log)
	ideas := challenges.NewIdeas(challengesRepo, togetherCouples, ideaModel, sharedAI.Allowed, now, notificationsWorker, log, nil)
	if ideaModel != nil {
		notificationsWorker.AddChore(ideas)
	}

	milestonesRepo := milestones.NewPostgresRepository(db)
	milestonesSvc := milestones.NewService(milestonesRepo, togetherCouples, now)

	memoriesRepo := memories.NewPostgresRepository(db)
	memoriesSvc := memories.NewService(memoriesRepo, togetherCouples, memoryPictures, now)

	// History as the couple's story: read-only, across every module's tables.
	timelineSvc := timeline.NewService(timeline.NewPostgresRepository(db), togetherCouples, memoryPictures, now)

	journalRepo := journal.NewPostgresRepository(db)
	journalSvc := journal.NewService(journalRepo, togetherCouples, now, notificationsWorker)

	appreciationRepo := appreciation.NewPostgresRepository(db)
	appreciationSvc := appreciation.NewService(appreciationRepo, togetherCouples, now, notificationsWorker)

	// The anniversary as a day of its own: letters sealed until it, and the year before it.
	anniversarySvc := anniversary.NewService(anniversary.NewPostgresRepository(db), togetherCouples, now, notificationsWorker)

	// Each partner's birthday: a sealed letter from the other, and the year before it.
	birthdaySvc := birthday.NewService(birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db), togetherCouples, birthdayPictures, now)

	// The daily question: answered in private, sealed until both have, and
	// with it the guess at what the other will say. The judge that reads
	// those guesses is the one thing here that talks to a model, so it stays
	// nil unless a provider is set up.
	var judge questions.Judge
	if w := aiService.Writer(ai.Structured, ai.Private); w != nil {
		judge = questions.NewReader(w)
	}
	questionsSvc := questions.NewService(questions.NewPostgresRepository(db), togetherCouples, now, notificationsWorker, judge, sharedAI.Allowed, log)

	// Studio: what one partner makes for the other, opened when they chose. The
	// reader gets a store of its own that can only see what is due.
	studioRegistry, err := studio.NewRegistry()
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("building the studio registry: %w", err)
	}
	studioSpaces := studioCouples{couples: couplesSvc}
	studioRepo := studio.NewPostgresRepository(db, studioRegistry)
	studioPictures := StudioStorage(photoStore)
	studioSvc := studio.NewService(studioRepo, studioSpaces, studioEvents{events: eventsSvc, couples: studioSpaces}, db,
		studioRegistry, now, studio.Options{Editing: cfg.StudioEnabled, Storage: studioPictures, Metrics: m, Log: log})
	studioReader := studio.NewReader(studio.NewPostgresReader(db, studioRegistry), studioSpaces, studioRegistry, now)
	notificationsWorker.AddChore(studio.NewCleanup(studioRepo, studioPictures, m))

	// Leaving a couple freezes it; this deletes it once the retention window
	// for both partners to read/export has passed (FR-PAIR-008).
	purger := couples.NewPurger(couplesRepo, now, log)

	// *database.DB satisfies auth.TxRunner directly (matching InTx signature) — no adapter needed.
	// DeletingRepository wraps userRepo so that deleting an account also
	// destroys the person's profile photo at Cloudinary — best-effort, so a
	// Cloudinary hiccup never blocks deleting the account itself.
	authUserRepo := user.NewDeletingRepository(userRepo, userPictures, log)
	authSvc, err := auth.NewService(authUserRepo, sessionRepo, hasher, db, cfg.SessionTTL, now, auth.NewToken, loginAttempts, auth.Options{
		Resets:   resetRepo,
		Mailer:   mail,
		AppURL:   cfg.AppURL,
		Consents: consentRepo,
		Policies: auth.PolicyVersions{Terms: cfg.TermsVersion, Privacy: cfg.PrivacyVersion, Faith: cfg.FaithVersion},
		Events:   m,
	})
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("building auth service: %w", err)
	}

	// --- handlers ---
	healthHandler := health.NewHandler(db)
	userHandler := user.NewHandler(userSvc)
	authHandler := auth.NewHandler(authSvc)
	couplesHandler := couples.NewHandler(couplesSvc, userSvc)
	exportHandler := export.NewHandler(userSvc, couplesSvc, consentRepo, studio.NewExporter(db), now)
	prayerSuggestions := prayers.NewSuggestions(prayersRepo, togetherCouples,
		prayers.SuggestionModel(aiService.Writer(ai.Structured, ai.Private), cfg.AppEnv, log), sharedAI.Allowed, now, log)
	prayersHandler := prayers.NewHandler(prayersSvc).WithSuggestions(prayerSuggestions)
	notificationsHandler := notifications.NewHandler(notificationsSvc)

	// One pass of the worker, on request, for deployments with nowhere to run
	// a long-lived process (docs/DEPLOYMENT.md). nil unless TICK_SECRET is
	// set. Shares notificationsWorker with every module's Poke() calls, so a
	// cron tick and a poked pass can never run at once (Worker.TryTick).
	var tickHandler *notifications.TickHandler
	if cfg.TickSecret != "" {
		tickHandler = notifications.NewTickHandler(notificationsWorker, cfg.TickSecret, log)
	}
	eventsHandler := events.NewHandler(eventsSvc)
	goalsHandler := goals.NewHandler(goalsSvc)
	challengesHandler := challenges.NewHandler(challengesSvc, togetherCouples).WithIdeas(ideas)
	milestonesHandler := milestones.NewHandler(milestonesSvc)
	memoriesHandler := memories.NewHandler(memoriesSvc)
	journalHandler := journal.NewHandler(journalSvc)
	appreciationHandler := appreciation.NewHandler(appreciationSvc)
	anniversaryHandler := anniversary.NewHandler(anniversarySvc)
	birthdayHandler := birthday.NewHandler(birthdaySvc)
	// Our year: the calendar year in their own words. The model, when there is
	// one, only chooses which of their lines to show; without it plain rules do.
	yearbookHandler := yearbook.NewHandler(yearbook.NewService(yearbook.NewPostgresRepository(db), togetherCouples,
		yearPictures, yearbook.PickerModel(aiService.Writer(ai.Structured, ai.Private)), sharedAI.Allowed, now, log))
	// A letter each for the new year, sealed until 1 January.
	newYearHandler := newyear.NewHandler(newyear.NewService(newyear.NewPostgresRepository(db), togetherCouples, now, notificationsWorker))
	// Our Season: the year's theme, and what the two of them write under it.
	themesHandler := themes.NewHandler(themes.NewService(themes.NewPostgresRepository(db), togetherCouples, now))
	studioHandler := studio.NewHandler(studioSvc, studioReader, now)
	// Help with a surprise or a plan: one line to a filled-in form, a first
	// draft of some words, a picture to go with them.
	assistHandler := assist.NewHandler(assist.NewService(assistPeople{couples: couplesSvc, users: userSvc}, assist.NewPostgresAllowance(db),
		assist.NewPostgresConsents(db), assistHelpers(cfg, aiService, log), assistOptions(studioRegistry), now, log), sharedAI)
	questionsHandler := questions.NewHandler(questionsSvc)
	timelineHandler := timeline.NewHandler(timelineSvc)

	// --- HTTP ---
	mux := http.NewServeMux()
	requireAuth := auth.RequireAuth(authSvc)
	router := httpx.NewRouter(mux, requireAuth, m)

	healthHandler.RegisterRoutes(router)
	if tickHandler != nil {
		tickHandler.RegisterRoutes(router)
	}

	// Routes are versioned here, once; handlers register "/auth/login" etc.
	// without knowing which version they're mounted on.
	//
	// WithAuthed, not With: idempotency keys are scoped to the person holding
	// them, so the middleware has to run after authentication or it sees an
	// empty context and quietly does nothing. It also no-ops on reads and on
	// requests without the header, so carrying it on every authed route costs
	// nothing, and a new endpoint is covered without anybody remembering to.
	//
	// InvalidateOnWrite sits inside it: any successful change then makes the
	// next cron tick run a worker pass rather than skip as "nothing due".
	idempotent := middleware.Idempotent(idempotency.NewPostgresStore(db), time.Now, log)
	invalidate := notifications.InvalidateOnWrite(notificationsWorker)
	v1 := router.Version(httpx.V1).WithAuthed(idempotent, invalidate)
	userHandler.RegisterRoutes(v1)
	authHandler.RegisterRoutes(v1.With(middleware.RateLimit(authRequests, "auth")))
	couplesHandler.RegisterRoutes(
		v1.With(middleware.RateLimit(coupleRequests, "couples")),
		v1.With(middleware.RateLimit(coupleReads, "couples-read")))
	exportHandler.RegisterRoutes(v1)
	prayersHandler.RegisterRoutes(v1)
	notificationsHandler.RegisterRoutes(v1)
	eventsHandler.RegisterRoutes(v1)
	goalsHandler.RegisterRoutes(v1)
	challengesHandler.RegisterRoutes(v1)
	milestonesHandler.RegisterRoutes(v1)
	memoriesHandler.RegisterRoutes(v1)
	journalHandler.RegisterRoutes(v1)
	appreciationHandler.RegisterRoutes(v1)
	anniversaryHandler.RegisterRoutes(v1)
	birthdayHandler.RegisterRoutes(v1)
	yearbookHandler.RegisterRoutes(v1)
	newYearHandler.RegisterRoutes(v1)
	themesHandler.RegisterRoutes(v1)
	// Studio's stored replies hold private drafts, so membership is checked
	// before one can be replayed; an upload's signature is never stored at all.
	studioHandler.RegisterRoutes(
		router.Version(httpx.V1).WithAuthed(studioHandler.Member, idempotent, invalidate),
		router.Version(httpx.V1).WithAuthed(studioHandler.Member, invalidate),
	)
	// Not idempotent: a stored reply would keep a copy of what was suggested.
	assistHandler.RegisterRoutes(router.Version(httpx.V1))
	questionsHandler.RegisterRoutes(v1)
	timelineHandler.RegisterRoutes(v1)

	// Order matters: RequestID first so panics/logs get the id; ClientIP
	// before any rate limiter reads it; Recover inside Logging so its 500
	// still gets an access-log line.
	handler := middleware.Chain(mux,
		middleware.RequestID(log),
		middleware.ClientIP(cfg.BFFSecret),
		middleware.Logging,
		middleware.Recover,
	)

	srv := server.New(cfg.HTTPAddr, handler, cfg.ShutdownTimeout, log)

	// /metrics gets its own listener so it's never reachable via the public API port.
	metricsMux := http.NewServeMux()
	metricsMux.Handle("GET /metrics", m.Handler())
	metricsSrv := server.New(cfg.MetricsAddr, metricsMux, cfg.ShutdownTimeout, log)

	return &App{db: db, server: srv, metricsServer: metricsSrv, purger: purger, log: log}, nil
}

// Run serves the API and metrics listener until ctx is canceled or either
// fails; a failure in one shuts the other down too.
func (a *App) Run(ctx context.Context) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	errs := make(chan error, 2)
	go func() { errs <- a.server.Run(ctx) }()
	go func() { errs <- a.metricsServer.Run(ctx) }()

	// Not in errs: the purger must not bring the API down; failures are logged and retried.
	go func() { _ = a.purger.Run(ctx) }()

	err := <-errs
	cancel()
	if other := <-errs; err == nil {
		err = other
	}
	return err
}

// Close releases resources Run doesn't own (the database pool). Runs after
// Run returns, once in-flight requests are done using the pool.
func (a *App) Close() {
	a.log.Info("closing database connection pool")
	a.db.Close()
}
