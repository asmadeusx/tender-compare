package panel

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

// Show выводит панель управления и блокирует goroutine до нажатия Q.
// B — открыть браузер, Q — graceful shutdown (возвращает true).
func Show(addr, dbPath string) (quit bool) {
	fmt.Println("╔══════════════════════════════════════════════════════════╗")
	fmt.Println("║  Свод тендеров запущен                                   ║")
	fmt.Println("╠══════════════════════════════════════════════════════════╣")
	fmt.Printf("║  Адрес:  %-52s ║\n", "http://"+addr)
	fmt.Printf("║  База:   %-52s ║\n", dbPath)
	fmt.Println("╠══════════════════════════════════════════════════════════╣")
	fmt.Println("║  [B] Открыть страницу в браузере                         ║")
	fmt.Println("║  [Q] Завершить работу приложения                         ║")
	fmt.Println("╚══════════════════════════════════════════════════════════╝")

	scanner := bufio.NewScanner(os.Stdin)
	for {
		fmt.Print("\n> ")
		if !scanner.Scan() {
			return true // EOF → quit
		}
		line := strings.TrimSpace(strings.ToUpper(scanner.Text()))
		switch line {
		case "B":
			openBrowser("http://" + addr)
		case "Q", "":
			return true
		default:
			fmt.Println("Неизвестная команда. [B] — браузер, [Q] — выход.")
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
	fmt.Println("Браузер открыт:", url)
}

// Banner — короткое приветствие при старте (до панели).
func Banner(addr, dbPath string) {
	fmt.Printf("\n[svod-go] %s · db: %s\n\n", time.Now().Format("2006-01-02 15:04:05"), dbPath)
}