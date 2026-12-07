package db

import (
	"os"
	"path/filepath"
	"testing"
)

func readTestSchema(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", "db", "schema.sql"))
	if err != nil {
		t.Fatalf("read schema: %v", err)
	}
	return string(b)
}

func TestOpenAndSchema(t *testing.T) {
	database, err := Open(":memory:")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer database.Close()

	schema := readTestSchema(t)
	if err := ApplySchema(database, schema); err != nil {
		t.Fatalf("apply schema: %v", err)
	}

	v, err := SchemaVersion(database)
	if err != nil {
		t.Fatalf("schema version: %v", err)
	}
	if v != 1 {
		t.Errorf("expected version 1, got %d", v)
	}
}

func TestMigrations(t *testing.T) {
	database, err := Open(":memory:")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer database.Close()

	schema := readTestSchema(t)
	if err := ApplySchema(database, schema); err != nil {
		t.Fatalf("apply schema: %v", err)
	}

	migDir := filepath.Join("..", "..", "db", "migrations")
	entries, err := os.ReadDir(migDir)
	if err != nil {
		t.Fatalf("read migrations dir: %v", err)
	}
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".sql" {
			continue
		}
		b, err := os.ReadFile(filepath.Join(migDir, e.Name()))
		if err != nil {
			t.Fatalf("read %s: %v", e.Name(), err)
		}
		stmts := splitStatements(string(b))
		tx, err := database.Begin()
		if err != nil {
			t.Fatalf("begin tx: %v", err)
		}
		for _, stmt := range stmts {
			if _, err := tx.Exec(stmt); err != nil {
				tx.Rollback()
				t.Fatalf("migration %s: %v", e.Name(), err)
			}
		}
		if err := tx.Commit(); err != nil {
			t.Fatalf("commit %s: %v", e.Name(), err)
		}
	}

	var tableName string
	err = database.QueryRow("SELECT name FROM sqlite_master WHERE type='table' AND name='products'").Scan(&tableName)
	if err != nil {
		t.Errorf("products table not found: %v", err)
	}
	err = database.QueryRow("SELECT name FROM sqlite_master WHERE type='table' AND name='product_offers'").Scan(&tableName)
	if err != nil {
		t.Errorf("product_offers table not found: %v", err)
	}
}