package main

import (
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
)

//go:embed index.html css js assets examples
var webFS embed.FS

//go:embed db/schema.sql db/migrations/*.sql
var migrationsFS embed.FS

func main() {
	host := envOr("SVOD_HOST", "127.0.0.1")
	port := envOr("SVOD_PORT", "8787")
	dbPath := envOr("SVOD_DB", filepath.Join(".", "db", "tender.sqlite"))

	db, err := openDB(dbPath)
	if err != nil {
		log.Fatalf("open db: %v", err)
	}
	defer db.Close()

	if err := runMigrations(db); err != nil {
		log.Fatalf("migrations: %v", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		row := db.QueryRow("SELECT value FROM meta WHERE key = 'schema_version'")
		var version string
		if err := row.Scan(&version); err != nil {
			version = "0"
		}
		fmt.Fprintf(w, `{"ok":true,"schema_version":%s}`, version)
	})

	staticFS, err := fs.Sub(webFS, ".")
	if err != nil {
		log.Fatalf("sub fs: %v", err)
	}
	fileServer := http.FileServer(http.FS(staticFS))
	mux.Handle("/", fileServer)

	addr := host + ":" + port
	srv := &http.Server{Addr: addr, Handler: mux}

	go func() {
		log.Printf("[svod-go] http://%s · db: %s", addr, dbPath)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("listen: %v", err)
		}
	}()

	time.Sleep(100 * time.Millisecond)
	openBrowser(fmt.Sprintf("http://%s", addr))

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("[svod-go] shutting down...")
	srv.Close()
}

func openDB(path string) (*sql.DB, error) {
	dir := filepath.Dir(path)
	if dir != "." && dir != ":memory:" {
		if err := os.MkdirAll(dir, 0755); err != nil {
			return nil, err
		}
	}
	db, err := sql.Open("sqlite", path+"?_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)")
	if err != nil {
		return nil, err
	}
	if _, err := db.Exec(string(mustRead("db/schema.sql"))); err != nil {
		db.Close()
		return nil, fmt.Errorf("schema: %w", err)
	}
	return db, nil
}

func runMigrations(db *sql.DB) error {
	row := db.QueryRow("SELECT value FROM meta WHERE key = 'schema_version'")
	var current string
	if err := row.Scan(&current); err != nil {
		current = "1"
	}
	currentInt := atoi(current)

	files, err := fs.ReadDir(migrationsFS, "db/migrations")
	if err != nil {
		return nil // no migrations dir
	}
	for _, f := range files {
		if f.IsDir() || !strings.HasSuffix(f.Name(), ".sql") {
			continue
		}
		n := atoi(strings.Split(f.Name(), "_")[0])
		if n <= currentInt {
			continue
		}
		sqlBytes, err := fs.ReadFile(migrationsFS, "db/migrations/"+f.Name())
		if err != nil {
			return err
		}
		stmts := splitStatements(string(sqlBytes))
		tx, err := db.Begin()
		if err != nil {
			return err
		}
		for _, stmt := range stmts {
			if _, err := tx.Exec(stmt); err != nil {
				tx.Rollback()
				return fmt.Errorf("migration %s: %w", f.Name(), err)
			}
		}
		if _, err := tx.Exec(`INSERT INTO meta(key, value) VALUES ('schema_version', ?)
		                      ON CONFLICT(key) DO UPDATE SET value = excluded.value`, n); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
		log.Printf("[svod-go] migration applied: %s", f.Name())
	}
	return nil
}

func splitStatements(sql string) []string {
	lines := strings.Split(sql, "\n")
	var cleaned []string
	for _, line := range lines {
		if !strings.HasPrefix(strings.TrimSpace(line), "--") {
			cleaned = append(cleaned, line)
		}
	}
	parts := strings.Split(strings.Join(cleaned, "\n"), ";")
	var stmts []string
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p != "" {
			stmts = append(stmts, p)
		}
	}
	return stmts
}

func openBrowser(url string) {
	var cmd string
	var args []string
	switch runtime.GOOS {
	case "windows":
		cmd = "cmd"
		args = []string{"/c", "start", url}
	case "darwin":
		cmd = "open"
		args = []string{url}
	default:
		cmd = "xdg-open"
		args = []string{url}
	}
	exec.Command(cmd, args...).Start()
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func mustRead(path string) []byte {
	b, err := fs.ReadFile(migrationsFS, path)
	if err != nil {
		log.Fatalf("read %s: %v", path, err)
	}
	return b
}

func atoi(s string) int {
	var n int
	fmt.Sscanf(s, "%d", &n)
	return n
}
