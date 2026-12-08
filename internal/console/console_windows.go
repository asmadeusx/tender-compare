//go:build windows

// Package console: подключает консоль к процессу с подсистемой windowsgui.
package console

import (
	"os"
	"syscall"
)

var (
	kernel32          = syscall.NewLazyDLL("kernel32.dll")
	procAttachConsole = kernel32.NewProc("AttachConsole")
	procAllocConsole  = kernel32.NewProc("AllocConsole")
)

const attachParentProcess = ^uint32(0) // ATTACH_PARENT_PROCESS = (DWORD)-1

// Ensure делает std-потоки пригодными для консольного режима.
// Если процесс запущен с валидными handle (терминал/pipe) — оставляет их.
// Иначе цепляется к консоли родителя (запуск из терминала) или создаёт
// новую (двойной клик), затем перепривязывает невалидные потоки.
func Ensure() bool {
	if usable(os.Stdin) && usable(os.Stdout) && usable(os.Stderr) {
		return true
	}
	r, _, _ := procAttachConsole.Call(uintptr(attachParentProcess))
	if r == 0 {
		r, _, _ = procAllocConsole.Call()
		if r == 0 {
			return false
		}
	}
	if !usable(os.Stdin) {
		if f, err := os.OpenFile("CONIN$", os.O_RDONLY, 0); err == nil {
			os.Stdin = f
		}
	}
	if !usable(os.Stdout) {
		if f, err := os.OpenFile("CONOUT$", os.O_RDWR, 0); err == nil {
			os.Stdout = f
		}
	}
	if !usable(os.Stderr) {
		if f, err := os.OpenFile("CONOUT$", os.O_RDWR, 0); err == nil {
			os.Stderr = f
		}
	}
	return true
}

func usable(f *os.File) bool {
	_, err := f.Stat()
	return err == nil
}
