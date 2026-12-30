import { getHotkeyManager } from "@tanstack/react-hotkeys";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { PRODUCT_NAME } from "../brand";
import {
  DEFAULT_PREFERENCES,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  type LineSpacing,
  type Preferences,
  type ReadingWidth,
  type ThemeMode,
  type ThemePalette,
} from "../preferences";
import { shortcutDisplay, shortcutLabel, type ShortcutGroup } from "../shortcuts";
import { HelpContent, StorageLocation } from "./HelpContent";
import {
  Check,
  ChevronRight,
  CircleHelp,
  HardDrive,
  Keyboard,
  Minus,
  Monitor,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Type,
  X,
} from "./icons";

type SettingsCategory = "appearance" | "writing" | "keyboard" | "files" | "help";

interface Props {
  initialCategory?: SettingsCategory;
  preferences: Preferences;
  storagePath: string;
  onChange(next: Preferences): void;
  onClose(): void;
  onAbout(): void;
  onChangelog(): void;
  onTour(): void;
  onBeforeInstall?(): Promise<void>;
}

const categories = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "writing", label: "Writing", icon: Type },
  { id: "keyboard", label: "Keyboard", icon: Keyboard },
  { id: "files", label: "Files", icon: HardDrive },
  { id: "help", label: "Help & updates", icon: CircleHelp },
] as const;

const shortcutGroupOrder: ShortcutGroup[] = [
  "General",
  "File",
  "Navigation",
  "Edit",
  "View",
  "Appearance",
];

const modes: Array<{ id: ThemeMode; label: string; icon: typeof Monitor }> = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
];

const palettes: Array<{ id: ThemePalette; label: string; description: string }> = [
  { id: "markpad", label: PRODUCT_NAME, description: "Calm jade" },
  { id: "graphite", label: "Graphite", description: "Neutral blue" },
  { id: "nord", label: "Nord", description: "Cool arctic" },
  { id: "solarized", label: "Solarized", description: "Warm contrast" },
  { id: "rose", label: "Rose Pine", description: "Soft mauve" },
  { id: "contrast", label: "High Contrast", description: "Maximum clarity" },
];

const lineSpacingOptions: Array<{ id: LineSpacing; label: string; description: string }> = [
  { id: "compact", label: "Compact", description: "More text on screen" },
  { id: "comfortable", label: "Comfortable", description: "Balanced for daily writing" },
  { id: "relaxed", label: "Relaxed", description: "Airy long-form reading" },
];

const readingWidthOptions: Array<{ id: ReadingWidth; label: string; description: string }> = [
  { id: "focused", label: "Focused", description: "Narrow reading column" },
  { id: "balanced", label: "Balanced", description: "Default document width" },
  { id: "full", label: "Full", description: "Use the available pane" },
];

const settingsIndex: [SettingsCategory, string, string, string][] = [
  ["appearance", "Color mode", "mode", "system light dark"],
  ["appearance", "Color theme", "palette", palettes.map(({ label }) => label).join(" ")],
  ["appearance", "Interface scale", "scale", "zoom controls size"],
  ["appearance", "Reduce motion", "motion", "animation"],
  ["writing", "Smart quotes", "quotes", "curly apostrophes"],
  ["writing", "Text size", "size", "font zoom editor preview"],
  ["writing", "Line spacing", "spacing", "compact comfortable relaxed"],
  ["writing", "Reading width", "width", "markdown focused balanced full"],
  ["keyboard", "Keyboard shortcuts", "keys", "commands hotkeys"],
  ["files", "Show favorites", "favorites", "stars sidebar bookmarks"],
  ["files", "Show recent files", "recent", "history sidebar"],
  ["files", "Local storage", "storage", "location path drafts recovery history"],
  ["help", "Help & updates", "help", "version install tour about"],
];

const resetKeys: Partial<Record<SettingsCategory, (keyof Preferences)[]>> = {
  appearance: ["themeMode", "palette", "uiScale", "reducedMotion"],
  writing: ["textSize", "smartQuotes", "lineSpacing", "readingWidth"],
  files: ["showFavorites", "showRecent"],
};

