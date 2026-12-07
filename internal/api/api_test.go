package api

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/asmadeusx/tender-compare/internal/db"
)

func setupTestDB(t *testing.T) *sql.DB {
	t.Helper()
	database, err := db.Open(":memory:")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { database.Close() })

	// 1. Применяем базовую схему (путь относительно internal/api)
	schema, err := os.ReadFile("../../db/schema.sql")
	if err != nil {
		t.Fatalf("read schema: %v", err)
	}
	if err := db.ApplySchema(database, string(schema)); err != nil {
		t.Fatalf("apply schema: %v", err)
	}

	// 2. Применяем миграции (корень проекта находится на два уровня выше)
	if err := db.RunMigrations(database, os.DirFS("../.."), "db/migrations"); err != nil {
		t.Fatalf("run migrations: %v", err)
	}

	return database
}

func TestHealth(t *testing.T) {
	database := setupTestDB(t)
	handler := New(database, os.DirFS("../.."))

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	w := httptest.NewRecorder()
	handler.Routes().ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected status 200, got %d", w.Code)
	}
}

func TestStateRoundTrip(t *testing.T) {
	database := setupTestDB(t)
	handler := New(database, os.DirFS("../.."))

	state := map[string]any{
		"title":       "Test Tender",
		"contractors": []any{},
		"positions":   []any{},
	}
	body, _ := json.Marshal(state)

	req := httptest.NewRequest(http.MethodPut, "/api/state", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	handler.Routes().ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("PUT /api/state expected 200, got %d", w.Code)
	}

	reqGet := httptest.NewRequest(http.MethodGet, "/api/state", nil)
	wGet := httptest.NewRecorder()
	handler.Routes().ServeHTTP(wGet, reqGet)

	if wGet.Code != http.StatusOK {
		t.Errorf("GET /api/state expected 200, got %d", wGet.Code)
	}

	// GET /api/state возвращает обёртку: {"state": {...}, "updated_at": "..."}
	var resp map[string]any
	if err := json.Unmarshal(wGet.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}

	stateRaw, ok := resp["state"].(map[string]any)
	if !ok {
		t.Fatalf("expected 'state' object in response, got %v", resp)
	}

	if stateRaw["title"] != "Test Tender" {
		t.Errorf("expected title 'Test Tender', got %v", stateRaw["title"])
	}
}

func TestProductsCRUD(t *testing.T) {
	database := setupTestDB(t)
	handler := New(database, os.DirFS("../.."))

	// Create
	product := map[string]any{"name": "Test Product", "art": "A1"}
	body, _ := json.Marshal(product)
	req := httptest.NewRequest(http.MethodPost, "/api/products", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	handler.Routes().ServeHTTP(w, req)

	if w.Code != http.StatusCreated {
		t.Errorf("POST /api/products expected 201, got %d", w.Code)
	}

	var created map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil {
		t.Fatalf("unmarshal created: %v", err)
	}
	pid, ok := created["id"].(string)
	if !ok {
		t.Fatalf("expected id in response, got %v", created)
	}

	// Read
	reqGet := httptest.NewRequest(http.MethodGet, "/api/products", nil)
	wGet := httptest.NewRecorder()
	handler.Routes().ServeHTTP(wGet, reqGet)

	if wGet.Code != http.StatusOK {
		t.Errorf("GET /api/products expected 200, got %d", wGet.Code)
	}

	// Update
	update := map[string]any{"name": "Updated Product"}
	bodyUp, _ := json.Marshal(update)
	reqUp := httptest.NewRequest(http.MethodPut, "/api/products/"+pid, bytes.NewReader(bodyUp))
	reqUp.Header.Set("Content-Type", "application/json")
	wUp := httptest.NewRecorder()
	handler.Routes().ServeHTTP(wUp, reqUp)

	if wUp.Code != http.StatusOK {
		t.Errorf("PUT /api/products/%s expected 200, got %d", pid, wUp.Code)
	}

	// Delete
	reqDel := httptest.NewRequest(http.MethodDelete, "/api/products/"+pid, nil)
	wDel := httptest.NewRecorder()
	handler.Routes().ServeHTTP(wDel, reqDel)

	if wDel.Code != http.StatusOK {
		t.Errorf("DELETE /api/products/%s expected 200, got %d", pid, wDel.Code)
	}
}

func TestGroups(t *testing.T) {
	database := setupTestDB(t)
	handler := New(database, os.DirFS("../.."))

	// Структура должна точно соответствовать calc.State:
	// offers должен быть объектом (map), а не массивом!
	state := map[string]any{
		"contractors": []any{
			map[string]any{"id": "c1"},
		},
		"positions": []any{
			map[string]any{
				"id":       "p1",
				"name":     "Item 1",
				"qty":      1.0,
				"group_id": "G1",
				"offers": map[string]any{
					"c1": map[string]any{"price": 100.0},
				},
			},
			map[string]any{
				"id":       "p2",
				"name":     "Item 2",
				"qty":      2.0,
				"group_id": "G1",
				"offers": map[string]any{
					"c1": map[string]any{"price": 200.0},
				},
			},
		},
	}
	body, _ := json.Marshal(state)
	req := httptest.NewRequest(http.MethodPut, "/api/state", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	handler.Routes().ServeHTTP(w, req)

	reqGroups := httptest.NewRequest(http.MethodGet, "/api/groups", nil)
	wGroups := httptest.NewRecorder()
	handler.Routes().ServeHTTP(wGroups, reqGroups)

	if wGroups.Code != http.StatusOK {
		t.Errorf("GET /api/groups expected 200, got %d (body: %s)", wGroups.Code, wGroups.Body.String())
	}
}