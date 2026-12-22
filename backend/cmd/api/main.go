// Command api is the Spend Tracker API server. It only wires packages together.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/config"
	apihttp "github.com/liljimmyk99/penny-pincher/backend/internal/http"
	"github.com/liljimmyk99/penny-pincher/backend/internal/importrun"
	"github.com/liljimmyk99/penny-pincher/backend/internal/logging"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// main runs the command and exits with status 1, printing the error to standard error, if it fails.
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

// run loads the configuration from the environment and dispatches on the first command-line
// argument: healthcheck, user, backup or migrate run once and return. With any other or no argument
// it starts the API server: it migrates the database, fails imports a previous process left
// running, starts the background sweeps and the backup schedule, and serves until SIGINT or
// SIGTERM. It returns nil after a clean shutdown and otherwise the error that stopped it.
func run() error {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		return healthcheck(cfg.Port)
	}
	log := logging.New(os.Stdout, cfg.LogLevel)
	// Handlers and middleware log through slog's default, so it must be the
	// redacting JSON logger too.
	slog.SetDefault(log)

	if len(os.Args) > 1 && os.Args[1] == "user" {
		return runUser(context.Background(), cfg.DBPath, os.Args[2:], os.Stdin, os.Stdout)
	}

	if len(os.Args) > 1 && os.Args[1] == "backup" {
		if len(os.Args) > 2 && os.Args[2] == "restore" {
			return runBackup(context.Background(), cfg, nil, os.Args[2:], os.Stdout)
		}
		db, err := store.Open(cfg.DBPath)
		if err != nil {
			return err
		}
		defer db.Close()
		return runBackup(context.Background(), cfg, db, os.Args[2:], os.Stdout)
	}

	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		db, err := store.Open(cfg.DBPath)
		if err != nil {
			return err
		}
		defer db.Close()
		return store.Migrate(context.Background(), db)
	}

	db, err := store.Open(cfg.DBPath)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := store.Migrate(context.Background(), db); err != nil {
		return err
	}
	authn := auth.Middleware(store.Sessions{DB: db})

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// An import still marked running belongs to a process that is gone: fail it
	// and remove what it added, before anything can start a new one.
	if n, err := (store.Imports{DB: db}).RecoverRunning(ctx); err != nil {
		return fmt.Errorf("recover running imports: %T", err)
	} else if n > 0 {
		log.Warn("failed imports left running by a previous process", "count", n)
	}
	bsvc, err := newBackupService(cfg.Backup, db, "")
	if err != nil {
		return err
	}
	deps := apihttp.Deps{Version: cfg.Version, DB: db, Data: db, Now: time.Now, Authn: authn, Limits: limits(cfg),
		ImportRunner: importrun.New(ctx, db, importrun.Options{})}
	if bsvc != nil {
		deps.Backups = bsvc // only when set: a nil *Service in the interface would not be nil
		go bsvc.RunScheduled(ctx, 15*time.Minute, log)
	} else {
		log.Warn("backups are not configured; set BACKUP_AGE_RECIPIENT and BACKUP_DIR")
	}
	go sweepSessions(ctx, store.Sessions{DB: db}, time.Hour, log)
	go sweepImports(ctx, store.Imports{DB: db}, 15*time.Minute, log)
	go sweepTemplates(ctx, store.Templates{DB: db}, 5*time.Minute, log)
	srv := &http.Server{
		Addr:    fmt.Sprintf(":%d", cfg.Port),
		Handler: apihttp.NewRouter(deps),
		// Open event streams end when the process is asked to stop.
		BaseContext:       func(net.Listener) context.Context { return ctx },
		ReadHeaderTimeout: 5 * time.Second,
		// Long enough for a 10 MB import upload on a slow link. There is no
		// WriteTimeout: the router sets write deadlines per route, so SSE
		// progress and backup downloads can stream for as long as they need.
		ReadTimeout: 2 * time.Minute,
		IdleTimeout: 2 * time.Minute,
	}
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(sctx)
	}()

	log.Info("listening", "port", cfg.Port, "version", cfg.Version)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// healthcheck probes the local /healthz; used by the container HEALTHCHECK
// because the distroless image has no wget or curl. port is the port the API listens on. It returns
// an error if the request fails, takes over 3 seconds or answers anything but 200.
func healthcheck(port int) error {
	c := http.Client{Timeout: 3 * time.Second}
	resp, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/healthz", port))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("healthz returned %d", resp.StatusCode)
	}
	return nil
}

// limits are the default rate limits with any overrides from the environment. An override in cfg
// counts only when its rate is above zero. The defaults themselves are not changed; the result is a
// copy.
func limits(cfg config.Config) *apihttp.Limits {
	l := apihttp.DefaultLimits
	if cfg.RateLimitPerIP.Rate > 0 {
		l.PerIP = cfg.RateLimitPerIP
	}
	if cfg.RateLimitPerUser.Rate > 0 {
		l.PerUser = cfg.RateLimitPerUser
	}
	if cfg.RateLimitLogin.Rate > 0 {
		l.Login = cfg.RateLimitLogin
	}
	return &l
}

// sweepImports expires imports left in review for more than 24 hours, deleting
// their checked rows. Requests also expire the caller's own imports lazily. It runs once at start
// and then once per every, until ctx is cancelled. Failures are written to log by error type only
// and retried on the next pass.
func sweepImports(ctx context.Context, imports store.Imports, every time.Duration, log *slog.Logger) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		if _, err := imports.ExpireAllStale(ctx, time.Now()); err != nil && ctx.Err() == nil {
			log.Error("import expiry failed", "err_type", fmt.Sprintf("%T", err))
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// sweepTemplates removes deleted templates whose undo window has passed, with
// their items, and expired undo records. Until then they are hidden; a restore after the window and
// before the sweep answers restore_expired. It runs once at start and then once per every, until
// ctx is cancelled. Failures are written to log by error type only.
func sweepTemplates(ctx context.Context, templates store.Templates, every time.Duration, log *slog.Logger) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		if _, err := templates.PurgeDeleted(ctx); err != nil && ctx.Err() == nil {
			log.Error("template purge failed", "err_type", fmt.Sprintf("%T", err))
		}
		if _, err := store.PurgeUndoRecords(ctx, templates.DB, time.Now()); err != nil && ctx.Err() == nil {
			log.Error("undo record purge failed", "err_type", fmt.Sprintf("%T", err))
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// sweepSessions deletes sessions past their 30-day life. Lookups already refuse
// them; this only keeps the table small. It runs once at start and then once per every, until ctx
// is cancelled. Failures are written to log by error type only.
func sweepSessions(ctx context.Context, sessions store.Sessions, every time.Duration, log *slog.Logger) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		if _, err := sessions.DeleteExpired(ctx); err != nil && ctx.Err() == nil {
			log.Error("session expiry failed", "err_type", fmt.Sprintf("%T", err))
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
