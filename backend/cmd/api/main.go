package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics"
	"github.com/paari1023/AgriTech/backend/internal/modules/market"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
	"github.com/paari1023/AgriTech/backend/internal/shared/server"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	cfg, err := config.Load()
	if err != nil {
		logger.Error("configuration invalid", "error", err)
		os.Exit(1)
	}
	if err := cfg.ValidateBackend(); err != nil {
		logger.Error("backend configuration incomplete", "error", err)
		os.Exit(1)
	}
	startup, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	db, err := database.Open(startup, cfg.DatabaseURL, cfg.DatabaseCACert)
	cancel()
	if err != nil {
		logger.Error("database startup failed", "error", err)
		os.Exit(1)
	}
	defer db.Close()

	identityModule, err := identity.NewModule(cfg, db, logger)
	if err != nil {
		logger.Error("identity module configuration failed", "error", err)
		os.Exit(1)
	}
	sharedDependencies := moduledeps.Dependencies{
		Database:                 db,
		Identity:                 identityModule.HTTP,
		Logger:                   logger,
		AppOrigin:                cfg.AppOrigin,
		Actors:                   identityModule.Actors,
		SupabaseURL:              cfg.SupabaseURL,
		SupabaseSecretKey:        cfg.SupabaseSecretKey,
		GoogleMapsServerKey:      cfg.GoogleMapsServerKey,
		LogisticsDocumentsBucket: cfg.LogisticsDocumentsBucket,
	}
	if cfg.GoogleMapsServerKey == "" {
		logger.Info("google maps server integration is disabled (GOOGLE_MAPS_SERVER_KEY is empty)")
	}

	croplandModule := cropland.NewModule(sharedDependencies)
	marketModule := market.NewModule(sharedDependencies)
	paymentModule := payment.NewModule(sharedDependencies)
	sharedDependencies.Cropland = croplandModule
	sharedDependencies.MarketPrices = marketModule
	sharedDependencies.PaymentLedger = paymentModule
	governanceModule := governance.NewModule(sharedDependencies)
	marketModule.SetAuditRecorder(governanceModule)

	httpServer := server.New(cfg, db, identityModule.HTTP, logger,
		identityModule,
		croplandModule,
		marketModule,
		logistics.NewModule(sharedDependencies),
		inventory.NewModule(sharedDependencies),
		governanceModule,
		paymentModule,
	)
	serverErrors := make(chan error, 1)
	go func() {
		logger.Info("api server starting", "address", httpServer.Addr)
		serverErrors <- httpServer.ListenAndServe()
	}()

	signals, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	select {
	case err := <-serverErrors:
		if !errors.Is(err, http.ErrServerClosed) {
			logger.Error("api server stopped unexpectedly", "error", err)
			os.Exit(1)
		}
	case <-signals.Done():
		ctx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
		defer cancel()
		if err := httpServer.Shutdown(ctx); err != nil {
			logger.Error("graceful shutdown failed", "error", err)
			_ = httpServer.Close()
		}
	}
}
