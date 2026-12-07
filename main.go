package main

import (
	"context"
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"syscall"
	"time"

	"github.com/asmadeusx/tender-compare/internal/api"
	"github.com/asmadeusx/tender-compare/internal/db"
)

//go:embed index.html css js assets examples
var webFS embed.FS

//go:embed db/schema.sql db/migrations/*.sql
var dbFS embed.FS

func main() {
	host := envOr("SVOD_HOST", "127.0.0.1")
	port := envOr("SVOD_PORT", "8787")
	dbPath := envOr("SVOD_DB", "tender.sqlite")

	database, err := db.Open(dbPath)
	if err != nil {
		log.Fatalf("[svod-go] open db: %v", err)
	}
	defer database.Close()

	schema, err := dbFS.ReadFile("db/schema.sql")
	if err != nil {
		log.Fatalf("[svod-go] read schema: %v", err)
	}
	if err := db.ApplySchema(database, string(schema)); err != nil {
		log.Fatalf("[svod-go] apply schema: %v", err)
	}
	if err := db.RunMigrations(database, dbFS, "db/migrations"); err != nil {
		log.Fatalf("[svod-go] migrations: %v", err)
	}

	staticFS, err := fs.Sub(webFS, ".")
	if err != nil {
		log.Fatalf("[svod-go] sub fs: %v", err)
	}
	h := api.New(database, staticFS)

	addr := host + ":" + port
	srv := &http.Server{Addr: addr, Handler: h.Routes()}
	go func() {
		log.Printf("[svod-go] http://%s · db: %s", addr, dbPath)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[svod-go] listen: %v", err)
		}
	}()

	time.Sleep(100 * time.Millisecond)
	openBrowser("http://" + addr)

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("[svod-go] shutting down...")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func openBrowser(url string) {
	var cmd string
	var args []string
	switch runtime.GOOS {
	case "windows":
		cmd, args = "cmd", []string{"/c", "start", url}
	case "darwin":
		cmd, args = "open", []string{url}
	default:
		cmd, args = "xdg-open", []string{url}
	}
	_ = exec.Command(cmd, args...).Start()
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
