//go:build gtk3 && cgo && !purego

package main

/*
#cgo pkg-config: gtk+-3.0
#include <gtk/gtk.h>
#include <stdlib.h>
*/
import "C"

import (
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func setDesktopTitle(window *application.WebviewWindow, title string) {
	window.SetTitle(title)
	if window.NativeWindow() == nil {
		return
	}
	// Wails 3.1.0 skips GTK3 title updates for frameless windows even
	// though the title is still needed by the window manager.
	application.InvokeSync(func() {
		native := window.NativeWindow()
		if native == nil {
			return
		}
		text := C.CString(title)
		defer C.free(unsafe.Pointer(text))
		C.gtk_window_set_title((*C.GtkWindow)(native), text)
	})
}
