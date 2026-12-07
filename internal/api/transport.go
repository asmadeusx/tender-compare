package api

// Транспорт (бэкап/экспорт/импорт) и сброс — паритет с server.js v1.2.

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	
	"github.com/asmadeusx/tender-compare/internal/db"

	"strings"
	"bytes"
	"time"
)

var (
	errBadFormat      = errors.New("unknown format")
	errInvalidState   = errors.New("invalid state")
	errInvalidProduct = errors.New("invalid product")
)

// --- конверт транспорта ---

type envProduct struct {
	ID     string               `json:"id"`
	Name   string               `json:"name"`
	Art    string               `json:"art"`
	Offers map[string]offerJSON `json:"offers"`
}

type envelope struct {
	Format         string          `json:"format"`
	Version        int             `json:"version"`
	SchemaVersion  *int            `json:"schema_version"`
	ExportedAt     string          `json:"exported_at"`
	State          json.RawMessage `json:"state"`
	StateUpdatedAt *string         `json:"state_updated_at"`
	Products       []envProduct    `json:"products"`
}

func exportEnvelope(database *sql.DB) (*envelope, error) {
	env := &envelope{Format: "svod-tender-compare", Version: 1, Products: []envProduct{}}
	env.ExportedAt = time.Now().UTC().Format("2006-01-02T15:04:05.000Z")
	var value, updated string
	err := database.QueryRow("SELECT value, updated_at FROM kv_state WHERE key = 'state'").Scan(&value, &updated)
	switch {
	case err == nil:
		env.State = json.RawMessage(value)
		env.StateUpdatedAt = &updated
	case errors.Is(err, sql.ErrNoRows):
	default:
		return nil, err
	}
	if v, err := db.SchemaVersion(database); err == nil && v > 0 {
		n := v
		env.SchemaVersion = &n
	}

	// Фаза 1: собираем продукты и закрываем rows ДО offersOf (иначе дедлок на MaxOpenConns=1)
	rows, err := database.Query(`SELECT id, name, art FROM products ORDER BY id`)
	if err != nil {
		return nil, err
	}
	var base []envProduct
	for rows.Next() {
		var p envProduct
		if err := rows.Scan(&p.ID, &p.Name, &p.Art); err != nil {
			rows.Close()
			return nil, err
		}
		base = append(base, p)
	}
	rows.Close()

	// Фаза 2: добираем offers, когда соединение свободно
	for i := range base {
		offers, err := offersOf(database, base[i].ID)
		if err != nil {
			return nil, err
		}
		base[i].Offers = offers
		env.Products = append(env.Products, base[i])
	}
	return env, nil
}

// validateState — паритет с js/state.js: state должен быть объектом с массивами contractors и positions.
func validateState(raw json.RawMessage) bool {
	if len(raw) == 0 || string(raw) == "null" {
		return false
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return false
	}
	for _, key := range []string{"contractors", "positions"} {
		v, ok := m[key]
		if !ok {
			return false
		}
		trimmed := bytes.TrimLeft(v, " \t\r\n")
		if len(trimmed) == 0 || trimmed[0] != '[' {
			return false
		}
	}
	return true
}

