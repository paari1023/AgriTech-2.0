package server

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/database"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

// Module is the registration contract implemented by every Go module.
// A module registers only the routes it actually implements.
type Module interface {
	Register(*http.ServeMux)
}

func New(cfg config.Config, db *database.Pool, identity *identityhttp.Handler, logger *slog.Logger, modules ...Module) *http.Server {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := db.PingContext(ctx); err != nil {
			httpx.Error(w, http.StatusServiceUnavailable, "Required dependencies are unavailable.")
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ready"})
	})
	for _, module := range modules {
		if module != nil {
			module.Register(mux)
		}
	}
	registerDocs(mux, cfg)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		httpx.Error(w, http.StatusServiceUnavailable, "This module API has not yet been implemented in the Go backend.")
	})
	frontend := FrontendDir()
	mux.Handle("GET /dashboard", identity.RequirePage(servePage(frontend, "dashboard.html")))
	mux.Handle("GET /dashboard.html", identity.RequirePage(servePage(frontend, "dashboard.html")))
	mux.Handle("/", staticHandler(frontend))
	root := cors(cfg, mux)
	root = middleware.Logging(logger, root)
	root = middleware.Recover(logger, root)
	root = middleware.SecurityHeadersForProject(cfg.FirebaseProjectID, root)
	root = middleware.RequestID(root)
	writeTimeout := cfg.RequestTimeout
	if writeTimeout < 25*time.Second {
		writeTimeout = 25 * time.Second
	}
	return &http.Server{
		Addr:              cfg.APIHost + ":" + cfg.APIPort,
		Handler:           root,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       cfg.RequestTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
}

func cors(cfg config.Config, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && origin == cfg.AppOrigin {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Request-ID")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			if origin != cfg.AppOrigin {
				httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
