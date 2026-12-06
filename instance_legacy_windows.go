//go:build windows

package main

import (
	"encoding/json"
	"syscall"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/w32"

	"markpad/internal/brand"
)

func keepLegacyInstanceLock(id string, files []string) (func(), int) {
	// Wails 3 adds a hyphen to the mutex suffix but still uses the original
	// message window. Protect the shared profile before creating another window.
	prefix := "wails-app-" + id
	name := w32.MustStringToUTF16Ptr(prefix + "sim")
	createMutex := syscall.NewLazyDLL("kernel32.dll").NewProc("CreateMutexW")
	handle, _, err := createMutex.Call(0, 0, uintptr(unsafe.Pointer(name)))
	if handle == 0 {
		w32.MessageBox(0, "Quillpane could not protect its shared profile. Close any other Quillpane windows and try again.", brand.ProductName, w32.MB_ICONERROR)
		return nil, 1
	}
	release := func() { _ = syscall.CloseHandle(syscall.Handle(handle)) }
	if err != syscall.ERROR_ALREADY_EXISTS {
		return release, 0
	}
	defer release()
	window := w32.FindWindowW(w32.MustStringToUTF16Ptr(prefix+"-sic"), w32.MustStringToUTF16Ptr(prefix+"-siw"))
	if window == 0 {
		w32.MessageBox(0, "A Quillpane window is starting or closing. Try opening the file again.", brand.ProductName, w32.MB_ICONWARNING)
		return nil, 1
	}
	// Both generations accept Args. Absolute paths need neither version's
	// working-directory field, and this payload omits the executable argument.
	data, _ := json.Marshal(struct{ Args []string }{Args: files})
	w32.SendMessageToWindow(window, string(data))
	return nil, 0
}
