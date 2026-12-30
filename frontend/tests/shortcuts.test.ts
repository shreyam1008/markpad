import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

import { normalizeHotkey, validateHotkey } from "@tanstack/react-hotkeys";

import { SHORTCUTS, shortcutLabel } from "../src/shortcuts";

describe("unified shortcuts", () => {
  test("keeps every TanStack registration valid and uniquely identified", () => {
    expect(new Set(SHORTCUTS.map(({ id }) => id)).size).toBe(SHORTCUTS.length);
    for (const definition of SHORTCUTS) {
      const normalized = normalizeHotkey(definition.hotkey);
      expect(validateHotkey(normalized).valid, `${definition.id}: ${normalized}`).toBe(true);
    }
  });

  test("formats platform-aware labels from the same registry", () => {
    expect(shortcutLabel("file.save")).toMatch(/(?:Ctrl|⌘).*S/);
    expect(shortcutLabel("appearance.interface-in")).toEndWith("+");
    expect(shortcutLabel("appearance.text-in")).toContain("Alt");
  });

  test("routes native menu accelerators through the same React actions", async () => {
    const [main, app] = await Promise.all([
      readFile(new URL("../../main.go", import.meta.url), "utf8"),
      readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
    ]);
    const items = [...main.matchAll(/add\(\w+, "[^"]+", "([^"]*)", "(\w+)"\)/g)];
    expect(items.map(([, , action]) => action)).toContain("reopen");
    expect(items.map(([, , action]) => action)).toContain("line");
    for (const [, keys, action] of items) {
      expect(app).toMatch(new RegExp(`\\n\\s+${action}(?::|,)`));
      if (keys) {
        const registration = SHORTCUTS.find((shortcut) => shortcut.action === action);
        expect(registration?.hotkey, action).toBe(`Mod+${keys}`);
      }
    }
    expect(app).toContain('runtime.EventsOn("menu:action"');
    expect(app).toContain("createHotkeyDefinitions");
    expect(app).not.toMatch(/shortcut:\s*"Ctrl/i);
  });
});
