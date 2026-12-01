/*
 * Playground panel, snowday style. Copied verbatim by design-os-prototype
 * in place of the default panel.tsx; uses the same engine.ts, provider.tsx and
 * device.tsx.
 *
 * Prototype-only tool for testers, deliberately not part of the design: the
 * dopetycoon pixel "Playground.exe" window, dressed for the holidays (see
 * playground.css): snow on the title bar, pixel snow falling in it, ice and
 * berry colours. Opens from a launcher in the bottom-right; drag either one by
 * its title bar, resize the window from any edge or corner, or maximize it.
 * Press ~ (tilde; backtick works too) to open or close it.
 *
 * Snowball mode: press S anywhere in the prototype, or the snowball button by
 * the launcher or in the window, then click to throw 8-bit snowballs at the UI
 * from a candy-cane launcher at the bottom of the screen. Hold to keep
 * throwing; Esc stops. Splats stick, then melt, and whatever a snowball hits
 * wobbles. Nothing in the prototype changes: splats are drawn on a layer above
 * it, and wobbles are temporary animations. "Let it snow" adds pixel snowfall
 * over the page.
 */
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  activePreset,
  type AnySettings,
  DEVICES,
  type Device,
  defaultsOf,
  lockFor,
  type Option,
  type Preset,
} from "./engine";
import { usePlaygroundState } from "./provider";

