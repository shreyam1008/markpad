package main

import (
	"path/filepath"
	"slices"
	"testing"
)

func TestLaunchFilesUseSecondInstanceDirectory(t *testing.T) {
	dir := t.TempDir()
	absolute := filepath.Join(t.TempDir(), "already absolute.md")
	args := []string{"--ignored", "", "local note.md", filepath.Join("..", "parent.md"), absolute}
	want := []string{filepath.Join(dir, "local note.md"), filepath.Join(dir, "..", "parent.md"), absolute}
	if got := launchFilePaths(args, dir); !slices.Equal(got, want) {
		t.Fatalf("launch paths = %q, want %q", got, want)
	}
}

func TestNativeWindowOptions(t *testing.T) {
	for _, goos := range []string{"linux", "windows", "darwin"} {
		t.Run(goos, func(t *testing.T) {
			got := nativeWindowOptions(goos)
			if !got.EnableFileDrop {
				t.Fatal("native file opening must remain enabled")
			}
			if goos != "windows" && got.URL != "wails://wails/" {
				t.Fatal("upgrades must keep the WebKit origin for stored preferences")
			}
		})
	}
}

func TestNativeApplicationMenuHiddenOnLinux(t *testing.T) {
	if got := nativeApplicationMenu("linux", NewApp()); got != nil {
		t.Fatal("nativeApplicationMenu(linux) should hide the GTK menu above the custom title bar")
	}
}

func TestNativeApplicationMenuKeptOnOtherPlatforms(t *testing.T) {
	for _, goos := range []string{"darwin", "windows"} {
		if got := nativeApplicationMenu(goos, NewApp()); got == nil {
			t.Fatalf("nativeApplicationMenu(%s) should keep the native application menu", goos)
		}
	}
}

func TestSingleInstanceNamesForLinuxPackages(t *testing.T) {
	const legacy = "org.wails_app_c7b3e4a1_9f2d_4e8b_a6c1_markpad_single"
	if got := nativeSingleInstanceID("linux", false); got != legacy {
		t.Fatalf("Linux lock is %q; the v2 name was %q", got, legacy)
	}
	if got := nativeSingleInstanceID("linux", true); got != snapApplicationID {
		t.Fatalf("Snap lock is %q; it must match its session D-Bus slot", got)
	}
}
