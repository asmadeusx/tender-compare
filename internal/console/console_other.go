//go:build !windows

package console

// Ensure вне Windows — no-op: потоки уже даёт ОС/терминал.
func Ensure() bool { return true }