/** Tiny pixel-art icon: each string is a row, "#" is a filled pixel. */
function PixelIcon({ rows, size = 2 }: { rows: string[]; size?: number }) {
  const width = rows[0]?.length ?? 0;
  // One 1×1 square per filled pixel, as a single path.
  const d = rows
    .flatMap((row, y) => Array.from(row.matchAll(/#/g), (m) => `M${m.index} ${y}h1v1h-1z`))
    .join("");
  return (
    <svg
      aria-hidden
      width={width * size}
      height={rows.length * size}
      viewBox={`0 0 ${width} ${rows.length}`}
      shapeRendering="crispEdges"
      fill="currentColor"
    >
      <path d={d} />
    </svg>
  );
}

const PLAY = ["#....", "##...", "###..", "####.", "#####", "####.", "###..", "##...", "#...."];
const MINIMIZE = [".......", ".......", ".......", ".......", ".......", "#######", "#######"];
const MAXIMIZE = ["#######", "#######", "#.....#", "#.....#", "#.....#", "#.....#", "#######"];
const RESTORE = ["..#####", "..#####", "#####.#", "#####.#", "#...###", "#...#..", "#####.."];
const CLOSE = ["##...##", "###.###", ".#####.", "..###..", ".#####.", "###.###", "##...##"];
const LOCK = [".###.", "#...#", "#...#", "#####", "##.##", "##.##", "#####"];
const SNOWFLAKE = ["#..#..#", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "#..#..#"];
const SNOWBALL = ["..###..", ".#####.", "#######", "#######", "#######", ".#####.", "..###.."];
const GRIP = ["......#", ".......", "....#.#", ".......", "..#.#.#", ".......", "#.#.#.#"];

/** Distance from the viewport's bottom-right corner, in px. */
interface Offset {
  right: number;
  bottom: number;
}

interface Size {
  width: number;
  height: number;
}

/** Window edges and corners that can be dragged to resize. */
const EDGES = ["n", "e", "s", "w", "ne", "se", "sw", "nw"] as const;
type Edge = (typeof EDGES)[number];

const MIN_SIZE: Size = { width: 260, height: 160 };
/** Gap left around a maximized window, matching the default anchor. */
const MAXIMIZED_INSET = 24;

const clamp = (value: number, min: number, max: number) => Math.max(Math.min(value, max), min);

/** Keeps a box of the given size fully on screen. */
function clampToViewport(offset: Offset, { width, height }: Size): Offset {
  return {
    right: clamp(offset.right, 0, Math.max(window.innerWidth - width, 0)),
    bottom: clamp(offset.bottom, 0, Math.max(window.innerHeight - height, 0)),
  };
}

/** Shrinks a size to fit the viewport. */
function fitSize({ width, height }: Size): Size {
  return {
    width: Math.min(width, window.innerWidth),
    height: Math.min(height, window.innerHeight),
  };
}

/** Layout size, not getBoundingClientRect: the open animation scales the window. */
function layoutSize(el: HTMLElement): Size {
  return { width: el.offsetWidth, height: el.offsetHeight };
}

/**
 * Drag the launcher or the window (by its title bar) out of the way, and resize
 * the window from any edge or corner. Both share one bottom-right anchor, so the
 * window opens where the button was left and the button returns where the
 * window was. A press that moves less than 4px is still a click.
 */
function useWindowFrame(open: boolean) {
  const ref = useRef<HTMLElement | null>(null);
  // A callback ref, so one hook can hold either the launcher's div or the window's aside.
  const setRef = useCallback((el: HTMLElement | null) => {
    ref.current = el;
  }, []);
  const [offset, setOffset] = useState<Offset>({ right: 24, bottom: 24 });
  /** The window's size once resized; null means the stylesheet's default. */
  const [size, setSize] = useState<Size | null>(null);
  /** The frame to go back to when un-maximizing; null when not maximized. */
  const [restore, setRestore] = useState<{ offset: Offset; size: Size | null } | null>(null);
  const drag = useRef<{ x: number; y: number; start: Offset; moved: boolean } | null>(null);
  const resize = useRef<{ edge: Edge; x: number; y: number; start: Offset; size: Size } | null>(
    null,
  );
  const justDragged = useRef(false);

  // Re-fit after switching between button and window, and when the viewport shrinks.
  useLayoutEffect(() => {
    const refit = () => {
      if (!ref.current) {
        return;
      }
      const el = ref.current;
      const fitted = open && size ? fitSize(size) : null;
      if (fitted && (fitted.width !== size?.width || fitted.height !== size?.height)) {
        setSize(fitted);
      }
      setOffset((current) => clampToViewport(current, fitted ?? layoutSize(el)));
    };
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, [open, size]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    // Window controls stay plain buttons.
    if (e.button !== 0 || (e.target as HTMLElement).closest(".retro-nodrag")) {
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, start: offset, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || !ref.current) {
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    d.moved = true;
    setOffset(
      clampToViewport(
        { right: d.start.right - dx, bottom: d.start.bottom - dy },
        layoutSize(ref.current),
      ),
    );
  };

  const onPointerUp = () => {
    justDragged.current = drag.current?.moved ?? false;
    drag.current = null;
  };

  /** True once, right after a drag, so releasing a dragged button doesn't open it. */
  const consumeDrag = useCallback(() => {
    const dragged = justDragged.current;
    justDragged.current = false;
    return dragged;
  }, []);

  /**
   * Pointer handlers for one resize edge. The window is anchored bottom-right,
   * so dragging the right or bottom edge moves the anchor by however much the
   * window grew; the top and left edges just change the size.
   */
  const resizeHandle = (edge: Edge) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !ref.current) {
        return;
      }
      e.preventDefault(); // No text selection while dragging.
      resize.current = {
        edge,
        x: e.clientX,
        y: e.clientY,
        start: offset,
        size: layoutSize(ref.current),
      };
      setRestore(null);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const r = resize.current;
      if (!r) {
        return;
      }
      const dx = e.clientX - r.x;
      const dy = e.clientY - r.y;
      let { width, height } = r.size;
      if (r.edge.includes("e")) {
        width = clamp(width + dx, MIN_SIZE.width, width + r.start.right);
      } else if (r.edge.includes("w")) {
        width = clamp(width - dx, MIN_SIZE.width, window.innerWidth - r.start.right);
      }
      if (r.edge.includes("s")) {
        height = clamp(height + dy, MIN_SIZE.height, height + r.start.bottom);
      } else if (r.edge.includes("n")) {
        height = clamp(height - dy, MIN_SIZE.height, window.innerHeight - r.start.bottom);
      }
      setSize({ width, height });
      setOffset({
        right: r.edge.includes("e") ? r.start.right - (width - r.size.width) : r.start.right,
        bottom: r.edge.includes("s") ? r.start.bottom - (height - r.size.height) : r.start.bottom,
      });
    },
    onPointerUp: () => {
      resize.current = null;
    },
    onPointerCancel: () => {
      resize.current = null;
    },
  });

  /** Fill the screen (less a small inset), or go back to the size and spot from before. */
  const toggleMaximized = () => {
    if (restore) {
      setOffset(restore.offset);
      setSize(restore.size);
      setRestore(null);
      return;
    }
    setRestore({ offset, size });
    setOffset({ right: MAXIMIZED_INSET, bottom: MAXIMIZED_INSET });
    setSize({
      width: Math.max(window.innerWidth - 2 * MAXIMIZED_INSET, MIN_SIZE.width),
      height: Math.max(window.innerHeight - 2 * MAXIMIZED_INSET, MIN_SIZE.height),
    });
  };

  return {
    ref: setRef,
    style: { right: offset.right, bottom: offset.bottom },
    // Once resized, the window's size wins over the stylesheet's default and caps.
    frameStyle: size ? { ...size, maxWidth: "none", maxHeight: "none" } : {},
    handle: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
    resizeHandle,
    maximized: restore !== null,
    toggleMaximized,
    consumeDrag,
  };
}

function isTyping(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(target.closest("input, textarea, select, [contenteditable='true']"))
  );
}

function groupsOf(options: readonly Option[]) {
  const groups = new Map<string, Option[]>();
  for (const option of options) {
    const name = option.group ?? "Settings";
    groups.set(name, [...(groups.get(name) ?? []), option]);
  }
  return [...groups.entries()];
}

