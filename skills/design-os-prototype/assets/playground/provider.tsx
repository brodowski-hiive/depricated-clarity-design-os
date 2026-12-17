/*
 * Playground provider and hook. Copied verbatim by design-os-prototype.
 *
 *   <PlaygroundProvider config={playground}>  // in client.tsx, around <App />
 *   const s = usePlayground(playground);      // in any component
 */
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { PhoneFrame } from "./device";
import {
  type AnySettings,
  defaultsOf,
  type Device,
  type FrameMessage,
  hiddenByUrl,
  insideFrame,
  type Option,
  type PlaygroundConfig,
  readDevice,
  readFromUrl,
  resolve,
  type SettingsOf,
  snowSeason,
  type Viewport,
  writeDevice,
  writeToUrl,
} from "./engine";
import { PlaygroundPanel } from "./panel";

/** Fixed for the page's life: this copy is the one inside the phone frame. */
const FRAMED = insideFrame();

/** Fixed for the page's life: show the holiday snowday panel instead of this prototype's own. */
const SNOWDAY = !FRAMED && snowSeason();

/**
 * Loaded only in season, so its code, CSS and pixel fonts stay out of the page
 * the rest of the year. Its classes (.retro) are only on the page while it's showing.
 */
const SnowdayPanel = lazy(() =>
  Promise.all([import("./snowday-panel"), import("./snowday.css")]).then(([panel]) => ({
    default: panel.PlaygroundPanel,
  })),
);

function isTyping(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(target.closest("input, textarea, select, [contenteditable='true']"))
  );
}

/** Inside the phone frame: take settings from the outer page and pass the ~ key up to it. */
function useFrameLink(setSettings: (settings: AnySettings) => void) {
  useEffect(() => {
    if (!FRAMED || globalThis.parent === globalThis.window) {
      return;
    }
    const origin = globalThis.location.origin;
    const onMessage = (e: MessageEvent<FrameMessage>) => {
      if (e.origin === origin && e.source === globalThis.parent && e.data?.type === "pg-settings") {
        setSettings(e.data.settings);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "~" || e.key === "`") && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e.target)) {
        const message: FrameMessage = { type: "pg-key", key: e.key };
        globalThis.parent.postMessage(message, origin);
      }
    };
    globalThis.addEventListener("message", onMessage);
    globalThis.addEventListener("keydown", onKey);
    const ready: FrameMessage = { type: "pg-ready" };
    globalThis.parent.postMessage(ready, origin);
    return () => {
      globalThis.removeEventListener("message", onMessage);
      globalThis.removeEventListener("keydown", onKey);
    };
  }, [setSettings]);
}

const SMALL_SCREEN = "(width < 40rem)";

function subscribeToSmallScreen(onChange: () => void) {
  const query = globalThis.matchMedia(SMALL_SCREEN);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useViewport(): Viewport {
  const small = useSyncExternalStore(
    subscribeToSmallScreen,
    () => globalThis.matchMedia(SMALL_SCREEN).matches,
    () => false,
  );
  return { small };
}

export interface PlaygroundState {
  config: PlaygroundConfig;
  /** What the tester picked. */
  settings: AnySettings;
  /** What the prototype renders (locks applied). */
  resolved: AnySettings;
  viewport: Viewport;
  update: (patch: AnySettings) => void;
  reset: () => void;
  /** Desktop or phone frame; null when the config turns the switch off. */
  device: Device | null;
  setDevice: (device: Device) => void;
}

const PlaygroundContext = createContext<PlaygroundState | null>(null);

export function PlaygroundProvider({
  config,
  children,
}: {
  config: PlaygroundConfig;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState(() => readFromUrl(config));
  const [pickedDevice, setPickedDevice] = useState(readDevice);
  const device: Device | null = config.device === false ? null : pickedDevice;
  const measuredSmall = useViewport().small;
  // In the phone frame, locks see a small screen whatever the window's size.
  const viewport = useMemo<Viewport>(
    () => ({ small: device === "phone" || measuredSmall }),
    [device, measuredSmall],
  );
  useFrameLink(setSettings);

  const setDevice = useCallback((next: Device) => {
    writeDevice(next);
    setPickedDevice(next);
  }, []);

  const update = useCallback(
    (patch: AnySettings) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        writeToUrl(config, next);
        return next;
      });
    },
    [config],
  );

  const reset = useCallback(() => {
    const next = defaultsOf(config);
    writeToUrl(config, next);
    setSettings(next);
  }, [config]);

  const state = useMemo<PlaygroundState>(
    () => ({
      config,
      settings,
      resolved: resolve(config, settings, viewport),
      viewport,
      update,
      reset,
      device,
      setDevice,
    }),
    [config, settings, viewport, update, reset, device, setDevice],
  );

  if (FRAMED) {
    return <PlaygroundContext.Provider value={state}>{children}</PlaygroundContext.Provider>;
  }

  return (
    <PlaygroundContext.Provider value={state}>
      {device === "phone" ? <PhoneFrame settings={settings} /> : children}
      {hiddenByUrl() ? null : SNOWDAY ? (
        <Suspense fallback={null}>
          <SnowdayPanel />
        </Suspense>
      ) : (
        <PlaygroundPanel />
      )}
    </PlaygroundContext.Provider>
  );
}

/** The settings the prototype should render, typed from the config you pass in. */
export function usePlayground<const Os extends readonly Option[]>(
  _config: PlaygroundConfig<Os>,
): SettingsOf<Os> {
  const state = useContext(PlaygroundContext);
  if (!state) {
    throw new Error("usePlayground must be used inside <PlaygroundProvider>");
  }
  return state.resolved as SettingsOf<Os>;
}

/** Full playground state, for the panel itself. */
export function usePlaygroundState(): PlaygroundState {
  const state = useContext(PlaygroundContext);
  if (!state) {
    throw new Error("usePlaygroundState must be used inside <PlaygroundProvider>");
  }
  return state;
}
