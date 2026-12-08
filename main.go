package main

import (
	"bufio"
	"context"
	"embed"
	"fmt"
	"io"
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

	"github.com/asmadeusx/tender-compare/internal/api"
	"github.com/asmadeusx/tender-compare/internal/console"
	"github.com/asmadeusx/tender-compare/internal/db"
	"github.com/asmadeusx/tender-compare/internal/gui"
)

//go:embed index.html css js assets examples
var webFS embed.FS

//go:embed db/schema.sql db/migrations/*.sql
var dbFS embed.FS

func main() {
	// Режим: GUI по умолчанию; консоль если SVOD_NOGUI=1 или нет дисплея.
	consoleMode := os.Getenv("SVOD_NOGUI") == "1" || !guiAvailable()
	if consoleMode {
		console.Ensure()
	}
	logFile, logPath := openLogFile()
	setupLog(consoleMode, logFile)
	if logFile != nil {
		defer logFile.Close()
		log.Printf("[svod-go] log file: %s", logPath)
	}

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

	sv, _ := db.SchemaVersion(database)
	iconPNG, _ := webFS.ReadFile("assets/icon.png")

	if !consoleMode {
		gui.Run(gui.Config{
			URL:       "http://" + addr,
			DBPath:    dbPath,
			SchemaVer: sv,
			OnOpen:    func() { openBrowser("http://" + addr) },
			IconPNG:   iconPNG,
		})
		log.Println("[svod-go] GUI closed, shutting down")
		shutdown(srv)
		return
	}

	// --- консольная панель (fallback / headless) ---
	printBanner(addr, dbPath)
	quit := make(chan bool, 1)
	go func() { controlPanel(addr, quit) }()
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	select {
	case <-quit:
		log.Println("[svod-go] user requested shutdown")
	case <-sig:
		log.Println("[svod-go] signal received")
	}
	shutdown(srv)
}

// guiAvailable: есть ли десктоп-сессия. Linux требует X11/Wayland;
// Windows/macOS считаем что есть.
func guiAvailable() bool {
	if runtime.GOOS == "linux" {
		return os.Getenv("DISPLAY") != "" || os.Getenv("WAYLAND_DISPLAY") != ""
	}
	return true
}

// openLogFile: tender-compare.log рядом с exe; если место не writable — temp.
func openLogFile() (*os.File, string) {
	dir := "."
	if exe, err := os.Executable(); err == nil {
		dir = filepath.Dir(exe)
	}
	path := filepath.Join(dir, "tender-compare.log")
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		path = filepath.Join(os.TempDir(), "tender-compare.log")
		f, err = os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
		if err != nil {
			return nil, ""
		}
	}
	return f, path
}

// setupLog: файл всегда; в консольном режиме дополнительно stderr;
// в GUI-режиме без файла — discard.
func setupLog(consoleMode bool, f *os.File) {
	var w io.Writer
	if f != nil {
		w = f
	}
	if consoleMode {
		if w != nil {
			w = io.MultiWriter(f, os.Stderr)
		} else {
			w = os.Stderr
		}
	} else if w == nil {
		w = io.Discard
	}
	log.SetOutput(w)
}

func shutdown(srv *http.Server) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func printBanner(addr, dbPath string) {
	fmt.Println()
	fmt.Println("+==========================================================+")
	fmt.Println("|  Tender Compare is running                               |")
	fmt.Println("+----------------------------------------------------------+")
	fmt.Printf("|  URL:      http://%-39s|\n", addr)
	fmt.Printf("|  Database: %-46s|\n", dbPath)
	fmt.Println("+----------------------------------------------------------+")
	fmt.Println("|  [B] Open in browser                                     |")
	fmt.Println("|  [Q] Quit application                                    |")
	fmt.Println("+==========================================================+")
	fmt.Println()
}

func controlPanel(addr string, quit chan<- bool) {
	scanner := bufio.NewScanner(os.Stdin)
	for {
		fmt.Print("> ")
		if !scanner.Scan() {
			quit <- true
			return
		}
		line := strings.TrimSpace(strings.ToUpper(scanner.Text()))
		switch line {
		case "B":
			openBrowser("http://" + addr)
			fmt.Println("Browser opened: http://" + addr)
		case "Q", "":
			quit <- true
			return
		default:
			fmt.Println("Unknown command. [B] = browser, [Q] = quit.")
		}
	}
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