/** One radio row: a square pixel radio, a label, and an optional one-line description. */
function RadioRow({
  name,
  label,
  description,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="retro-option">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span aria-hidden className="retro-radio" />
      <span className="retro-option-text">
        <span className="retro-option-label">{label}</span>
        {description ? <span className="retro-option-description">{description}</span> : null}
      </span>
    </label>
  );
}

function Control({ option }: { option: Option }) {
  const { config, settings, resolved, viewport, update } = usePlaygroundState();
  const lock = lockFor(config, option.key, settings, viewport);
  const value = resolved[option.key];
  const id = `retro-${option.key}`;

  let control;
  switch (option.type) {
    case "choice":
      control = (
        <div role="radiogroup" aria-label={option.label}>
          {Object.entries(option.choices).map(([key, choice]) => (
            <RadioRow
              key={key}
              name={id}
              label={choice.label}
              description={choice.description}
              checked={value === key}
              onChange={() => update({ [option.key]: key })}
            />
          ))}
        </div>
      );
      break;
    case "toggle":
      control = (
        <label className="retro-option" htmlFor={id}>
          <input
            id={id}
            type="checkbox"
            role="switch"
            checked={Boolean(value)}
            onChange={(e) => update({ [option.key]: e.target.checked })}
          />
          <span aria-hidden className="retro-check" />
          <span className="retro-option-text">
            <span className="retro-option-label">{option.label}</span>
            {option.description ? (
              <span className="retro-option-description">{option.description}</span>
            ) : null}
          </span>
        </label>
      );
      break;
    case "range":
      control = (
        <div className="retro-range">
          <label htmlFor={id} className="retro-option-text">
            <span className="retro-option-label">
              {option.label}: {String(value)}
              {option.unit ?? ""}
            </span>
            {option.description ? (
              <span className="retro-option-description">{option.description}</span>
            ) : null}
          </label>
          <input
            id={id}
            type="range"
            min={option.min}
            max={option.max}
            step={option.step ?? 1}
            value={Number(value)}
            onChange={(e) => update({ [option.key]: Number(e.target.value) })}
          />
          <span aria-hidden className="retro-range-scale">
            <span>{option.min}</span>
            <span>{option.max}</span>
          </span>
        </div>
      );
      break;
  }

  return (
    <fieldset className="retro-control" disabled={Boolean(lock)}>
      {option.type === "choice" ? (
        <legend className="retro-control-label">{option.label}</legend>
      ) : null}
      {control}
      {lock ? (
        <p className="retro-note">
          <PixelIcon rows={LOCK} />
          {lock.note}
        </p>
      ) : null}
    </fieldset>
  );
}

function DeviceSwitch() {
  const { device, setDevice } = usePlaygroundState();
  if (!device) {
    return null;
  }
  return (
    <section className="retro-group" data-accent={3}>
      <h3 className="retro-group-label">Device</h3>
      <div role="radiogroup" aria-label="Device">
        {(Object.entries(DEVICES) as [Device, (typeof DEVICES)[Device]][]).map(([key, choice]) => (
          <RadioRow
            key={key}
            name="retro-device"
            label={choice.label}
            description={choice.description}
            checked={device === key}
            onChange={() => setDevice(key)}
          />
        ))}
      </div>
    </section>
  );
}

function Presets() {
  const { config, settings, update } = usePlaygroundState();
  const presets = (config.presets ?? []) as Preset<AnySettings>[];
  if (presets.length === 0) {
    return null;
  }
  const active = activePreset(config, settings);
  const defaults = defaultsOf(config);
  return (
    <section className="retro-group" data-accent={0}>
      <h3 className="retro-group-label">Scenario</h3>
      <div role="radiogroup" aria-label="Scenario">
        {presets.map((preset) => (
          <RadioRow
            key={preset.label}
            name="retro-preset"
            label={preset.label}
            description={preset.description}
            checked={active === preset.label}
            onChange={() => update({ ...defaults, ...preset.values } as AnySettings)}
          />
        ))}
      </div>
    </section>
  );
}

const CALM = "(prefers-reduced-motion: reduce)";

