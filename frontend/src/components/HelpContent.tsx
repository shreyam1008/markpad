import { useEffect, useState } from "react";

import { SOURCE_URL, WEBSITE_URL } from "../brand";
import { shortcutLabel } from "../shortcuts";
import { client } from "../workspace/client";
import { useCopyText } from "./ClipboardFeedback";
import { ChevronRight, Copy, ExternalLink, Keyboard, Search } from "./icons";
import { UpdateCheck } from "./UpdateCheck";

const shortcuts = [
  ["general.palette", "Files & commands"],
  ["file.open", "Open a file"],
  ["file.reopen", "Reopen a closed file"],
  ["file.new", "New note"],
  ["navigation.find", "Find selected text"],
  ["navigation.line", "Go to line or line:column"],
  ["view.split", "Split preview"],
];

const guides = [
  [
    "File actions and favorites",
    "Right-click an open file or its tab to copy the name or path, rename it, or open its folder. With a file focused, Shift+F10 opens the same menu. Removing an entry from Favorites or Recent leaves the file on disk. Hide either list in Settings → Files.",
  ],
  [
    "Recover a draft or an earlier version",
    "Quillpane keeps unfinished drafts when you quit. To return to a saved version, open History, choose a time and review the changes before selecting Restore. Closing a file and discarding edits removes its recovery draft.",
  ],
  [
    "Find text and jump to a line",
    "Select text and open Search. Aa matches capitalization. Enter moves forward, Shift+Enter moves back and Escape returns to the text. In numbered views, click the position in the bottom bar and enter 12:4 for line 12, column 4.",
  ],
  [
    "Edit where you were reading",
    "Click or select text in Viewer, then choose Editor to continue there. In Markdown, open Format in Editor or Split. For line numbers and Markdown symbols without editing, choose More → View raw Markdown.",
  ],
  [
    "Read large files and format JSON",
    "Indent JSON changes the display in Viewer. Format JSON changes the draft in Editor. In very large files with Copy viewport, Select All covers the visible lines. Search still checks the whole file. Large previews always match case.",
  ],
  [
    "Adjust text and interface size",
    "Use the bottom bar to zoom the text or click the size to reset it. Settings → Writing controls text size, line spacing and reading width. Settings → Appearance scales the entire interface.",
  ],
  [
    "Start a task board",
    "Choose the arrow beside New → Task board. Save the board as a Markdown file. Use the List, Board and Calendar views to organize the same tasks. Removed tasks go to the board’s Trash.",
  ],
];

const links = [
  ["Quillpane website", WEBSITE_URL],
  ["Project on GitHub", SOURCE_URL],
  ["Report an issue", `${SOURCE_URL}/issues`],
  ["Performance benchmarks", `${SOURCE_URL}/blob/main/BUNDLE_BUDGET.md`],
  ["Shreyam on GitHub", "https://github.com/shreyam1008"],
  ["Shreyam’s website", "https://shreyam1008.com.np/"],
];

export function StorageLocation({ path }: { path?: string }) {
  const copy = useCopyText();
  return (
    <div className="help-storage">
      <code>{path || "Available in the installed desktop app"}</code>
      {path && (
        <button
          type="button"
          className="icon-btn"
          title="Copy storage path"
          aria-label="Copy storage path"
          onClick={() => void copy(path, "Copied storage path")}
        >
          <Copy />
        </button>
      )}
    </div>
  );
}

export function HelpContent({
  storagePath,
  onAbout,
  onChangelog,
  onTour,
  onShortcuts,
  onBeforeInstall,
}: {
  storagePath?: string;
  onAbout(): void;
  onChangelog(): void;
  onTour(): void;
  onShortcuts(): void;
  onBeforeInstall?(): Promise<void>;
}) {
  const [storage, setStorage] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const topics = guides.filter(([title, text]) => `${title} ${text}`.toLowerCase().includes(term));
  const keys = shortcuts.filter(([id, label]) =>
    `${label} ${shortcutLabel(id)}`.toLowerCase().includes(term),
  );

  useEffect(() => {
    if (storagePath !== undefined) return;
    let active = true;
    client
      .storagePath()
      .then((value) => {
        if (active) setStorage(value);
      })
      .catch(() => {
        // The browser preview has no desktop storage.
      });
    return () => {
      active = false;
    };
  }, [storagePath]);

  return (
    <div className="help-content">
      <UpdateCheck onBeforeInstall={onBeforeInstall} />
      <div className="help-actions">
        <button className="confirm-btn" onClick={onTour}>
          Start guided tour
        </button>
        <button className="confirm-btn" onClick={onChangelog}>
          What’s new
        </button>
        <button className="confirm-btn" onClick={onAbout}>
          About Quillpane
        </button>
      </div>
      <section className="help-section">
        <div className="help-heading">
          <h3>Quick help</h3>
          <button type="button" className="help-shortcut-link" onClick={onShortcuts}>
            <Keyboard />
            All shortcuts
          </button>
        </div>
        <label className="settings-search">
          <Search />
          <input
            type="search"
            placeholder="Search topics and shortcuts"
            aria-label="Search help"
            autoComplete="off"
            value={query}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                setQuery("");
              }
            }}
          />
        </label>
        {!topics.length && !keys.length && (
          <output>No results. Try “draft”, “JSON” or “zoom”.</output>
        )}
        <div className="help-guides" key={term ? "results" : "browse"}>
          {topics.map(([title, body]) => (
            <details key={title} open={term ? true : undefined}>
              <summary>
                <ChevronRight />
                {title}
              </summary>
              <p>{body}</p>
            </details>
          ))}
        </div>
        {keys.length > 0 && (
          <dl className="help-shortcuts" aria-label="Everyday shortcuts">
            {keys.map(([id, label]) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd>
                  <kbd>{shortcutLabel(id)}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <footer className="help-section help-footer">
        <h3>Your local data</h3>
        <p>
          Recovery drafts, your session and version history stay here. Saved files stay where you
          put them.
        </p>
        <StorageLocation path={storagePath ?? storage} />
        <h3>Project & creator</h3>
        <nav className="help-links" aria-label="Project and creator links">
          {links.map(([label, url]) => (
            <a
              key={url}
              href={url}
              onClick={(event) => {
                event.preventDefault();
                setError("");
                void client.openURL(url).catch(() => setError(`Could not open ${label}.`));
              }}
            >
              {label}
              <ExternalLink />
            </a>
          ))}
        </nav>
        <p>Made by Shreyam Adhikari · Free & open source · MIT License</p>
        {error && <output aria-live="polite">{error}</output>}
      </footer>
    </div>
  );
}
