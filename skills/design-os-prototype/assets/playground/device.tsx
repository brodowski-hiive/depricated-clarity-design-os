/*
 * Phone frame for the playground's Desktop / Phone switch. Copied verbatim by
 * design-os-prototype; don't edit per prototype. Works with every panel style.
 *
 * The frame holds an iframe of this same page at phone width (see frameUrl in
 * engine.ts), so the app's breakpoints, media queries and touch-sized layouts
 * behave as on a real phone, which a narrow <div> can't do. The provider keeps
 * the copy inside in step with the panel's settings.
 *
 * Styles are inline on purpose: the frame isn't part of the design, and keeping
 * them here means no panel style has to carry them.
 */
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { type AnySettings, type FrameMessage, frameUrl } from "./engine";

const SCREEN = { width: 390, height: 844 };
const BEZEL = 12;
const MARGIN = 32;

function useFitScale() {
  const fit = () => {
    const width = SCREEN.width + BEZEL * 2;
    const height = SCREEN.height + BEZEL * 2;
    return Math.min(
      1,
      (globalThis.innerWidth - MARGIN * 2) / width,
      (globalThis.innerHeight - MARGIN * 2) / height,
    );
  };
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    globalThis.addEventListener("resize", onResize);
    return () => globalThis.removeEventListener("resize", onResize);
  }, []);
  return Math.max(scale, 0.3);
}

const styles = {
  backdrop: {
    position: "fixed",
    inset: 0,
    display: "grid",
    placeItems: "center",
    overflow: "hidden",
    background: "#ebe8e1",
  },
  phone: {
    position: "relative",
    width: SCREEN.width + BEZEL * 2,
    height: SCREEN.height + BEZEL * 2,
    padding: BEZEL,
    borderRadius: 60,
    background: "#1a1a1a",
    boxShadow: "0 0 0 2px #3a3a3a, 0 30px 60px -20px rgb(0 0 0 / 0.35)",
    boxSizing: "border-box",
    transformOrigin: "top left",
  },
  screen: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    width: SCREEN.width,
    height: SCREEN.height,
    overflow: "hidden",
    borderRadius: 48,
    background: "#ffffff",
  },
  status: {
    position: "relative",
    display: "flex",
    flex: "none",
    alignItems: "center",
    justifyContent: "space-between",
    height: 50,
    padding: "4px 34px 0 44px",
    color: "#000000",
    font: "600 16px/1 -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif",
    boxSizing: "border-box",
  },
  island: {
    position: "absolute",
    top: 11,
    left: "50%",
    width: 122,
    height: 34,
    marginLeft: -61,
    borderRadius: 20,
    background: "#000000",
  },
  iframe: {
    flex: 1,
    width: "100%",
    border: 0,
    display: "block",
    background: "#ffffff",
  },
  home: {
    position: "absolute",
    bottom: 8,
    left: "50%",
    width: 134,
    height: 5,
    marginLeft: -67,
    borderRadius: 3,
    background: "#000000",
    pointerEvents: "none",
  },
} satisfies Record<string, CSSProperties>;

function StatusIcons() {
  return (
    <svg aria-hidden width="68" height="12" viewBox="0 0 68 12" fill="currentColor">
      <rect x="0" y="8" width="3" height="4" rx="1" />
      <rect x="5" y="6" width="3" height="6" rx="1" />
      <rect x="10" y="3" width="3" height="9" rx="1" />
      <rect x="15" y="0" width="3" height="12" rx="1" />
      <path d="M30.5 2.5a9 9 0 0 1 6.4 2.6l1.2-1.2a10.7 10.7 0 0 0-15.2 0l1.2 1.2a9 9 0 0 1 6.4-2.6Zm0 3.4a5.6 5.6 0 0 1 4 1.6l1.2-1.2a7.3 7.3 0 0 0-10.4 0l1.2 1.2a5.6 5.6 0 0 1 4-1.6Zm0 3.4a2.2 2.2 0 0 0-1.6.7l1.6 1.6 1.6-1.6a2.2 2.2 0 0 0-1.6-.7Z" />
      <rect x="42.5" y="0.5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity="0.4" />
      <rect x="44.5" y="2.5" width="18" height="7" rx="2" />
      <path d="M66 4v4a2 2 0 0 0 0-4Z" opacity="0.4" />
    </svg>
  );
}

/** The prototype in a phone frame, filling the window. Settings are sent to the copy inside. */
export function PhoneFrame({ settings }: { settings: AnySettings }) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const latest = useRef(settings);
  latest.current = settings;
  const scale = useFitScale();
  // Fixed for the frame's life, so changing a setting doesn't reload the page inside.
  const src = useMemo(frameUrl, []);

  useEffect(() => {
    const send = () => {
      const message: FrameMessage = { type: "pg-settings", settings: latest.current };
      iframe.current?.contentWindow?.postMessage(message, globalThis.location.origin);
    };
    const onMessage = (e: MessageEvent<FrameMessage>) => {
      if (e.origin !== globalThis.location.origin || e.source !== iframe.current?.contentWindow) {
        return;
      }
      if (e.data?.type === "pg-ready") {
        send();
      } else if (e.data?.type === "pg-key") {
        // The ~ key pressed inside the frame still opens and closes the panel.
        globalThis.dispatchEvent(new KeyboardEvent("keydown", { key: e.data.key }));
      }
    };
    globalThis.addEventListener("message", onMessage);
    send();
    return () => globalThis.removeEventListener("message", onMessage);
  }, [settings]);

  return (
    <div style={styles.backdrop}>
      {/* Sized to the scaled phone, so centering uses what's actually on screen. */}
      <div
        style={{
          width: (SCREEN.width + BEZEL * 2) * scale,
          height: (SCREEN.height + BEZEL * 2) * scale,
        }}
      >
        <div style={{ ...styles.phone, transform: `scale(${scale})` }}>
          <div style={styles.screen}>
            <div style={styles.status}>
              <span>9:41</span>
              <span aria-hidden style={styles.island} />
              <StatusIcons />
            </div>
            <iframe ref={iframe} title="Prototype on a phone" src={src} style={styles.iframe} />
            <span aria-hidden style={styles.home} />
          </div>
        </div>
      </div>
    </div>
  );
}