function subscribeToCalm(onChange: () => void) {
  const query = globalThis.matchMedia(CALM);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True when the viewer asked for less motion: no snowfall and no wobbles. */
function useReducedMotion() {
  return useSyncExternalStore(
    subscribeToCalm,
    () => globalThis.matchMedia(CALM).matches,
    () => false,
  );
}

/* ---------- Snowball mode ---------- */

/** One art pixel, in CSS px. Everything on the snow layer snaps to this grid. */
const PX = 4;
const INK = "#1b2a4a";
const SNOW = "#ffffff";
const ICE = "#b8d6f2";
const BERRY = "#d9394a";
const HOLLY = "#2f8a4e";

/** While the pointer is held down, one snowball every this many ms. */
const FLURRY_EVERY = 110;
/** Splats stay this long, then melt over MELT in four steps. */
const HOLD = 7000;
const MELT = 2400;
const MAX_SPLATS = 60;
/** Launcher barrel length, in art pixels. */
const BARREL = 15;

interface Point {
  x: number;
  y: number;
}

interface Ball {
  from: Point;
  to: Point;
  born: number;
  flight: number;
  arc: number;
}

interface Splat {
  /** Top-left of the pre-drawn sprite, on the pixel grid. */
  x: number;
  y: number;
  sprite: HTMLCanvasElement;
  /** Columns (sprite-relative px) and the bottom row where icicle drips hang while melting. */
  drips: { x: number; y: number; length: number }[];
  born: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
}

interface Flake {
  x: number;
  y: number;
  size: number;
  fall: number;
  phase: number;
}

type Shape = (i: number, j: number) => boolean;

const random = (min: number, max: number) => min + Math.random() * (max - min);
const snap = (n: number) => Math.round(n / PX) * PX;

/**
 * Paints a shape on the pixel grid, 8-bit style: white inside, an ice shadow on
 * its lower-right edge, and a one-pixel ink outline. (i, j) are art pixels
 * around (ox, oy).
 */
function paintShape(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  shape: Shape,
  extent: number,
  fill = SNOW,
  shade = ICE,
) {
  for (let j = -extent - 1; j <= extent + 1; j++) {
    for (let i = -extent - 1; i <= extent + 1; i++) {
      let color: string;
      if (shape(i, j)) {
        color = shape(i + 1, j + 1) && shape(i, j + 1) ? fill : shade;
      } else if (shape(i + 1, j) || shape(i - 1, j) || shape(i, j + 1) || shape(i, j - 1)) {
        color = INK;
      } else {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(ox + i * PX, oy + j * PX, PX, PX);
    }
  }
}

const disc =
  (r: number): Shape =>
  (i, j) =>
    i * i + j * j <= r * (r + 0.8);

function drawSnowball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  paintShape(ctx, snap(x), snap(y), disc(r), r);
  // A one-pixel glint.
  if (r >= 2) {
    ctx.fillStyle = ICE;
    ctx.fillRect(snap(x) - PX * Math.ceil(r / 2), snap(y) - PX * Math.ceil(r / 2), PX, PX);
  }
}

/** A lumpy splat, pre-drawn once into its own small canvas. dx, dy: the throw's direction. */
function makeSplat(x: number, y: number, now: number, dx: number, dy: number): Splat {
  const r = Math.round(random(5, 7));
  const blobs = [{ x: 0, y: 0, r }];
  const lobes = Math.round(random(6, 9));
  for (let k = 0; k < lobes; k++) {
    const angle = (k / lobes) * Math.PI * 2 + random(-0.4, 0.4);
    const d = r * random(0.5, 1.05);
    blobs.push({ x: Math.cos(angle) * d, y: Math.sin(angle) * d, r: r * random(0.3, 0.55) });
  }
  for (let k = 1; k <= 2; k++) {
    const d = r * (0.9 + k * 0.5);
    blobs.push({ x: dx * d, y: dy * d, r: Math.max(1, r * (0.4 - k * 0.1)) });
  }
  const specks = Array.from({ length: 5 }, () => {
    const angle = random(0, Math.PI * 2);
    const d = r * random(1.6, 2.3);
    return { x: Math.round(Math.cos(angle) * d), y: Math.round(Math.sin(angle) * d) };
  });
  const shape: Shape = (i, j) =>
    blobs.some((b) => (i - b.x) ** 2 + (j - b.y) ** 2 <= b.r * b.r) ||
    specks.some((s) => s.x === i && s.y === j);

  const extent = Math.ceil(r * 2.4) + 1;
  const size = (extent * 2 + 3) * PX;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext("2d");
  const origin = (extent + 1) * PX;
  if (sctx) {
    paintShape(sctx, origin, origin, shape, extent);
  }
  // Icicle drips hang from the lowest pixel of a few columns.
  const drips = [-2, 0, 2]
    .map((i) => i + Math.round(random(-1, 1)))
    .flatMap((i) => {
      let bottom = -Infinity;
      for (let j = -extent; j <= extent; j++) {
        if (shape(i, j)) {
          bottom = j;
        }
      }
      return Number.isFinite(bottom)
        ? [{ x: origin + i * PX, y: origin + (bottom + 1) * PX, length: Math.round(random(2, 5)) }]
        : [];
    });
  return { x: snap(x) - origin, y: snap(y) - origin, sprite, drips, born: now };
}

/** Returns false once it has melted. Melting is stepped, like an old game. */
function drawSplat(ctx: CanvasRenderingContext2D, splat: Splat, now: number): boolean {
  const age = now - splat.born;
  const melt = Math.max(0, (age - HOLD) / MELT);
  if (melt >= 1) {
    return false;
  }
  const step = Math.floor(melt * 4);
  ctx.globalAlpha = [1, 0.75, 0.5, 0.25][step] ?? 0;
  const sag = step * PX;
  ctx.drawImage(splat.sprite, splat.x, splat.y + sag);
  if (melt > 0) {
    for (const drip of splat.drips) {
      const cells = Math.min(drip.length, step + 1);
      for (let k = 0; k < cells; k++) {
        ctx.fillStyle = k === cells - 1 ? INK : ICE;
        ctx.fillRect(splat.x + drip.x, splat.y + drip.y + sag + k * PX - PX, PX, PX);
      }
    }
  }
  ctx.globalAlpha = 1;
  return true;
}

/** Where the launcher sits and where its barrel points: up from the bottom middle, toward the pointer. */
function launcherGeometry(width: number, height: number, aim: Point) {
  const base = { x: snap(width / 2), y: snap(height - 6 * PX) };
  const angle = Math.min(Math.max(Math.atan2(aim.y - base.y, aim.x - base.x), -Math.PI + 0.3), -0.3);
  const tip = {
    x: base.x + Math.cos(angle) * BARREL * PX,
    y: base.y + Math.sin(angle) * BARREL * PX,
  };
  return { base, angle, tip };
}

/** A candy-cane cannon on a snow mound with a sprig of holly. */
function drawLauncher(ctx: CanvasRenderingContext2D, width: number, height: number, aim: Point, recoil: number) {
  const { base, angle } = launcherGeometry(width, height, aim);
  const length = BARREL - Math.round(recoil * 3);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  // Outline pass, then the striped barrel, both stamped along the aim on the pixel grid.
  for (const [size, striped] of [
    [4, false],
    [2, true],
  ] as const) {
    for (let k = 0; k <= length; k++) {
      const cx = snap(base.x + ux * k * PX);
      const cy = snap(base.y + uy * k * PX);
      ctx.fillStyle = striped ? (Math.floor(k / 2) % 2 === 0 ? BERRY : SNOW) : INK;
      ctx.fillRect(cx - (size / 2) * PX, cy - (size / 2) * PX, size * PX, size * PX);
    }
  }
  if (recoil === 0) {
    drawSnowball(ctx, base.x + ux * length * PX, base.y + uy * length * PX, 2);
  }
  // Mound: the top half of a wide oval, sitting on the bottom of the screen.
  const mound: Shape = (i, j) => j <= 0 && (i / 16) ** 2 + (j / 8) ** 2 <= 1;
  paintShape(ctx, base.x, base.y + 6 * PX, mound, 16);
  const holly: [number, number, string][] = [
    [-9, -4, HOLLY],
    [-8, -4, HOLLY],
    [-11, -3, HOLLY],
    [-10, -3, HOLLY],
    [-7, -3, HOLLY],
    [-6, -3, HOLLY],
    [-9, -3, BERRY],
    [-8, -2, BERRY],
    [-10, -2, BERRY],
  ];
  for (const [i, j, color] of holly) {
    ctx.fillStyle = color;
    ctx.fillRect(base.x + i * PX, base.y + 6 * PX + j * PX, PX, PX);
  }
}

function makeFlake(width: number, height: number, anywhere: boolean): Flake {
  return {
    x: random(0, width),
    y: anywhere ? random(0, height) : random(-40, -PX),
    size: Math.random() < 0.25 ? 2 : 1,
    fall: random(0.03, 0.08),
    phase: random(0, Math.PI * 2),
  };
}

/** Things a snowball should shake as a whole, rather than the text or icon inside them. */
const WHOLE =
  "button, a, [role='button'], [role='tab'], [role='menuitem'], label, input, select, textarea, img, video";
const MEANINGFUL =
  "svg, h1, h2, h3, h4, h5, h6, p, li, tr, th, td, dt, dd, [role='row'], [role='listitem']";

/**
 * The element under a point, for the wobble: the button or link that was hit, else
 * the smallest box around the point that isn't most of the screen. Looks through
 * the phone frame's iframe (same origin) into the prototype inside it.
 */
function targetAt(x: number, y: number, doc: Document = document, depth = 0): Element | null {
  const view = doc.defaultView;
  if (!view) {
    return null;
  }
  const hit = doc.elementsFromPoint(x, y).find((el) => !el.closest(".retro"));
  if (!hit) {
    return null;
  }
  if (hit.tagName === "IFRAME" && depth < 2) {
    try {
      const frame = hit as HTMLIFrameElement;
      const inner = frame.contentDocument;
      if (inner && frame.clientWidth > 0) {
        const rect = frame.getBoundingClientRect();
        const scale = rect.width / frame.clientWidth;
        return targetAt((x - rect.left) / scale, (y - rect.top) / scale, inner, depth + 1);
      }
    } catch {
      // A frame from another origin: shake the frame itself.
    }
  }
  const screen = view.innerWidth * view.innerHeight;
  const fits = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width >= 12 && r.height >= 12 && r.width * r.height < screen * 0.3;
  };
  for (const el of [hit.closest(WHOLE), hit.closest(MEANINGFUL)]) {
    if (el && fits(el)) {
      return el;
    }
  }
  for (
    let el: Element | null = hit;
    el && el !== doc.body && el !== doc.documentElement;
    el = el.parentElement
  ) {
    if (fits(el)) {
      return el;
    }
  }
  return null;
}

