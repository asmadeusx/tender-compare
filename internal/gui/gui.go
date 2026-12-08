// Package gui: окно управления приложением (fyne). Обёртка над сервером:
// если GUI не нужен/недоступен — main откатывается на консольную панель.
package gui

import (
	"fmt"

	"fyne.io/fyne/v2"
	"fyne.io/fyne/v2/app"
	"fyne.io/fyne/v2/container"
	"fyne.io/fyne/v2/widget"
)

// Config — данные для окна управления.
type Config struct {
	URL       string // http://127.0.0.1:8788
	DBPath    string
	SchemaVer int
	OnOpen    func() // открыть браузер
	IconPNG   []byte // иконка окна (PNG из assets)
}

// Run поднимает окно и блокирует до «Завершить» или закрытия окна.
func Run(cfg Config) {
	a := app.NewWithID("com.asmadeusx.tender-compare")
	w := a.NewWindow("СВОД — Tender Compare")

	if len(cfg.IconPNG) > 0 {
		icon := fyne.NewStaticResource("icon.png", cfg.IconPNG)
		a.SetIcon(icon)
		w.SetIcon(icon)
	}

	status := widget.NewLabel(fmt.Sprintf(
		"URL: %s\nБаза: %s\nСхема: v%d",
		cfg.URL, cfg.DBPath, cfg.SchemaVer,
	))
	status.Wrapping = fyne.TextWrapWord

	openBtn := widget.NewButton("🌐 Открыть в браузере", func() {
		if cfg.OnOpen != nil {
			cfg.OnOpen()
		}
	})
	quitBtn := widget.NewButton("⏹ Завершить", func() { a.Quit() })

	w.SetContent(container.NewVBox(
		widget.NewLabel("СВОД — Tender Compare"),
		status,
		container.NewHBox(openBtn, quitBtn),
	))

	w.Resize(fyne.NewSize(380, 220))
	w.CenterOnScreen()
	w.SetOnClosed(func() { a.Quit() })
	w.Show()
	a.Run()
}
