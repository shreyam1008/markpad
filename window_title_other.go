//go:build !linux || !gtk3 || !cgo || purego

package main

import "github.com/wailsapp/wails/v3/pkg/application"

func setDesktopTitle(window *application.WebviewWindow, title string) {
	window.SetTitle(title)
}