const wobbles = new WeakMap<Element, Animation>();

/**
 * Knock the element in the snowball's direction and let it settle, in hard
 * steps like a sprite. Composited on top of the element's own transform.
 */
function wobble(el: Element, dx: number, dy: number) {
  wobbles.get(el)?.cancel();
  const push = 6;
  const turn = (Math.random() < 0.5 ? -1 : 1) * 2;
  const at = (k: number, spin: number) => ({
    transform: `translate(${Math.round(dx * push * k)}px, ${Math.round(dy * push * k)}px) rotate(${spin}deg)`,
  });
  try {
    const animation = el.animate(
      [at(0, 0), at(1, turn), at(-0.5, -turn / 2), at(0.25, turn / 4), at(0, 0)],
      { duration: 480, easing: "steps(8, end)", composite: "add" },
    );
    wobbles.set(el, animation);
  } catch {
    // Older browsers without composite: skip the wobble, keep the splat.
  }
}

/**
 * The layer above the prototype: snowfall, flying snowballs, splats and the
 * launcher, all on a 4px pixel grid. It only takes the pointer while Snowball
 * mode is on, and only animates while something is moving.
 */
function SnowLayer({
  armed,
  snowfall,
  calm,
  onHit,
}: {
  armed: boolean;
  snowfall: boolean;
  calm: boolean;
  onHit: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const props = useRef({ armed, snowfall, calm, onHit });
  props.current = { armed, snowfall, calm, onHit };
  const world = useRef({
    balls: [] as Ball[],
    splats: [] as Splat[],
    bits: [] as Bit[],
    flakes: [] as Flake[],
    aim: { x: globalThis.innerWidth / 2, y: globalThis.innerHeight / 2 } as Point,
    firing: false,
    lastThrow: 0,
    last: 0,
    raf: 0,
    width: 0,
    height: 0,
  });
  const wake = useRef(() => {});

  const throwBall = useCallback((now: number) => {
    const w = world.current;
    const { tip } = launcherGeometry(w.width, w.height, w.aim);
    const distance = Math.hypot(w.aim.x - tip.x, w.aim.y - tip.y);
    w.balls.push({
      from: tip,
      to: { ...w.aim },
      born: now,
      flight: Math.min(Math.max(distance / 1.7, 240), 620),
      arc: Math.min(distance * 0.22, 150),
    });
    w.lastThrow = now;
    wake.current();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) {
      return;
    }
    const w = world.current;

    const land = (ball: Ball, now: number) => {
      const { to, from } = ball;
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const dx = (to.x - from.x) / length;
      const dy = (to.y - from.y) / length;
      w.splats.push(makeSplat(to.x, to.y, now, dx, dy));
      if (w.splats.length > MAX_SPLATS) {
        w.splats.shift();
      }
      for (let k = 0; k < 10; k++) {
        const angle = random(0, Math.PI * 2);
        const speed = random(0.12, 0.4);
        w.bits.push({
          x: to.x,
          y: to.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.15,
          born: now,
          life: random(400, 700),
        });
      }
      const target = targetAt(to.x, to.y);
      if (target) {
        props.current.onHit();
        if (!props.current.calm) {
          wobble(target, dx, dy);
        }
      }
    };

    const frame = (now: number) => {
      w.raf = 0;
      const dt = Math.min(now - (w.last || now), 50);
      w.last = now;
      const { armed: on, snowfall: falling } = props.current;
      ctx.clearRect(0, 0, w.width, w.height);
      ctx.imageSmoothingEnabled = false;

      if (on && w.firing && now - w.lastThrow >= FLURRY_EVERY) {
        throwBall(now);
      }

      // Snowfall: keep the sky topped up while it's on; let the last flakes fall out when it's off.
      const want = falling ? Math.min(Math.round((w.width * w.height) / 12000), 160) : 0;
      // Just turned on: fill the whole sky at once rather than starting from the top.
      const fresh = w.flakes.length === 0;
      while (w.flakes.length < want) {
        w.flakes.push(makeFlake(w.width, w.height, fresh));
      }
      w.flakes = w.flakes.filter((f) => {
        f.y += f.fall * dt * f.size;
        f.x += Math.sin(now / 900 + f.phase) * 0.12 * dt * 0.25;
        if (f.y > w.height + 8) {
          if (!falling || w.flakes.length > want) {
            return false;
          }
          Object.assign(f, makeFlake(w.width, w.height, false));
        }
        const s = f.size * PX;
        // An ice shadow pixel so flakes show on white pages too.
        ctx.fillStyle = ICE;
        ctx.fillRect(snap(f.x) + PX, snap(f.y) + PX, s, s);
        ctx.fillStyle = SNOW;
        ctx.fillRect(snap(f.x), snap(f.y), s, s);
        return true;
      });

      w.splats = w.splats.filter((s) => drawSplat(ctx, s, now));

      w.balls = w.balls.filter((ball) => {
        const t = (now - ball.born) / ball.flight;
        if (t >= 1) {
          land(ball, now);
          return false;
        }
        const x = ball.from.x + (ball.to.x - ball.from.x) * t;
        const y = ball.from.y + (ball.to.y - ball.from.y) * t - ball.arc * 4 * t * (1 - t);
        // Starts big, near the thrower, and shrinks in whole pixels as it flies into the screen.
        drawSnowball(ctx, x, y, Math.round(4 - 2 * t));
        return true;
      });

      w.bits = w.bits.filter((bit) => {
        const age = now - bit.born;
        if (age > bit.life) {
          return false;
        }
        bit.vy += 0.0012 * dt;
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        ctx.fillStyle = ICE;
        ctx.fillRect(snap(bit.x) + PX, snap(bit.y) + PX, PX, PX);
        ctx.fillStyle = SNOW;
        ctx.fillRect(snap(bit.x), snap(bit.y), PX, PX);
        return true;
      });

      if (on) {
        drawLauncher(ctx, w.width, w.height, w.aim, Math.min(Math.max(1 - (now - w.lastThrow) / 140, 0), 1));
      }

      const busy = on || falling || w.flakes.length || w.balls.length || w.bits.length || w.splats.length;
      if (busy) {
        w.raf = requestAnimationFrame(frame);
      } else {
        w.last = 0;
      }
    };

    wake.current = () => {
      if (!w.raf) {
        w.raf = requestAnimationFrame(frame);
      }
    };

    const size = () => {
      const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
      w.width = globalThis.innerWidth;
      w.height = globalThis.innerHeight;
      el.width = Math.round(w.width * ratio);
      el.height = Math.round(w.height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      wake.current();
    };
    size();
    globalThis.addEventListener("resize", size);
    return () => {
      globalThis.removeEventListener("resize", size);
      cancelAnimationFrame(w.raf);
      w.raf = 0;
      wake.current = () => {};
    };
  }, [throwBall]);

  useEffect(() => {
    if (!armed) {
      world.current.firing = false;
    }
    wake.current();
  }, [armed, snowfall]);

  const aim = (e: PointerEvent<HTMLCanvasElement>) => {
    world.current.aim = { x: e.clientX, y: e.clientY };
  };

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="retro retro-snow-layer"
      data-armed={armed ? "" : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) {
          return;
        }
        aim(e);
        world.current.firing = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        throwBall(performance.now());
      }}
      onPointerMove={aim}
      onPointerUp={() => {
        world.current.firing = false;
      }}
      onPointerCancel={() => {
        world.current.firing = false;
      }}
      onContextMenu={(e) => {
        if (armed) {
          e.preventDefault();
        }
      }}
    />
  );
}

