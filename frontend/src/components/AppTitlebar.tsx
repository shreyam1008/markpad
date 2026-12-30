import { useCallback, useEffect, useState } from "react";

import markURL from "../assets/markpad-mark.svg";
import { PRODUCT_NAME } from "../brand";
import { shortcutLabel } from "../shortcuts";
import {
  Clock3,
  Ellipsis,
  Files,
  CircleHelp,
  Search,
  Settings,
  WindowClose,
  WindowMaximize,
  WindowMinimize,
  WindowRestore,
} from "./icons";

interface Props {
  activeSurface?: "files" | "search" | "history" | "settings" | "help" | "more";
  onFiles?(): void;
  onSearch?(): void;
  searchDisabled?: boolean;
  onHistory?(): void;
  onSettings?(): void;
  onMore?(): void;
  onHelp?(): void;
  onClose?(): void;
}

export function AppTitlebar({
  activeSurface,
  onFiles,
  onSearch,
  searchDisabled,
  onHistory,
  onSettings,
  onMore,
  onHelp,
  onClose,
}: Props) {
  const [maximised, setMaximised] = useState(false);

  const syncWindowState = useCallback(async () => {
    try {
      const isMaximised = await window.runtime?.WindowIsMaximised?.();
      if (typeof isMaximised === "boolean") setMaximised(isMaximised);
    } catch {
      // Browser previews and older Wails runtimes do not expose window state.
    }
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void syncWindowState());
    window.addEventListener("resize", syncWindowState);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", syncWindowState);
    };
  }, [syncWindowState]);

  const toggleMaximise = useCallback(() => {
    window.runtime?.WindowToggleMaximise?.();
    requestAnimationFrame(() => void syncWindowState());
  }, [syncWindowState]);

  return (
    <header
      className="app-titlebar"
      onDoubleClick={(event) => {
        if (!(event.target as HTMLElement).closest("button")) toggleMaximise();
      }}
    >
      <div className="app-titlebar-brand">
        <img className="app-titlebar-mark" src={markURL} alt="" draggable={false} />
        <span>{PRODUCT_NAME}</span>
      </div>
      {onFiles || onSearch || onHistory || onSettings || onMore ? (
        <nav className="app-titlebar-actions" aria-label="App navigation">
          {onFiles ? (
            <button
              type="button"
              data-titlebar-interactive
              className={activeSurface === "files" ? "active" : undefined}
              aria-pressed={activeSurface === "files"}
              data-tour="files"
              onClick={onFiles}
              title={`Find files (${shortcutLabel("general.palette")})`}
            >
              <Files />
              <span>Files</span>
            </button>
          ) : null}
          {onSearch ? (
            <button
              type="button"
              data-titlebar-interactive
              className={activeSurface === "search" ? "active" : undefined}
              aria-pressed={activeSurface === "search"}
              data-tour="search"
              disabled={searchDisabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onSearch}
              title={
                searchDisabled
                  ? "Find is available in text documents"
                  : `Find in file (${shortcutLabel("navigation.find")})`
              }
            >
              <Search />
              <span>Search</span>
            </button>
          ) : null}
          {onHistory ? (
            <button
              type="button"
              data-titlebar-interactive
              className={activeSurface === "history" ? "active" : undefined}
              aria-pressed={activeSurface === "history"}
              data-tour="history"
              onClick={onHistory}
              title={`Version history (${shortcutLabel("navigation.history")})`}
            >
              <Clock3 />
              <span>History</span>
            </button>
          ) : null}
          {onSettings ? (
            <button
              type="button"
              data-titlebar-interactive
              className={activeSurface === "settings" ? "active" : undefined}
              aria-pressed={activeSurface === "settings"}
              aria-label="Settings"
              aria-keyshortcuts={shortcutLabel("general.preferences")}
              data-tour="settings"
              onClick={onSettings}
              title={`Settings (${shortcutLabel("general.preferences")})`}
            >
              <Settings />
              <span>Settings</span>
            </button>
          ) : null}
          {onHelp ? (
            <button
              type="button"
              data-titlebar-interactive
              data-tour="help"
              className={activeSurface === "help" ? "active" : undefined}
              aria-label="Help & updates"
              aria-expanded={activeSurface === "help"}
              aria-haspopup="dialog"
              aria-keyshortcuts={shortcutLabel("app.help")}
              onClick={onHelp}
              title={`Help & updates (${shortcutLabel("app.help")})`}
            >
              <CircleHelp />
              <span>Help</span>
            </button>
          ) : null}
          {onMore ? (
            <button
              type="button"
              data-titlebar-interactive
              className={activeSurface === "more" ? "active" : undefined}
              aria-pressed={activeSurface === "more"}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onMore}
              title="All actions"
            >
              <Ellipsis />
              <span>More</span>
            </button>
          ) : null}
        </nav>
      ) : null}
      <div className="app-titlebar-drag" aria-hidden="true" />
      <div className="app-titlebar-controls" aria-label="Window controls">
        <button
          type="button"
          className="window-control"
          title="Minimize"
          aria-label="Minimize window"
          onClick={() => window.runtime?.WindowMinimise?.()}
        >
          <WindowMinimize />
        </button>
        <button
          type="button"
          className="window-control"
          title={maximised ? "Restore" : "Maximize"}
          aria-label={maximised ? "Restore window" : "Maximize window"}
          onClick={toggleMaximise}
        >
          {maximised ? <WindowRestore /> : <WindowMaximize />}
        </button>
        <button
          type="button"
          className="window-control window-control-close"
          title="Close"
          aria-label="Close window"
          onMouseDown={(event) => {
            if (document.activeElement?.matches("textarea#editor, .cm-content"))
              event.preventDefault();
          }}
          onClick={onClose ?? (() => window.runtime?.Quit?.())}
        >
          <WindowClose />
        </button>
      </div>
    </header>
  );
}
