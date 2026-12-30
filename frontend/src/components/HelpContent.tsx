import { useEffect, useState } from "react";

import { SOURCE_URL, WEBSITE_URL } from "../brand";
import { shortcutLabel } from "../shortcuts";
import { client } from "../workspace/client";
import { UpdateCheck } from "./UpdateCheck";

export function HelpContent({
  onAbout,
  onChangelog,
  onTour,
  onBeforeInstall,
}: {
  onAbout(): void;
  onChangelog(): void;
  onTour(): void;
  onBeforeInstall?(): Promise<void>;
}) {
  const [storage, setStorage] = useState("Loading location…");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    client
      .storagePath()
      .then((value) => {
        if (active) setStorage(value);
      })
      .catch(() => {
        if (active) setStorage("Available in the installed desktop app");
      });
    return () => {
      active = false;
    };
  }, []);
  const links = [
    ["Quillpane website", WEBSITE_URL],
    ["Project on GitHub", SOURCE_URL],
    ["Performance benchmarks", `${SOURCE_URL}/blob/main/docs/performance-source-editor-2026-12.md`],
    ["Report an issue", `${SOURCE_URL}/issues`],
    ["Shreyam on GitHub", "https://github.com/shreyam1008"],
    ["Shreyam’s website", "https://shreyam1008.com.np/"],
  ];
  return (
    <div className="help-content">
      <UpdateCheck onBeforeInstall={onBeforeInstall} />
      <section className="help-section">
        <h3>Make yourself at home</h3>
        <p>A 16-step tour of your files, writing tools, previews, and settings.</p>
        <div className="help-actions">
          <button className="confirm-btn primary" onClick={onTour}>
            Start guided tour
          </button>
          <button className="confirm-btn" onClick={onAbout}>
            About Quillpane
          </button>
          <button className="confirm-btn" onClick={onChangelog}>
            What’s new
          </button>
        </div>
      </section>
      <section className="help-section">
        <h3>Everyday shortcuts</h3>
        <dl className="help-shortcuts">
          {[
            ["general.palette", "Files & commands"],
            ["file.open", "Open a file"],
            ["file.reopen", "Reopen a closed file"],
            ["file.new", "New note"],
            ["navigation.find", "Find selected text"],
            ["navigation.line", "Go to line or line:column"],
            ["view.split", "Split preview"],
          ].map(([id, label]) => (
            <div key={id}>
              <dt>{label}</dt>
              <dd>
                <kbd>{shortcutLabel(id)}</kbd>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          Click or select text in Viewer, then choose Editor to continue at that spot. Format JSON
          changes the draft in Editor; Indent JSON changes the display in Viewer.
        </p>
        <p>
          Select a word or phrase, then open Search to find it. Use Aa to match capitalization.
          Large file previews always match case. Press Enter for the next match, Shift+Enter for the
          previous one and Escape to return to the text.
        </p>
        <p>
          Use Copy selection in the bottom bar or click the position there and type 12:4 for line
          12, column 4. In Markdown, open Format in Editor or Split. To see line numbers and
          Markdown symbols without editing, choose More → View raw Markdown.
        </p>
      </section>
      <section className="help-section">
        <h3>Large-file performance</h3>
        <p>
          Text documents put page navigation and text zoom at the bottom. Click the text size to
          reset it or use Ctrl/Cmd + scroll to zoom near your place.
        </p>
        <p>
          In very large files with a Copy viewport button, Ctrl/Cmd+A selects only the visible
          lines. Find still searches the whole file.
        </p>
        <p>
          <strong>Released in v0.15.2:</strong> One 5.06 MiB JSON file (8,701 lines) showed its
          first content in 926 ms from a fresh app launch.
        </p>
        <p>
          <strong>v0.15.2 → v0.15.3:</strong> Indexing one 128 MiB log (3.05 million lines) took 88
          to 50 ms. Warm switches between two 3 MiB JSON files took 49.5 to 41 ms. In an eight-tab
          set (seven files of about 2.3 MiB each and a 9 KiB note), cycling all tabs took 42 to 47.5
          ms and used 10.1 MiB more settled memory. Measurements are offline Linux/WebKitGTK
          medians.
        </p>
      </section>
      <footer className="help-section help-footer">
        <h3>Your local data</h3>
        <p>
          Recovery drafts, session settings, and version history stay here. Saved documents stay
          where you put them.
        </p>
        <code className="help-storage">{storage}</code>
        <h3>Project & creator</h3>
        <nav className="help-links" aria-label="Project and creator links">
          {links.map(([label, url]) => (
            <a
              key={url}
              href={url}
              onClick={(event) => {
                event.preventDefault();
                void client.openURL(url).catch(() => setError(`Could not open ${label}.`));
              }}
            >
              {label}
              <span aria-hidden="true"> ↗</span>
            </a>
          ))}
        </nav>
        <p>Made by Shreyam Adhikari · Free & open source · MIT License</p>
        <output aria-live="polite">{error}</output>
      </footer>
    </div>
  );
}