function SnowballButton({ armed, onClick }: { armed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="retro-snowball retro-nodrag"
      aria-pressed={armed}
      aria-label={armed ? "Stop throwing snowballs (S)" : "Throw snowballs (S)"}
      title={armed ? "Stop throwing snowballs (S or Esc)" : "Throw snowballs (S)"}
      onClick={onClick}
    >
      <PixelIcon rows={SNOWBALL} size={3} />
    </button>
  );
}

export function PlaygroundPanel() {
  const { config, reset } = usePlaygroundState();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [armed, setArmed] = useState(false);
  const [snowfall, setSnowfall] = useState(false);
  const [hits, setHits] = useState(0);
  const calm = useReducedMotion();
  const frame = useWindowFrame(open);
  const hasPresets = (config.presets ?? []).length > 0;

  const arm = useCallback((on: boolean) => {
    setArmed(on);
    if (on) {
      // Clear the view to aim; the launcher stays to turn it off.
      setOpen(false);
      setHits(0);
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) {
        return;
      }
      if (e.key === "~" || e.key === "`") {
        setOpen((o) => !o);
      } else if (e.key === "s" || e.key === "S") {
        setArmed((on) => {
          if (!on) {
            setHits(0);
          }
          return !on;
        });
      } else if (e.key === "Escape") {
        setArmed(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(globalThis.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 3500);
    } catch {
      // Clipboard blocked (some embedded previews): fall back to a prompt the tester can copy from.
      globalThis.prompt("Copy this link:", globalThis.location.href);
    }
  };

  const layer = (
    <SnowLayer
      armed={armed}
      snowfall={snowfall && !calm}
      calm={calm}
      onHit={() => setHits((n) => n + 1)}
    />
  );

  const hud = armed ? (
    <div className="retro retro-hud" role="status">
      <PixelIcon rows={SNOWBALL} size={3} />
      <span className="retro-hud-title">Snowball mode</span>
      <span className="retro-hud-help">Click to throw, hold for a flurry</span>
      <span className="retro-hud-count">
        {String(hits).padStart(3, "0")} {hits === 1 ? "hit" : "hits"}
      </span>
      <button type="button" className="retro-hud-stop" onClick={() => arm(false)}>
        Stop
      </button>
    </div>
  ) : null;

  if (!open) {
    return (
      <>
        {layer}
        {hud}
        <div ref={frame.ref} className="retro retro-root retro-dock" style={frame.style}>
          <SnowballButton armed={armed} onClick={() => arm(!armed)} />
          <button
            type="button"
            className="retro-button"
            aria-label="Open playground"
            {...frame.handle}
            onClick={() => {
              if (!frame.consumeDrag()) {
                setOpen(true);
              }
            }}
          >
            <PixelIcon rows={SNOWFLAKE} />
            Playground
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {layer}
      {hud}
      <aside
        ref={frame.ref}
        aria-label="Playground"
        className="retro retro-root retro-window"
        style={{ ...frame.style, ...frame.frameStyle }}
      >
        {EDGES.map((edge) => (
          <div
            key={edge}
            aria-hidden
            className="retro-resize"
            data-edge={edge}
            {...frame.resizeHandle(edge)}
          >
            {edge === "se" ? <PixelIcon rows={GRIP} /> : null}
          </div>
        ))}
        <header
          className="retro-titlebar"
          {...frame.handle}
          onDoubleClick={(e) => {
            if (!(e.target as HTMLElement).closest(".retro-nodrag")) {
              frame.toggleMaximized();
            }
          }}
        >
          <h2>
            <PixelIcon rows={SNOWFLAKE} />
            Playground.exe
          </h2>
          <div className="retro-controls retro-nodrag">
            <button type="button" aria-label="Minimize playground" onClick={() => setOpen(false)}>
              <PixelIcon rows={MINIMIZE} />
            </button>
            <button
              type="button"
              aria-label={frame.maximized ? "Restore playground" : "Maximize playground"}
              onClick={() => frame.toggleMaximized()}
            >
              <PixelIcon rows={frame.maximized ? RESTORE : MAXIMIZE} />
            </button>
            <button type="button" aria-label="Close playground" onClick={() => setOpen(false)}>
              <PixelIcon rows={CLOSE} />
            </button>
          </div>
        </header>
        <p className="retro-shortcut">~ opens and closes · S throws snowballs</p>

        <div className="retro-body">
          <DeviceSwitch />
          <Presets />
          {groupsOf(config.options).map(([name, options], index) => (
            <section
              key={name}
              className="retro-group"
              data-accent={(index + (hasPresets ? 1 : 0)) % 4}
            >
              <h3 className="retro-group-label">{name}</h3>
              {options.map((option) => (
                <Control key={option.key} option={option} />
              ))}
            </section>
          ))}
          <section className="retro-group" data-accent="holiday">
            <h3 className="retro-group-label">Holiday</h3>
            <button type="button" className="retro-throw" onClick={() => arm(true)}>
              <PixelIcon rows={SNOWBALL} size={3} />
              <span className="retro-option-text">
                <span className="retro-option-label">Snowball mode</span>
                <span className="retro-option-description">
                  Throw snowballs at the prototype. Nothing in it changes.
                </span>
              </span>
              <kbd>S</kbd>
            </button>
            <fieldset className="retro-control" disabled={calm}>
              <label className="retro-option" htmlFor="retro-snowfall">
                <input
                  id="retro-snowfall"
                  type="checkbox"
                  role="switch"
                  checked={snowfall && !calm}
                  onChange={(e) => setSnowfall(e.target.checked)}
                />
                <span aria-hidden className="retro-check" />
                <span className="retro-option-text">
                  <span className="retro-option-label">Let it snow</span>
                  <span className="retro-option-description">
                    {calm
                      ? "Off while your system asks for reduced motion."
                      : "Pixel snowfall over the page, not part of the design."}
                  </span>
                </span>
              </label>
            </fieldset>
          </section>
        </div>

        <div className="retro-toast" role="status" hidden={!copied}>
          <strong>Link copied</strong>
          Anyone who opens it sees this prototype with these exact settings.
        </div>
        <footer className="retro-foot">
          <button type="button" className="retro-foot-button" onClick={copyLink}>
            Copy link
          </button>
          <button type="button" className="retro-foot-button" onClick={reset}>
            Reset
          </button>
        </footer>
      </aside>
    </>
  );
}
