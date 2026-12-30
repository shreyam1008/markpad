package main

import (
	"fmt"
	"os"
	"path/filepath"
	goruntime "runtime"
	"runtime/debug"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"markpad/internal/brand"
)

const Version = "0.15.8"

// Linker-overridable for isolated QA builds; releases always use the brand contract default.
var singleInstanceID = brand.SingleInstanceID

// The isolated Windows profiling build can supply WebView2 debugging options.
var windowsOptions application.WindowsOptions

const snapApplicationID = "io.github.markpad"
const includesExecutable = "includesExecutable"

func init() {
	application.RegisterEvent[application.Void]("secondInstance")
	application.RegisterEvent[int]("app:quit-requested")
	application.RegisterEvent[[]string]("app:files-dropped")
	application.RegisterEvent[string]("menu:action")
	application.RegisterEvent[UpdateProgress]("update:progress")
}

func nativeApplicationMenu(goos string, app *App) *application.Menu {
	if goos == "linux" {
		return nil
	}
	return desktopMenu(app)
}

func nativeWindowOptions(goos string) application.WebviewWindowOptions {
	window := application.WebviewWindowOptions{
		Title:                      brand.ProductName,
		Width:                      1180,
		Height:                     760,
		MinWidth:                   720,
		MinHeight:                  480,
		Frameless:                  true,
		BackgroundColour:           application.NewRGB(240, 243, 240),
		EnableFileDrop:             true,
		DefaultContextMenuDisabled: true,
	}
	if goos == "linux" || goos == "darwin" {
		// Keep the v2 WebKit origin so existing localStorage is visible.
		// Windows retains http://wails.localhost/ in both Wails versions.
		window.URL = "wails://wails/"
	}
	if goos == "linux" {
		// Match the bundled v2 app's Linux WebView policy.
		window.Linux.WebviewGpuPolicy = application.WebviewGpuPolicyNever
	}
	return window
}

func nativeSingleInstanceID(goos string, snap bool) string {
	if goos == "linux" {
		if snap {
			return snapApplicationID
		}
		// Wails v2 prefixes and normalizes the ID before claiming its D-Bus
		// name. Use the same name so an older process still excludes this one.
		return "org.wails_app_" + strings.NewReplacer("-", "_", ".", "_").Replace(singleInstanceID)
	}
	return singleInstanceID
}

func launchFilePaths(args []string, workingDirectory string) []string {
	var paths []string
	for _, arg := range args {
		if arg == "" || strings.HasPrefix(arg, "-") {
			continue
		}
		if filepath.IsAbs(workingDirectory) && filepath.VolumeName(arg) == "" && !os.IsPathSeparator(arg[0]) {
			arg = filepath.Join(workingDirectory, arg)
		}
		paths = append(paths, arg)
	}
	return paths
}

func absoluteLaunchPaths(args []string) []string {
	paths := launchFilePaths(args, "")
	for index, path := range paths {
		if absolute, err := filepath.Abs(path); err == nil {
			paths[index] = absolute
		}
	}
	return paths
}

