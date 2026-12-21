package middleware

import (
	"net/http"

	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

func RequireSameOrigin(expected string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if expected == "" || r.Header.Get("Origin") != expected {
			httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
			return
		}
		next.ServeHTTP(w, r)
	})
}