export function SettingsPanel({
  initialCategory = "appearance",
  preferences,
  storagePath,
  onChange,
  onClose,
  onAbout,
  onChangelog,
  onTour,
  onBeforeInstall,
}: Props) {
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const jump = useRef(initialCategory === "keyboard" ? "keys" : "");
  const filter = query.trim().toLowerCase();
  const matches = filter
    ? settingsIndex.filter(([page, label, , hints]) =>
        `${page} ${label} ${hints}`.toLowerCase().includes(filter),
      )
    : [];
  const keys = resetKeys[category];
  const pageLabel = categories.find(({ id }) => id === category)?.label;

  function select(page: SettingsCategory, field = "") {
    jump.current = field;
    setQuery("");
    setCategory(page);
  }

  useLayoutEffect(() => {
    const opener = document.activeElement;
    if (!jump.current) search.current?.focus({ preventScroll: true });
    return () => {
      queueMicrotask(() => {
        if (document.activeElement === document.body && opener instanceof HTMLElement)
          opener.focus({ preventScroll: true });
      });
    };
  }, []);

  useLayoutEffect(() => {
    if (!jump.current || filter) return;
    const field = content.current?.querySelector<HTMLElement>(`[data-setting="${jump.current}"]`);
    jump.current = "";
    const control =
      field?.querySelector<HTMLElement>('[aria-pressed="true"], input, select') ??
      field?.querySelector("button");
    control?.focus({ preventScroll: true });
    (control ?? field)?.scrollIntoView({ block: "nearest" });
  }, [category, filter]);

  const [shortcutFilter, setShortcutFilter] = useState("");
  const term = shortcutFilter.trim().toLowerCase();
  const hotkeys = useMemo(() => Array.from(getHotkeyManager().registrations.state.values()), []);
  const shortcutGroups = useMemo(
    () =>
      shortcutGroupOrder
        .map((group) => ({
          group,
          shortcuts: hotkeys.flatMap(({ id, options: { meta }, hotkey }) => {
            if (meta?.group !== group || meta.showInSettings === false) return [];
            const keys = shortcutDisplay(hotkey, meta.displayKey);
            if (
              term &&
              ![meta.name, meta.description, group, keys].some((text) =>
                text?.toLowerCase().includes(term),
              )
            )
              return [];
            return [{ id, keys, name: meta.name, description: meta.description }];
          }),
        }))
        .filter(({ shortcuts }) => shortcuts.length > 0),
    [hotkeys, term],
  );
  const shortcutCount = shortcutGroups.reduce((total, group) => total + group.shortcuts.length, 0);

  const update = <Key extends keyof Preferences>(key: Key, value: Preferences[Key]) =>
    onChange({ ...preferences, [key]: value });

  return (
    <aside id="settings-panel" className="settings-panel" aria-label="Settings">
      <header className="settings-header">
        <strong>Settings</strong>
        <label className="settings-search">
          <Search />
          <input
            ref={search}
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || !query) return;
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setQuery("");
              } else if (event.key === "Enter" && matches[0]) {
                event.preventDefault();
                select(matches[0][0], matches[0][2]);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                results.current?.querySelector("button")?.focus();
              }
            }}
          />
        </label>
        <button
          type="button"
          className="settings-close"
          aria-label="Close settings"
          onClick={onClose}
        >
          <X />
        </button>
      </header>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings categories">
          {categories.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-label={label}
              title={label}
              className={!filter && category === id ? "active" : undefined}
              aria-current={!filter && category === id ? "page" : undefined}
              onClick={() => select(id)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {filter && (
          <div ref={results} className="settings-content settings-results">
            <output className="settings-footnote">
              {matches.length
                ? `Matching settings (${matches.length})`
                : "No settings found. Try “theme”, “size” or “files”."}
            </output>
            {matches.map(([page, label, field]) => (
              <button
                type="button"
                key={field}
                onClick={() => select(page, field)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
                  event.stopPropagation();
                  event.preventDefault();
                  setQuery("");
                  search.current?.focus();
                }}
              >
                <span>
                  {label}
                  <small>{categories.find(({ id }) => id === page)?.label}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        )}
        <div ref={content} className="settings-content" hidden={!!filter} key={category}>
          {category === "help" ? (
            <section
              className="settings-category"
              aria-label="Help and updates"
              data-setting="help"
            >
              <HelpContent
                storagePath={storagePath}
                onShortcuts={() => select("keyboard", "keys")}
                onAbout={onAbout}
                onChangelog={onChangelog}
                onTour={onTour}
                onBeforeInstall={onBeforeInstall}
              />
            </section>
          ) : null}
          {category === "appearance" ? (
            <section aria-labelledby="settings-appearance-title">
              <div className="settings-section-heading">
                <h2 id="settings-appearance-title">Appearance</h2>
                <p>System follows your device’s light or dark mode.</p>
              </div>

              <div className="settings-group" data-setting="mode">
                <span className="settings-label">Mode</span>
                <fieldset className="theme-mode-grid" aria-label="Color mode">
                  {modes.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={preferences.themeMode === id ? "active" : undefined}
                      aria-pressed={preferences.themeMode === id}
                      onClick={() => update("themeMode", id)}
                    >
                      <Icon />
                      <span>{label}</span>
                      {preferences.themeMode === id ? (
                        <Check className="theme-choice-check" />
                      ) : null}
                    </button>
                  ))}
                </fieldset>
              </div>

              <div className="settings-group" data-setting="palette">
                <span className="settings-label">Color theme</span>
                <div className="theme-palette-grid">
                  {palettes.map((palette) => (
                    <button
                      key={palette.id}
                      type="button"
                      className={`theme-palette-option${preferences.palette === palette.id ? " active" : ""}`}
                      data-palette-preview={palette.id}
                      aria-pressed={preferences.palette === palette.id}
                      onClick={() => update("palette", palette.id)}
                    >
                      <span className="theme-swatch" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="theme-palette-copy">
                        <strong>{palette.label}</strong>
                        <small>{palette.description}</small>
                      </span>
                      {preferences.palette === palette.id ? <Check /> : null}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row" data-setting="scale">
                <div>
                  <strong>Interface scale</strong>
                  <span>Resize menus, buttons and panels.</span>
                  <span className="settings-shortcut-hint">
                    <kbd>{shortcutDisplay("Mod+=", "+")}</kbd>
                    <kbd>{shortcutDisplay("Mod+-")}</kbd>
                    <kbd>{shortcutDisplay("Mod+0")}</kbd>
                  </span>
                </div>
                <select
                  aria-label="Interface scale"
                  value={preferences.uiScale}
                  onChange={(event) => update("uiScale", Number(event.target.value))}
                >
                  {[0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5].map((scale) => (
                    <option key={scale} value={scale}>
                      {Math.round(scale * 100)}%
                    </option>
                  ))}
                </select>
              </div>

              <div className="settings-row" data-setting="motion">
                <div id="reduced-motion-label">
                  <strong>Reduce motion</strong>
                  <span>Turn off interface transitions.</span>
                </div>
                <input
                  id="reduced-motion"
                  className="settings-switch"
                  type="checkbox"
                  role="switch"
                  aria-labelledby="reduced-motion-label"
                  aria-checked={preferences.reducedMotion}
                  checked={preferences.reducedMotion}
                  onChange={(event) => update("reducedMotion", event.target.checked)}
                />
              </div>
            </section>
          ) : null}

          {category === "writing" ? (
            <section aria-labelledby="settings-writing-title">
              <div className="settings-section-heading">
                <h2 id="settings-writing-title">Writing</h2>
                <p>Tune the editor and preview without changing the file.</p>
              </div>

              <div className="settings-row" data-setting="quotes">
                <div>
                  <label htmlFor="smart-quotes">
                    <strong>Smart quotes</strong>
                  </label>
                  <span id="smart-quotes-help">
                    Type curly English quotes and apostrophes in Markdown and .txt notes.
                  </span>
                </div>
                <input
                  id="smart-quotes"
                  className="settings-switch"
                  type="checkbox"
                  role="switch"
                  aria-describedby="smart-quotes-help"
                  aria-checked={preferences.smartQuotes}
                  checked={preferences.smartQuotes}
                  onChange={(event) => update("smartQuotes", event.target.checked)}
                />
              </div>

              <div className="settings-group" data-setting="size">
                <div className="settings-label-row">
                  <span className="settings-label">Text size</span>
                  <output>{preferences.textSize}px</output>
                </div>
                <div className="settings-range-control">
                  <button
                    type="button"
                    aria-label="Decrease text size"
                    disabled={preferences.textSize <= TEXT_SIZE_MIN}
                    onClick={() => update("textSize", preferences.textSize - 1)}
                  >
                    <Minus />
                  </button>
                  <input
                    className="settings-range"
                    type="range"
                    aria-label="Editor and preview text size"
                    min={TEXT_SIZE_MIN}
                    max={TEXT_SIZE_MAX}
                    step={1}
                    value={preferences.textSize}
                    onChange={(event) => update("textSize", Number(event.target.value))}
                  />
                  <button
                    type="button"
                    aria-label="Increase text size"
                    disabled={preferences.textSize >= TEXT_SIZE_MAX}
                    onClick={() => update("textSize", preferences.textSize + 1)}
                  >
                    <Plus />
                  </button>
                </div>
                <div
                  className="writing-sample"
                  aria-label="Writing preview"
                  style={{ fontSize: preferences.textSize }}
                >
                  {preferences.smartQuotes
                    ? "“Take a note,” she said."
                    : '"Take a note," she said.'}
                  <br />A new line starts here.
                </div>
                <div className="settings-shortcut-hint">
                  <kbd>{shortcutDisplay("Mod+Alt+=", "+")}</kbd>
                  <kbd>{shortcutDisplay("Mod+Alt+-")}</kbd>
                  <kbd>{shortcutDisplay("Mod+Alt+0")}</kbd>
                  <span>or {shortcutDisplay("Mod+=", "wheel")} over the editor</span>
                </div>
              </div>

              <div className="settings-group" data-setting="spacing">
                <span className="settings-label">Line spacing</span>
                <div className="settings-choice-list">
                  {lineSpacingOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={preferences.lineSpacing === option.id ? "active" : undefined}
                      aria-pressed={preferences.lineSpacing === option.id}
                      onClick={() => update("lineSpacing", option.id)}
                    >
                      <span>
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                      {preferences.lineSpacing === option.id ? <Check /> : null}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-group" data-setting="width">
                <span className="settings-label">Reading width</span>
                <div className="settings-choice-list">
                  {readingWidthOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={preferences.readingWidth === option.id ? "active" : undefined}
                      aria-pressed={preferences.readingWidth === option.id}
                      onClick={() => update("readingWidth", option.id)}
                    >
                      <span>
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                      {preferences.readingWidth === option.id ? <Check /> : null}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          {category === "keyboard" ? (
            <section aria-labelledby="settings-keyboard-title">
              <div className="settings-section-heading">
                <h2 id="settings-keyboard-title">Keyboard</h2>
                <p>Look up a command by name or key combination.</p>
              </div>
              <div className="shortcut-filter" data-setting="keys">
                <input
                  type="search"
                  aria-label="Search keyboard shortcuts"
                  placeholder={`Try “save” or ${shortcutLabel("file.save")}`}
                  value={shortcutFilter}
                  spellCheck={false}
                  onChange={(event) => setShortcutFilter(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Escape" || !shortcutFilter || event.nativeEvent.isComposing)
                      return;
                    event.preventDefault();
                    event.stopPropagation();
                    setShortcutFilter("");
                  }}
                />
                <output className="settings-footnote" aria-live="polite">
                  {shortcutCount
                    ? `${shortcutCount} ${shortcutCount === 1 ? "shortcut" : "shortcuts"}`
                    : "No shortcuts found. Try a different name or key."}
                </output>
              </div>
              <div className="shortcut-groups">
                {shortcutGroups.map(({ group, shortcuts }) => (
                  <fieldset key={group} className="shortcut-group">
                    <legend>{group}</legend>
                    <div className="shortcut-list">
                      {shortcuts.map(({ id, keys, name, description }) => (
                        <div className="shortcut-row" key={id}>
                          <span>
                            <strong>{name}</strong>
                            <small>{description}</small>
                          </span>
                          <kbd>{keys}</kbd>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              <p className="settings-footnote">
                Text size also responds to {shortcutDisplay("Mod+=", "mouse wheel")} while the
                pointer is over the editor or preview.
              </p>
            </section>
          ) : null}

          {category === "files" ? (
            <section aria-labelledby="settings-files-title">
              <div className="settings-section-heading">
                <h2 id="settings-files-title">Files</h2>
                <p>Choose which lists appear in the sidebar. Hiding a list keeps its entries.</p>
              </div>
              {(
                [
                  ["showFavorites", "Show favorites"],
                  ["showRecent", "Show recent files"],
                ] as const
              ).map(([key, label]) => (
                <label
                  className="settings-row"
                  key={key}
                  data-setting={key === "showFavorites" ? "favorites" : "recent"}
                >
                  <strong>{label}</strong>
                  <input
                    className="settings-switch"
                    type="checkbox"
                    role="switch"
                    checked={preferences[key]}
                    aria-checked={preferences[key]}
                    onChange={(event) => update(key, event.target.checked)}
                  />
                </label>
              ))}
              <div className="settings-group" data-setting="storage">
                <span className="settings-label">Local storage</span>
                <StorageLocation path={storagePath} />
                <p className="settings-footnote">
                  Recovery drafts and saved versions stay here. Save writes to the file you choose.
                </p>
              </div>
              <div className="settings-info-card">
                <Type />
                <div>
                  <strong>File handling</strong>
                  <span>
                    Markdown has Editor, Split and Preview. To read with line numbers, choose More →
                    View raw Markdown. Text and code have Editor and a read-only Viewer.
                  </span>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <footer className="settings-footer">
        {keys && !filter ? (
          <button
            type="button"
            aria-label={`Restore defaults for ${pageLabel}`}
            disabled={keys.every((key) => preferences[key] === DEFAULT_PREFERENCES[key])}
            onClick={() =>
              onChange({
                ...preferences,
                ...Object.fromEntries(keys.map((key) => [key, DEFAULT_PREFERENCES[key]])),
              })
            }
          >
            <RotateCcw />
            Reset {pageLabel}
          </button>
        ) : (
          <span>{filter ? "Enter opens the first result" : pageLabel}</span>
        )}
        <span>Saved automatically</span>
      </footer>
    </aside>
  );
}