func main() {
	if len(os.Args) > 1 && (os.Args[1] == "--version" || os.Args[1] == "-v") {
		fmt.Println(Version)
		os.Exit(0)
	}

	// Optimize WebKit memory consumption on Linux/Unix systems by disabling JIT compiler
	os.Setenv("JSC_useJIT", "0")
	os.Setenv("JavaScriptCoreUseJIT", "0")

	// Tune Go garbage collection to be more aggressive for memory savings
	debug.SetGCPercent(20)

	app := NewApp()
	app.pendingFiles = absoluteLaunchPaths(os.Args[1:])
	releaseLegacyLock, code := keepLegacyInstanceLock(singleInstanceID, app.pendingFiles)
	if releaseLegacyLock == nil {
		os.Exit(code)
	}
	defer releaseLegacyLock()

	// The framework sends os.Args when another instance is running. Absolute
	// paths work with both the v2 and v3 working-directory field names.
	os.Args = append(os.Args[:1], app.pendingFiles...)
	snap := goruntime.GOOS == "linux" && os.Getenv("SNAP_NAME") == "quillpane"
	linux := application.LinuxOptions{}
	exitCode := 0
	if snap {
		linux.ApplicationID = snapApplicationID
		linux.ProgramName = brand.BinaryName // Preserve the WebKitGTK storage directory.
	}
	if goruntime.GOOS == "linux" {
		exitCode = 1 // The previous Linux launcher used 1 after a successful handoff.
	}
	app.desktop = application.New(application.Options{
		Name: brand.ProductName,
		Assets: application.AssetOptions{
			Handler:        application.AssetFileServerFS(frontendAssets()),
			Middleware:     app.textPreviewMiddleware,
			DisableLogging: true,
		},
		Mac:      application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
		Linux:    linux,
		Windows:  windowsOptions,
		Services: []application.Service{application.NewService(app)},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID:               nativeSingleInstanceID(goruntime.GOOS, snap),
			ExitCode:               exitCode,
			AdditionalData:         map[string]string{includesExecutable: "true"},
			OnSecondInstanceLaunch: app.onSecondInstanceLaunch,
		},
		ShouldQuit: func() bool {
			return !app.beforeClose()
		},
		OnShutdown: app.shutdown,
	})
	window := nativeWindowOptions(goruntime.GOOS)
	if goruntime.GOOS == "linux" {
		// GTK consumes both shortcuts before keydown. Its WebKit undo stack
		// is empty after a mode switch or a programmatic edit (e.g. Format).
		// Route them to the same document history as the toolbar and menus.
		window.KeyBindings = map[string]func(application.Window){
			"Ctrl+Z":       func(application.Window) { app.emit("menu:action", "undo") },
			"Ctrl+Shift+Z": func(application.Window) { app.emit("menu:action", "redo") },
		}
	}
	app.window = app.desktop.Window.NewWithOptions(window)
	menu := nativeApplicationMenu(goruntime.GOOS, app)
	if goruntime.GOOS == "darwin" {
		app.desktop.Menu.SetApplicationMenu(menu)
	}
	app.window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		if app.beforeClose() {
			event.Cancel()
		}
	})
	app.window.OnWindowEvent(events.Common.WindowFilesDropped, func(event *application.WindowEvent) {
		app.emit("app:files-dropped", event.Context().DroppedFiles())
	})
	app.window.OnWindowEvent(events.Common.WindowRuntimeReady, func(_ *application.WindowEvent) {
		if goruntime.GOOS == "windows" {
			// Wails skips the initial menu for a frameless Windows window.
			// Set it once the native window exists, as in the v2 app.
			app.window.SetMenu(menu)
		}
		app.windowReady()
	})
	if goruntime.GOOS == "darwin" {
		// Finder sends an open-document event even when Quillpane is running.
		app.desktop.Event.OnApplicationEvent(events.Common.ApplicationOpenedWithFile, func(event *application.ApplicationEvent) {
			if filename := event.Context().Filename(); filepath.IsAbs(filename) {
				app.openLaunchedFiles([]string{filename})
			}
		})
	}
	app.startup()
	if err := app.desktop.Run(); err != nil {
		fmt.Fprintln(os.Stderr, "Error:", err)
	}
}

func desktopMenu(app *App) *application.Menu {
	menu := application.NewMenu()
	add := func(parent *application.Menu, label, keys, event string) {
		item := parent.Add(label)
		if keys != "" {
			item.SetAccelerator("CmdOrCtrl+" + keys)
		}
		item.OnClick(func(*application.Context) {
			app.emit("menu:action", event)
		})
	}

	file := menu.AddSubmenu("File")
	add(file, "New Note", "N", "new")
	add(file, "Open...", "O", "open")
	add(file, "Reopen Closed File", "Shift+T", "reopen")
	file.AddSeparator()
	add(file, "Save", "S", "save")
	add(file, "Save As...", "Shift+S", "saveas")
	add(file, "Close File", "W", "close")
	file.AddSeparator()
	file.Add("Quit").SetAccelerator("CmdOrCtrl+Q").OnClick(func(*application.Context) {
		app.window.Close()
	})

	edit := menu.AddSubmenu("Edit")
	add(edit, "Undo", "Z", "undo")
	add(edit, "Redo", "Shift+Z", "redo")

	view := menu.AddSubmenu("View")
	add(view, "Cycle View Mode", "Shift+E", "toggleview")
	add(view, "Next Open File", "Tab", "nextfile")
	add(view, "Previous Open File", "Shift+Tab", "previousfile")
	add(view, "Editor View", "1", "vieweditor")
	add(view, "Split View", "2", "viewsplit")
	add(view, "Preview View", "3", "viewpreview")
	add(view, "Toggle Sidebar", "Shift+B", "togglesidebar")
	view.AddSeparator()
	add(view, "Find", "F", "find")
	add(view, "Go to Line", "G", "line")
	add(view, "Version History", "H", "history")
	view.AddSeparator()
	add(view, "Increase Interface Scale", "=", "zoomin")
	add(view, "Decrease Interface Scale", "-", "zoomout")
	add(view, "Reset Interface Scale", "0", "zoomreset")
	view.AddSeparator()
	add(view, "Increase Text Size", "Alt+=", "textzoomin")
	add(view, "Decrease Text Size", "Alt+-", "textzoomout")
	add(view, "Reset Text Size", "Alt+0", "textzoomreset")

	settings := menu.AddSubmenu("Settings")
	add(settings, "Preferences", ",", "preferences")

	help := menu.AddSubmenu("Help")
	add(help, "Help", "", "help")
	add(help, "Changelog", "", "changelog")
	help.AddSeparator()
	add(help, "About", "", "about")
	return menu
}
