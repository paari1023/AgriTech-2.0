package server

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

// FrontendDir finds the repository's frontend directory from the current
// working directory or the executable location. It prefers frontend/dist when
// npm run build has produced it and falls back to the source directory.
func FrontendDir() string {
	starts := []string{}
	if cwd, err := os.Getwd(); err == nil {
		starts = append(starts, cwd)
	}
	if executable, err := os.Executable(); err == nil {
		starts = append(starts, filepath.Dir(executable))
	}
	for _, start := range starts {
		dir := start
		for i := 0; i < 8; i++ {
			built := filepath.Join(dir, "frontend", "dist")
			if _, err := os.Stat(filepath.Join(built, "index.html")); err == nil {
				return built
			}
			source := filepath.Join(dir, "frontend")
			if _, err := os.Stat(filepath.Join(source, "index.html")); err == nil {
				return source
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	return filepath.Join("frontend", "dist")
}

func staticHandler(dir string) http.Handler {
	rootFiles := map[string]bool{"/index.html": true, "/auth.html": true}
	if entries, err := os.ReadDir(dir); err == nil {
		for _, entry := range entries {
			if entry.IsDir() {
				continue
			}
			extension := strings.ToLower(filepath.Ext(entry.Name()))
			if extension == ".js" || extension == ".css" {
				rootFiles["/"+entry.Name()] = true
			}
		}
	}
	assetsDir := filepath.Join(dir, "assets")

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			httpx.Error(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		path := r.URL.Path
		switch path {
		case "/", "/index.html":
			serveFrontendFile(w, r, filepath.Join(dir, "index.html"))
			return
		case "/login", "/register", "/auth.html":
			serveFrontendFile(w, r, filepath.Join(dir, "auth.html"))
			return
		}
		if strings.HasPrefix(path, "/assets/") {
			name := filepath.Clean(strings.TrimPrefix(path, "/assets/"))
			if name == "." || name == ".." || strings.HasPrefix(name, ".."+string(os.PathSeparator)) {
				httpx.Error(w, http.StatusNotFound, "Not found.")
				return
			}
			serveFrontendFile(w, r, filepath.Join(assetsDir, name))
			return
		}
		if rootFiles[path] {
			serveFrontendFile(w, r, filepath.Join(dir, strings.TrimPrefix(path, "/")))
			return
		}
		httpx.Error(w, http.StatusNotFound, "Not found.")
	})
}

func servePage(dir, name string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			httpx.Error(w, http.StatusMethodNotAllowed, "Method not allowed.")
			return
		}
		serveFrontendFile(w, r, filepath.Join(dir, name))
	})
}

func serveFrontendFile(w http.ResponseWriter, r *http.Request, file string) {
	info, err := os.Stat(file)
	if err != nil {
		httpx.Error(w, http.StatusServiceUnavailable, "Frontend assets are unavailable. Run npm run build in frontend/.")
		return
	}
	opened, err := os.Open(file)
	if err != nil {
		httpx.Error(w, http.StatusServiceUnavailable, "Frontend assets are unavailable. Run npm run build in frontend/.")
		return
	}
	defer opened.Close()
	http.ServeContent(w, r, filepath.Base(file), info.ModTime(), opened)
}
