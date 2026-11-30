import { useState } from "react";
import { createPortal } from "react-dom";
import { useSiteButtons } from "../hooks/useStore";
import { t } from "../i18n";
import "./SiteButtons.css";
import HowToPlay, { RULES, usePlaying } from "./HowToPlay";
import { useRoomGame } from "./Menu";

// The site's buttons: ☰, the menu (root.jsx draws it), and fullscreen. In a
// table's top row (TopRow.jsx), or root's corner where there's none.
export function SiteButtons() {
  const open = useSiteButtons((s) => s.menu);
  return (
    <>
      <button
        className="menu-toggle"
        aria-label={t("Menu")}
        aria-expanded={open}
        onClick={() => useSiteButtons.setState({ menu: !open })}
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>
      {/* iPhone Safari has no fullscreen for pages, so no button there */}
      {document.fullscreenEnabled && (
        <button
          className="fullscreen-toggle"
          aria-label={t("Fullscreen")}
          title={t("Fullscreen")}
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" />
          </svg>
        </button>
      )}
    </>
  );
}

// ?: the room's game's How to play, first of a table's own buttons. The
// card goes on the page itself, clear of the table's own styles and of the
// row it's pressed in.
export function Help() {
  const [game] = useRoomGame();
  const playing = usePlaying((s) => s.mode);
  const [open, setOpen] = useState(false);
  if (!(game in RULES)) return null;
  return (
    <>
      <button
        className="help-toggle"
        aria-label={t("How to play")}
        title={t("How to play")}
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      {open &&
        createPortal(
          <HowToPlay
            game={game}
            mode={playing}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}