func applyImport(database *sql.DB, env *envelope) (map[string]int, error) {
	if env.Format != "svod-tender-compare" || env.Version != 1 {
		return nil, errBadFormat
	}
	hasState := len(env.State) > 0 && string(env.State) != "null"
	if hasState && !validateState(env.State) {
		return nil, errInvalidState
	}
	tx, err := database.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if hasState {
		if _, err := tx.Exec(`INSERT INTO kv_state(key, value) VALUES ('state', ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`, string(env.State)); err != nil {
			return nil, err
		}
	}
	if _, err := tx.Exec(`DELETE FROM product_offers`); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`DELETE FROM products`); err != nil {
		return nil, err
	}
	for _, p := range env.Products {
		if p.ID == "" || p.Name == "" {
			return nil, errInvalidProduct
		}
		if _, err := tx.Exec(`INSERT INTO products(id, name, art, name_lower, art_lower) VALUES (?,?,?,?,?)`,
			p.ID, p.Name, p.Art, strings.ToLower(p.Name), strings.ToLower(p.Art)); err != nil {
			return nil, err
		}
		for cid, o := range p.Offers {
			if _, err := tx.Exec(`INSERT INTO product_offers(product_id, contractor_id, name, art, url, last_price)
				VALUES (?,?,?,?,?,?)`, p.ID, cid, o.Name, o.Art, o.URL, o.LastPrice); err != nil {
				return nil, err
			}
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	counts := map[string]int{"contractors": 0, "positions": 0, "products": len(env.Products)}
	if hasState {
		var probe struct {
			Contractors []json.RawMessage `json:"contractors"`
			Positions   []json.RawMessage `json:"positions"`
		}
		if err := json.Unmarshal(env.State, &probe); err == nil {
			counts["contractors"] = len(probe.Contractors)
			counts["positions"] = len(probe.Positions)
		}
	}
	return counts, nil
}

// --- обработчики ---

func (h *Handler) fail(w http.ResponseWriter, err error) {
	log.Printf("[svod-go] ERROR: %v", err)
	sendJSON(w, 500, map[string]any{"error": "internal error"})
}

// backup: VACUUM INTO во временный файл → поток клиенту (как в server.js).
func (h *Handler) backup(w http.ResponseWriter, r *http.Request) {
	dir, err := os.MkdirTemp("", "svod-export-")
	if err != nil {
		h.fail(w, err)
		return
	}
	defer os.RemoveAll(dir)
	tmp := filepath.Join(dir, "snapshot.sqlite")
	if _, err := h.db.Exec(`VACUUM INTO ?`, tmp); err != nil {
		h.fail(w, err)
		return
	}
	buf, err := os.ReadFile(tmp)
	if err != nil {
		h.fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/x-sqlite3")
	w.Header().Set("Content-Disposition", `attachment; filename="tender-compare.sqlite"`)
	w.Header().Set("Content-Length", strconv.Itoa(len(buf)))
	w.WriteHeader(200)
	_, _ = w.Write(buf)
}

func (h *Handler) exportJSON(w http.ResponseWriter, r *http.Request) {
	env, err := exportEnvelope(h.db)
	if err != nil {
		h.fail(w, err)
		return
	}
	sendJSON(w, 200, env)
}

func (h *Handler) importJSON(w http.ResponseWriter, r *http.Request) {
	raw, err := readBody(r)
	if errors.Is(err, errTooLarge) {
		sendJSON(w, 413, map[string]any{"error": "payload too large"})
		return
	}
	if err != nil {
		h.fail(w, err)
		return
	}
	var env envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		sendJSON(w, 400, map[string]any{"error": "invalid json"})
		return
	}
	imported, err := applyImport(h.db, &env)
	if err != nil {
		sendJSON(w, codeOf(err), map[string]any{"error": err.Error()})
		return
	}
	sendJSON(w, 200, map[string]any{"ok": true, "imported": imported})
}

func (h *Handler) importSQLite(w http.ResponseWriter, r *http.Request) {
	buf, err := readBody(r)
	if errors.Is(err, errTooLarge) {
		sendJSON(w, 413, map[string]any{"error": "payload too large"})
		return
	}
	if err != nil {
		h.fail(w, err)
		return
	}
	dir, err := os.MkdirTemp("", "svod-import-")
	if err != nil {
		h.fail(w, err)
		return
	}
	defer os.RemoveAll(dir)
	tmp := filepath.Join(dir, "in.sqlite")
	if err := os.WriteFile(tmp, buf, 0o600); err != nil {
		h.fail(w, err)
		return
	}
	bad := func(msg string) { sendJSON(w, 400, map[string]any{"error": msg}) }

	src, err := sql.Open("sqlite", "file:"+tmp+"?mode=ro")
	if err != nil {
		bad("not a valid sqlite database")
		return
	}
	defer src.Close()
	var check string
	if err := src.QueryRow("PRAGMA integrity_check").Scan(&check); err != nil || check != "ok" {
		bad("corrupt sqlite file")
		return
	}
	var sv string
	if err := src.QueryRow("SELECT value FROM meta WHERE key = 'schema_version'").Scan(&sv); err != nil {
		bad("missing or newer schema")
		return
	}
	srcVer, _ := strconv.Atoi(sv)
	curVer, _ := db.SchemaVersion(h.db)
	if srcVer > curVer {
		bad("missing or newer schema")
		return
	}
	env, err := exportEnvelope(src)
	if err != nil {
		bad("not a valid sqlite database")
		return
	}
	imported, err := applyImport(h.db, env)
	if err != nil {
		sendJSON(w, codeOf(err), map[string]any{"error": err.Error()})
		return
	}
	sendJSON(w, 200, map[string]any{"ok": true, "imported": imported})
}

func (h *Handler) reset(w http.ResponseWriter, r *http.Request) {
	raw, err := readBody(r)
	if errors.Is(err, errTooLarge) {
		sendJSON(w, 413, map[string]any{"error": "payload too large"})
		return
	}
	var body map[string]json.RawMessage
	if err := json.Unmarshal(raw, &body); err != nil {
		sendJSON(w, 400, map[string]any{"error": "invalid json"})
		return
	}
	if body == nil {
		sendJSON(w, 400, map[string]any{"error": "body must be object"})
		return
	}
	flag := func(key string) (bool, bool) { // значение, валидность
		v, ok := body[key]
		if !ok {
			return false, true
		}
		s := string(v)
		if s == "true" {
			return true, true
		}
		if s == "false" {
			return false, true
		}
		return false, false
	}
	state, ok1 := flag("state")
	catalog, ok2 := flag("catalog")
	factory, ok3 := flag("factory")
	if !ok1 || !ok2 || !ok3 {
		sendJSON(w, 400, map[string]any{"error": "flags must be booleans"})
		return
	}
	tx, err := h.db.Begin()
	if err != nil {
		h.fail(w, err)
		return
	}
	defer tx.Rollback()
	removed := map[string]bool{"state": false, "catalog": false, "factory": false}
	if state || factory {
		if _, err := tx.Exec(`DELETE FROM kv_state WHERE key = 'state'`); err != nil {
			h.fail(w, err)
			return
		}
		removed["state"] = true
	}
	if catalog || factory {
		if _, err := tx.Exec(`DELETE FROM product_offers`); err != nil {
			h.fail(w, err)
			return
		}
		if _, err := tx.Exec(`DELETE FROM products`); err != nil {
			h.fail(w, err)
			return
		}
		removed["catalog"] = true
	}
	if factory {
		if _, err := tx.Exec(`DELETE FROM kv_state WHERE key != 'schema_version'`); err != nil {
			h.fail(w, err)
			return
		}
		removed["factory"] = true
	}
	if err := tx.Commit(); err != nil {
		h.fail(w, err)
		return
	}
	sendJSON(w, 200, map[string]any{"ok": true, "removed": removed})
}

func codeOf(err error) int {
	switch {
	case errors.Is(err, errBadFormat), errors.Is(err, errInvalidState), errors.Is(err, errInvalidProduct):
		return 400
	default:
		return 500
	}
}