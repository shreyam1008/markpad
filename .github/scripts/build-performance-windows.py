"""Build an isolated profiling executable; never ship this executable.

An overlay supplies Wails 3 WebView2 options for localhost CDP. This does not
patch application source or the module cache. Normal releases omit the overlay.
"""
import json
import os
import pathlib
import subprocess
import sys

if sys.platform != "win32" and os.environ.get("GOOS") != "windows":
    raise SystemExit("Use Windows or set GOOS=windows for a cross-build")
destination = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "dist/performance/quillpane-profile.exe").resolve()
output = destination.parent
output.mkdir(parents=True, exist_ok=True)
options = output / "profile_options_windows.go"
options.write_text(
    '''package main

func init() {
    windowsOptions.AdditionalBrowserArgs = []string{
        "--remote-debugging-address=127.0.0.1",
        "--remote-debugging-port=49271",
    }
}
''',
    encoding="utf-8",
)
overlay = output / "windows-profile-overlay.json"
overlay.write_text(
    json.dumps({"Replace": {str(pathlib.Path.cwd() / options.name): str(options)}}),
    encoding="utf-8",
)
subprocess.run([
    "go", "build", "-overlay", str(overlay), "-tags", "production",
    "-trimpath", "-ldflags",
    "-s -w -H windowsgui -X main.singleInstanceID=quillpane-performance-isolated-20260912",
    "-o", str(destination), ".",
], check=True)
