// Package api: HTTP-обработчики v2 (паритет контрактов с server.js v1.2).
package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/asmadeusx/tender-compare/internal/db"
	"github.com/asmadeusx/tender-compare/internal/calc"
)

const bodyLimit = 5 << 20 // как BODY_LIMIT в server.js

var errTooLarge = errors.New("payload too large")

type Handler struct {
	db     *sql.DB
	static http.Handler
}

func New(database *sql.DB, staticFS fs.FS) *Handler {
	return &Handler{db: database, static: http.FileServer(http.FS(staticFS))}
}

// Routes собирает mux: метод+путь (Go 1.22+), /api/*-фолбэк 404, статика последней.
func (h *Handler) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", h.health)
	mux.HandleFunc("GET /api/state", h.getState)
	mux.HandleFunc("GET /api/groups", h.getGroups)
	mux.HandleFunc("PUT /api/state", h.putState)
	mux.HandleFunc("GET /api/products", h.listProducts)
	mux.HandleFunc("POST /api/products", h.createProduct)
	mux.HandleFunc("PUT /api/products/{id}", h.updateProduct)
	mux.HandleFunc("DELETE /api/products/{id}", h.deleteProduct)
	mux.HandleFunc("PUT /api/positions/{id}/group", h.putGroup)
	mux.HandleFunc("GET /api/backup", h.backup)
	mux.HandleFunc("GET /api/export/sqlite", h.backup)
	mux.HandleFunc("GET /api/export/json", h.exportJSON)
	mux.HandleFunc("POST /api/import/json", h.importJSON)
	mux.HandleFunc("POST /api/import/sqlite", h.importSQLite)
	mux.HandleFunc("POST /api/reset", h.reset)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		sendJSON(w, 404, map[string]any{"error": "not found"})
	})
	mux.Handle("/", h.static)
	return logWrap(mux)
}

// --- JSON-модели (camelCase в offers — как в server.js) ---

type offerIn struct {
	Name      string  `json:"name"`
	Art       string  `json:"art"`
	URL       string  `json:"url"`
	LastPrice float64 `json:"lastPrice"`
}

type offerJSON struct {
	Name      string  `json:"name"`
	Art       string  `json:"art"`
	URL       string  `json:"url"`
	LastPrice float64 `json:"lastPrice"`
	LastSeen  string  `json:"lastSeen"`
}

type productRow struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Art       string `json:"art"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

type productJSON struct {
	productRow
	Offers map[string]offerJSON `json:"offers"`
}

type stateRow struct {
	State   json.RawMessage `json:"state"`
	Updated *string         `json:"updated_at"`
}

// --- обработчики ---

func (h *Handler) health(w http.ResponseWriter, r *http.Request) {
	var out any
	if v, err := db.SchemaVersion(h.db); err == nil && v > 0 {
		out = v
	}
	sendJSON(w, 200, map[string]any{"ok": true, "schema_version": out})
}

func (h *Handler) getState(w http.ResponseWriter, r *http.Request) {
	var value, updated string
	err := h.db.QueryRow("SELECT value, updated_at FROM kv_state WHERE key = 'state'").Scan(&value, &updated)
	if errors.Is(err, sql.ErrNoRows) {
		sendJSON(w, 200, stateRow{})
		return
	}
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	sendJSON(w, 200, stateRow{State: json.RawMessage(value), Updated: &updated})
}

func (h *Handler) putState(w http.ResponseWriter, r *http.Request) {
	raw, err := readBody(r)
	if errors.Is(err, errTooLarge) {
		sendJSON(w, 413, map[string]any{"error": "payload too large"})
		return
	}
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	var probe any
	if err := json.Unmarshal(raw, &probe); err != nil {
		sendJSON(w, 400, map[string]any{"error": "invalid json"})
		return
	}
	if _, ok := probe.(map[string]any); !ok {
		sendJSON(w, 400, map[string]any{"error": "state must be an object"})
		return
	}
	if _, err := h.db.Exec(`INSERT INTO kv_state(key, value) VALUES ('state', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`, string(raw)); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	h.getState(w, r)
}

func (h *Handler) listProducts(w http.ResponseWriter, r *http.Request) {
	q := strings.ToLower(r.URL.Query().Get("q"))
	like := "%" + q + "%"
	rows, err := h.db.Query(`SELECT id, name, art, created_at, updated_at FROM products
		WHERE name_lower LIKE ? OR art_lower LIKE ? ORDER BY updated_at DESC`, like, like)
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	var base []productRow
	for rows.Next() {
		var p productRow
		if err := rows.Scan(&p.ID, &p.Name, &p.Art, &p.CreatedAt, &p.UpdatedAt); err != nil {
			rows.Close()
			sendJSON(w, 500, map[string]any{"error": "internal error"})
			return
		}
		base = append(base, p)
	}
	rows.Close() // освобождаем соединение ДО повторных запросов
	products := []productJSON{}
	for _, p := range base {
		offers, err := offersOf(h.db, p.ID)
		if err != nil {
			sendJSON(w, 500, map[string]any{"error": "internal error"})
			return
		}
		products = append(products, productJSON{productRow: p, Offers: offers})
	}
	sendJSON(w, 200, products)
}

func (h *Handler) createProduct(w http.ResponseWriter, r *http.Request) {
	raw, err := readBody(r)
	if errors.Is(err, errTooLarge) {
		sendJSON(w, 413, map[string]any{"error": "payload too large"})
		return
	}
	var body struct {
		ID     string             `json:"id"`
		Name   string             `json:"name"`
		Art    string             `json:"art"`
		Offers map[string]offerIn `json:"offers"`
	}
	if err := json.Unmarshal(raw, &body); err != nil || body.Name == "" {
		sendJSON(w, 400, map[string]any{"error": "name is required"})
		return
	}
	id := body.ID
	if id == "" {
		id = uuid.NewString()
	}
	tx, err := h.db.Begin()
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`INSERT INTO products(id, name, art, name_lower, art_lower) VALUES (?,?,?,?,?)`,
		id, body.Name, body.Art, strings.ToLower(body.Name), strings.ToLower(body.Art)); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	for cid, o := range body.Offers {
		if _, err := tx.Exec(`INSERT INTO product_offers(product_id, contractor_id, name, art, url, last_price)
			VALUES (?,?,?,?,?,?)`, id, cid, o.Name, o.Art, o.URL, o.LastPrice); err != nil {
			sendJSON(w, 500, map[string]any{"error": "internal error"})
			return
		}
	}
	var row productRow
		if err := tx.QueryRow(`SELECT id, name, art, created_at, updated_at FROM products WHERE id = ?`, id).
		Scan(&row.ID, &row.Name, &row.Art, &row.CreatedAt, &row.UpdatedAt); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	if err := tx.Commit(); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	sendJSON(w, 201, row)
}

func (h *Handler) updateProduct(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var exists string
	if err := h.db.QueryRow(`SELECT id FROM products WHERE id = ?`, id).Scan(&exists); errors.Is(err, sql.ErrNoRows) {
		sendJSON(w, 404, map[string]any{"error": "product not found"})
		return
	}
	raw, err := readBody(r)
	if errors.Is(err, errTooLarge) {
		sendJSON(w, 413, map[string]any{"error": "payload too large"})
		return
	}
	var body struct {
		Name   *string            `json:"name"`
		Art    *string            `json:"art"`
		Offers map[string]offerIn `json:"offers"`
	}
	if err := json.Unmarshal(raw, &body); err != nil {
		sendJSON(w, 400, map[string]any{"error": "invalid json"})
		return
	}
	tx, err := h.db.Begin()
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	defer tx.Rollback()
	if body.Name != nil || body.Art != nil {
		var curName, curArt string
		if err := tx.QueryRow(`SELECT name, art FROM products WHERE id = ?`, id).Scan(&curName, &curArt); err != nil {
			sendJSON(w, 500, map[string]any{"error": "internal error"})
			return
		}
		newName, newArt := curName, curArt
		if body.Name != nil {
			newName = *body.Name
		}
		if body.Art != nil {
			newArt = *body.Art
		}
		if _, err := tx.Exec(`UPDATE products SET name=?, art=?, name_lower=?, art_lower=?, updated_at=datetime('now') WHERE id=?`,
			newName, newArt, strings.ToLower(newName), strings.ToLower(newArt), id); err != nil {
			sendJSON(w, 500, map[string]any{"error": "internal error"})
			return
		}
	}
	for cid, o := range body.Offers {
		var has string
		err := tx.QueryRow(`SELECT product_id FROM product_offers WHERE product_id=? AND contractor_id=?`, id, cid).Scan(&has)
		if errors.Is(err, sql.ErrNoRows) {
			_, err = tx.Exec(`INSERT INTO product_offers(product_id, contractor_id, name, art, url, last_price)
				VALUES (?,?,?,?,?,?)`, id, cid, o.Name, o.Art, o.URL, o.LastPrice)
		} else if err == nil {
			_, err = tx.Exec(`UPDATE product_offers SET name=?, art=?, url=?, last_price=?, last_seen=datetime('now')
				WHERE product_id=? AND contractor_id=?`, o.Name, o.Art, o.URL, o.LastPrice, id, cid)
		}
		if err != nil {
			sendJSON(w, 500, map[string]any{"error": "internal error"})
			return
		}
	}
	if err := tx.Commit(); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	offers, err := offersOf(h.db, id)
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	var row productRow
		if err := h.db.QueryRow(`SELECT id, name, art, created_at, updated_at FROM products WHERE id = ?`, id).
		Scan(&row.ID, &row.Name, &row.Art, &row.CreatedAt, &row.UpdatedAt); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	sendJSON(w, 200, productJSON{productRow: row, Offers: offers})
}

func (h *Handler) deleteProduct(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var exists string
	if err := h.db.QueryRow(`SELECT id FROM products WHERE id = ?`, id).Scan(&exists); errors.Is(err, sql.ErrNoRows) {
		sendJSON(w, 404, map[string]any{"error": "product not found"})
		return
	}
	if _, err := h.db.Exec(`DELETE FROM products WHERE id = ?`, id); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	sendJSON(w, 200, map[string]any{"ok": true, "id": id})
}

func (h *Handler) putGroup(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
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
	gidRaw, ok := body["group_id"]
	if !ok {
		sendJSON(w, 400, map[string]any{"error": "group_id is required"})
		return
	}
	var gid *string
	if string(gidRaw) != "null" {
		var s string
		if err := json.Unmarshal(gidRaw, &s); err != nil || strings.TrimSpace(s) == "" || len(s) > 100 {
			sendJSON(w, 400, map[string]any{"error": "group_id must be null or non-empty string"})
			return
		}
		gid = &s
	}
	// состояние из kv_state
	var value string
	if err := h.db.QueryRow("SELECT value FROM kv_state WHERE key = 'state'").Scan(&value); errors.Is(err, sql.ErrNoRows) {
		sendJSON(w, 404, map[string]any{"error": "state not found"})
		return
	} else if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	var state map[string]any
	if err := json.Unmarshal([]byte(value), &state); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	positions, _ := state["positions"].([]any)
	var pos map[string]any
	for _, item := range positions {
		if m, ok := item.(map[string]any); ok && m["id"] == id {
			pos = m
			break
		}
	}
	if pos == nil {
		sendJSON(w, 404, map[string]any{"error": "position not found"})
		return
	}
	if gid != nil && pos["section"] == "discounts" {
		sendJSON(w, 400, map[string]any{"error": "discounts cannot be grouped"})
		return
	}
	if gid != nil {
		pos["group_id"] = strings.TrimSpace(*gid)
	} else {
		delete(pos, "group_id")
	}
	next, err := json.Marshal(state)
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	if _, err := h.db.Exec(`INSERT INTO kv_state(key, value) VALUES ('state', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`, string(next)); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	var outGID any
	if gid != nil {
		outGID = strings.TrimSpace(*gid)
	}
	sendJSON(w, 200, map[string]any{"id": id, "group_id": outGID})
}

// --- вспомогательные ---

func offersOf(db *sql.DB, productID string) (map[string]offerJSON, error) {
	rows, err := db.Query(`SELECT contractor_id, name, art, url, last_price, last_seen
		FROM product_offers WHERE product_id = ?`, productID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	offers := map[string]offerJSON{}
	for rows.Next() {
		var cid string
		var o offerJSON
		if err := rows.Scan(&cid, &o.Name, &o.Art, &o.URL, &o.LastPrice, &o.LastSeen); err != nil {
			return nil, err
		}
		offers[cid] = o
	}
	return offers, nil
}

func readBody(r *http.Request) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(r.Body, bodyLimit+1))
	if err != nil {
		return nil, err
	}
	if len(b) > bodyLimit {
		return nil, errTooLarge
	}
	return b, nil
}

func sendJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

type statusWriter struct {
	http.ResponseWriter
	code int
}

func (s *statusWriter) WriteHeader(c int) { s.code = c; s.ResponseWriter.WriteHeader(c) }

func logWrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t0 := time.Now()
		rw := &statusWriter{ResponseWriter: w, code: 200}
		next.ServeHTTP(rw, r)
		log.Printf("[svod-go] %s %s → %d (%s)", r.Method, r.URL.Path, rw.code, time.Since(t0).Round(time.Millisecond))
	})
}

func (h *Handler) getGroups(w http.ResponseWriter, r *http.Request) {
	var value string
	err := h.db.QueryRow("SELECT value FROM kv_state WHERE key = 'state'").Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		sendJSON(w, 200, []any{})
		return
	}
	if err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	var st calc.State
	if err := json.Unmarshal([]byte(value), &st); err != nil {
		sendJSON(w, 500, map[string]any{"error": "internal error"})
		return
	}
	sendJSON(w, 200, calc.Groups(st))
}