/**
 * Prototype comments: copied verbatim by Design OS's `design-os-prototype-comments`
 * skill (skills/design-os-prototype-comments/assets). Prototype-only tooling, styled like a
 * social comment thread; it is deliberately NOT the design system.
 *
 *   C (not while typing or in a menu)    toggle comment mode
 *   hover                                pick an element (↑ / ↓ to widen / narrow)
 *   click, type, Enter                   post a comment
 *   double-click                         heart the element
 *   Esc                                  close the composer, then leave comment mode
 *   drag the pill or the panel's header  move the whole thing out of the way
 *
 * Each comment carries a screenshot of what the reviewer saw, with the element
 * outlined. Copy / download are shown only to `owners` (and always locally).
 * The look is a skin: `skin="dopetycoon"` (or `?comments-skin=…` in the URL).
 *
 * People can like and reply to each other's comments. Names come from
 * Cloudflare Access; when there is none (local dev), reviewers are asked for
 * their name once, the first time they turn comments on.
 *
 * Saved to `/api/comments` (D1) so the whole team sees them. If the app has no
 * comments API, everything falls back to this browser's localStorage.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { domToCanvas } from "modern-screenshot";
import "./comments.css";

export interface PrototypeComment {
  id: string;
  /** "comment" has text; "heart" is a like on the element itself. */
  kind: "comment" | "heart";
  page: string;
  selector: string;
  label: string;
  text: string;
  author: string;
  viewport: string;
  resolved: boolean;
  createdAt: string;
  /** Set on replies: the top-level comment this answers. */
  parentId: string | null;
  /** A screenshot is saved for this comment (GET /api/comments/:id/shot). */
  hasShot: boolean;
  /** Emails (or typed names) of people who liked this comment. */
  likes: string[];
}

interface NewComment extends Pick<
  PrototypeComment,
  "kind" | "page" | "selector" | "label" | "text" | "viewport"
> {
  parentId?: string | null;
}

interface Store {
  kind: "shared" | "local";
  list(): Promise<PrototypeComment[]>;
  add(comment: NewComment): Promise<PrototypeComment>;
  toggleLike(id: string): Promise<string[]>;
  setResolved(id: string, resolved: boolean): Promise<void>;
  remove(id: string): Promise<void>;
  /** Saves a screenshot for a comment. Shared store only. */
  attachShot(id: string, image: string): Promise<void>;
}

// ── Storage ──────────────────────────────────────────────────────────────────

const API = "/api/comments";
/** What the app reports when Cloudflare Access hasn't identified anyone. */
const ANONYMOUS = "local@hiive.com";
const NAME_KEY = "prototype-comments:name";
const POSITION_KEY = "prototype-comments:position";

const merge = (comment: PrototypeComment, change: Partial<PrototypeComment>): PrototypeComment => ({
  ...comment,
  ...change,
});

/** Older saved comments predate replies and screenshots. */
const normalize = (c: PrototypeComment) =>
  merge(c, {
    parentId: typeof c.parentId === "string" ? c.parentId : null,
    hasShot: c.hasShot === true,
  });

function isComment(value: unknown): value is PrototypeComment {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    (v.kind === "comment" || v.kind === "heart") &&
    typeof v.text === "string" &&
    typeof v.selector === "string" &&
    typeof v.page === "string" &&
    typeof v.label === "string" &&
    typeof v.author === "string" &&
    typeof v.resolved === "boolean" &&
    typeof v.createdAt === "string" &&
    Array.isArray(v.likes)
  );
}

async function readJson(res: Response): Promise<unknown> {
  if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`comments API returned ${res.status}`);
  }
  const data: unknown = await res.json();
  return data;
}

/** The shared store. `name` is the typed name, used only when Access has no identity. */
function apiStore(name: () => string | null): Store {
  const headers = (): Record<string, string> => {
    const typed = name();
    return typed
      ? { "content-type": "application/json", "x-commenter-name": encodeURIComponent(typed) }
      : { "content-type": "application/json" };
  };
  return {
    kind: "shared",
    async list() {
      const data = await readJson(await fetch(API, { headers: headers() }));
      if (!Array.isArray(data)) {
        throw new TypeError("comments API returned something other than a list");
      }
      return data.filter(isComment).map(normalize);
    },
    async add(comment) {
      const data = await readJson(
        await fetch(API, { method: "POST", headers: headers(), body: JSON.stringify(comment) }),
      );
      if (!isComment(data)) {
        throw new TypeError("comments API returned an unexpected comment");
      }
      return normalize(data);
    },
    async toggleLike(id) {
      const data = await readJson(
        await fetch(`${API}/${encodeURIComponent(id)}/like`, {
          method: "POST",
          headers: headers(),
        }),
      );
      const { likes } = data as { likes?: unknown };
      return Array.isArray(likes) ? likes.filter((l): l is string => typeof l === "string") : [];
    },
    async setResolved(id, resolved) {
      await readJson(
        await fetch(`${API}/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: headers(),
          body: JSON.stringify({ resolved }),
        }),
      );
    },
    async remove(id) {
      await readJson(
        await fetch(`${API}/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers() }),
      );
    },
    async attachShot(id, image) {
      await readJson(
        await fetch(`${API}/${encodeURIComponent(id)}/shot`, {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify({ image }),
        }),
      );
    },
  };
}

function localStore(me: () => string): Store {
  const key = `prototype-comments:${location.host}`;
  const read = (): PrototypeComment[] => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(value) ? value.filter(isComment).map(normalize) : [];
    } catch {
      return [];
    }
  };
  const write = (list: PrototypeComment[]) => localStorage.setItem(key, JSON.stringify(list));
  const update = (id: string, change: (c: PrototypeComment) => void) => {
    const list = read();
    const hit = list.find((c) => c.id === id);
    if (hit) {
      change(hit);
    }
    write(list);
    return hit;
  };
  return {
    kind: "local",
    list: () => Promise.resolve(read()),
    add(comment) {
      const list = read();
      const author = me();
      const existing =
        comment.kind === "heart"
          ? list.find(
              (c) =>
                c.kind === "heart" &&
                c.author === author &&
                c.selector === comment.selector &&
                c.page === comment.page,
            )
          : null;
      if (existing) {
        return Promise.resolve(existing);
      }
      const saved: PrototypeComment = {
        ...comment,
        id: crypto.randomUUID(),
        author,
        resolved: false,
        createdAt: new Date().toISOString(),
        parentId: comment.parentId ?? null,
        hasShot: false,
        likes: [],
      };
      write([...list, saved]);
      return Promise.resolve(saved);
    },
    toggleLike(id) {
      const author = me();
      const hit = update(id, (c) => {
        c.likes = c.likes.includes(author)
          ? c.likes.filter((l) => l !== author)
          : [...c.likes, author];
      });
      return Promise.resolve(hit?.likes ?? []);
    },
    setResolved(id, resolved) {
      update(id, (c) => {
        c.resolved = resolved;
      });
      return Promise.resolve();
    },
    remove(id) {
      write(read().filter((c) => c.id !== id && c.parentId !== id));
      return Promise.resolve();
    },
    // Screenshots are too big for localStorage; local comments go without.
    attachShot: () => Promise.resolve(),
  };
}

function useCommentStore(author: string, typedName: string | null) {
  const [store, setStore] = useState<Store | null>(null);
  const [comments, setComments] = useState<PrototypeComment[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Read at request time, so typing a name doesn't need a new store.
  const authorRef = useRef(author);
  const nameRef = useRef(typedName);
  authorRef.current = author;
  nameRef.current = typedName;

  useEffect(() => {
    let cancelled = false;
    // Shared (D1) when the app has the comments API, this browser otherwise.
    const load = async () => {
      let picked = apiStore(() => nameRef.current);
      let list: PrototypeComment[] = [];
      try {
        list = await picked.list();
      } catch {
        picked = localStore(() => authorRef.current);
        list = await picked.list();
      }
      if (!cancelled) {
        setStore(picked);
        setComments(list);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!store) {
      return;
    }
    try {
      setComments(await store.list());
    } catch {
      // Keep what we have; the next refresh will try again.
    }
  }, [store]);

  const patch = useCallback(
    (id: string, change: Partial<PrototypeComment>) =>
      setComments((list) => list.map((c) => (c.id === id ? merge(c, change) : c))),
    [],
  );

  const add = useCallback(
    async (comment: NewComment, shot?: Promise<string | null>) => {
      if (!store) {
        return;
      }
      try {
        const saved = await store.add(comment);
        setComments((list) => (list.some((c) => c.id === saved.id) ? list : [...list, saved]));
        setError(null);
        const image = store.kind === "shared" && shot ? await shot : null;
        if (image) {
          await store.attachShot(saved.id, image);
          patch(saved.id, { hasShot: true });
        }
      } catch {
        setError("Couldn't save that. Try again.");
      }
    },
    [store, patch],
  );

  const toggleLike = useCallback(
    async (comment: PrototypeComment) => {
      const liked = comment.likes.includes(author);
      patch(comment.id, {
        likes: liked ? comment.likes.filter((l) => l !== author) : [...comment.likes, author],
      });
      try {
        patch(comment.id, { likes: (await store?.toggleLike(comment.id)) ?? [] });
      } catch {
        setError("Couldn't like that comment.");
        void refresh();
      }
    },
    [author, store, refresh, patch],
  );

  const setResolved = useCallback(
    async (id: string, resolved: boolean) => {
      patch(id, { resolved });
      try {
        await store?.setResolved(id, resolved);
      } catch {
        setError("Couldn't update that comment.");
        void refresh();
      }
    },
    [store, refresh, patch],
  );

  const remove = useCallback(
    async (id: string) => {
      setComments((list) => list.filter((c) => c.id !== id && c.parentId !== id));
      try {
        await store?.remove(id);
      } catch {
        setError("Couldn't delete that.");
        void refresh();
      }
    },
    [store, refresh],
  );

  return {
    kind: store?.kind ?? null,
    comments,
    error,
    refresh,
    add,
    toggleLike,
    setResolved,
    remove,
  };
}

// ── Elements ─────────────────────────────────────────────────────────────────

const UI_ATTR = "data-pc-ui";
const INTERACTIVE =
  "button, a[href], [role='button'], [role='tab'], [role='menuitem'], [role='checkbox'], [role='switch'], [role='option'], input, select, textarea, label";

/** Plain C, like Figma's comment tool. */
const SHORTCUT = "C";

/**
 * Where a letter key belongs to the page: menus, lists and selects jump to the
 * option starting with the letter typed, so C must keep doing that there.
 */
const TYPEAHEAD =
  "[role='menu'], [role='menubar'], [role='listbox'], [role='combobox'], [role='grid'], [role='tree'], [role='treegrid'], select";

const HOST_ATTR = "data-pc-host";

function isOwnUi(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`[${UI_ATTR}], [${HOST_ATTR}]`) !== null;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Is this C press the comment shortcut, rather than typing or picking? */
function isShortcut(e: KeyboardEvent): boolean {
  if (e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
    return false;
  }
  if (e.repeat || e.isComposing) {
    return false; // held down, or mid-way through an accented character
  }
  const { target } = e;
  return !isEditable(target) && !(target instanceof Element && target.closest(TYPEAHEAD));
}

/** Snap tiny targets (an icon, a span inside a button) to the thing people mean. */
function refine(el: Element): Element {
  const interactive = el.closest(INTERACTIVE);
  if (interactive) {
    return interactive;
  }
  if (el instanceof SVGElement) {
    return el.closest("svg") ?? el;
  }
  return el;
}

/** A selector that finds the element again. `data-comment-id="…"` wins if present. */
function selectorFor(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const anchor = node instanceof HTMLElement ? node.dataset.commentId : null;
    if (anchor) {
      parts.unshift(`[data-comment-id="${CSS.escape(anchor)}"]`);
      return parts.join(" > ");
    }
    const parent: Element | null = node.parentElement;
    if (!parent) {
      break;
    }
    const tag = node.tagName.toLowerCase();
    const siblings = [...parent.children].filter((c) => c.tagName === node?.tagName);
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(node) + 1})` : tag);
    node = parent;
  }
  return ["body", ...parts].join(" > ");
}

const KINDS: Record<string, string> = {
  a: "link",
  button: "button",
  input: "field",
  select: "dropdown",
  textarea: "text box",
  img: "image",
  svg: "icon",
  table: "table",
  thead: "table header",
  tr: "table row",
  td: "cell",
  th: "column header",
  ul: "list",
  ol: "list",
  li: "list item",
  nav: "navigation",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  p: "text",
  label: "label",
  form: "form",
  header: "header",
  footer: "footer",
  aside: "sidebar",
  section: "section",
  dialog: "dialog",
};

/** The element's text with a space between separate pieces ("Isabella Moreau isabella@…"). */
function textOf(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  let length = 0;
  while (walker.nextNode() && length < 80) {
    const piece = walker.currentNode.nodeValue?.trim() ?? "";
    if (piece) {
      parts.push(piece);
      length += piece.length + 1;
    }
  }
  return parts.join(" ");
}

/** A human label like `button "Grant discount"`. */
function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const kind = el.getAttribute("role") ?? KINDS[tag] ?? "area";
  const raw =
    el.getAttribute("aria-label") ??
    el.getAttribute("placeholder") ??
    el.getAttribute("alt") ??
    textOf(el);
  const text = raw.replaceAll(/\s+/g, " ").trim();
  return text ? `${kind} "${text.length > 40 ? `${text.slice(0, 40)}…` : text}"` : kind;
}

function find(selector: string): Element | null {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

function rectOf(el: Element | null): DOMRect | null {
  if (!el?.isConnected) {
    return null;
  }
  const r = el.getBoundingClientRect();
  return r.width === 0 && r.height === 0 ? null : r;
}

const currentPage = () => location.pathname + location.search;
const samePath = (page: string) => page.split("?")[0] === location.pathname;

// ── People & formatting ──────────────────────────────────────────────────────

// People are an Access email (`jordan.lee@hiive.com`) or, with no Access, the
// name they typed (`Jordan Lee`).
const isEmail = (who: string) => who.includes("@");

/** `jordan.lee@hiive.com` → `jordan.lee`, like a handle. Typed names stay as typed. */
function handle(who: string): string {
  return isEmail(who) ? (who.split("@")[0] ?? who).toLowerCase() : who;
}

function fullName(who: string): string {
  if (!isEmail(who)) {
    return who;
  }
  return handle(who)
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(" ");
}

function initials(who: string): string {
  const words = handle(who)
    .split(/[\s._-]+/)
    .filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

const AVATAR_COLORS = [
  "#f56040",
  "#c13584",
  "#833ab4",
  "#405de6",
  "#fd1d1d",
  "#fcaf45",
  "#5851db",
  "#e1306c",
];

function avatarColor(email: string): string {
  let hash = 0;
  for (const ch of email) {
    hash = Math.imul(hash, 31) + (ch.codePointAt(0) ?? 0);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length] ?? "#c13584";
}

/** Instagram-style: now, 5m, 3h, 2d, 4w. */
function shortAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) {
    return "now";
  }
  const steps: [number, string][] = [
    [604_800, "w"],
    [86_400, "d"],
    [3600, "h"],
    [60, "m"],
  ];
  for (const [size, unit] of steps) {
    if (s >= size) {
      return `${Math.floor(s / size)}${unit}`;
    }
  }
  return "now";
}

function likedBy(likes: string[], me: string): string {
  const names = likes.map((l) => (l === me ? "you" : handle(l)));
  if (names.length === 0) {
    return "";
  }
  if (names.length === 1) {
    return `Liked by ${names[0]}`;
  }
  return `Liked by ${names[0]} and ${names.length - 1} other${names.length > 2 ? "s" : ""}`;
}

function toMarkdown(comments: PrototypeComment[], title: string): string {
  const notes = comments.filter((c) => c.kind === "comment" && !c.parentId);
  const repliesTo = (id: string) => comments.filter((c) => c.parentId === id);
  const hearts = comments.filter((c) => c.kind === "heart");
  const open = notes.filter((c) => !c.resolved);
  const resolved = notes.filter((c) => c.resolved);
  const lines = [
    `# Comments on ${title}`,
    "",
    `${location.origin} · exported ${new Date().toLocaleString()} · ${open.length} open, ${resolved.length} resolved, ${hearts.length} hearts`,
    "",
  ];
  const section = (heading: string, list: PrototypeComment[]) => {
    if (list.length === 0) {
      return;
    }
    lines.push(`## ${heading}`, "");
    for (const [i, c] of list.entries()) {
      const likes =
        c.likes.length > 0 ? ` · ♥ ${c.likes.length} (${c.likes.map(handle).join(", ")})` : "";
      lines.push(
        `${i + 1}. **${c.label}** on \`${c.page}\` · ${fullName(c.author)}, ${new Date(c.createdAt).toLocaleString()}${likes}`,
        ...c.text.split("\n").map((l) => `   > ${l}`),
        ...repliesTo(c.id).map(
          (r) =>
            `   - ↳ **${fullName(r.author)}**: ${r.text.replaceAll("\n", " ")}${r.likes.length > 0 ? ` · ♥ ${r.likes.length}` : ""}`,
        ),
        `   Element: \`${c.selector}\`${c.viewport ? ` · viewport ${c.viewport}` : ""}`,
        ...(c.hasShot ? [`   Screenshot: ${location.origin}${API}/${c.id}/shot`] : []),
        "",
      );
    }
  };
  section("Open", open);
  section("Resolved", resolved);
  if (hearts.length > 0) {
    const byElement = new Map<string, PrototypeComment[]>();
    for (const h of hearts) {
      byElement.set(`${h.label} on \`${h.page}\``, [
        ...(byElement.get(`${h.label} on \`${h.page}\``) ?? []),
        h,
      ]);
    }
    lines.push("## Hearts", "");
    for (const [where, list] of byElement) {
      lines.push(
        `- ♥ ${list.length} · **${where}** · ${list.map((h) => handle(h.author)).join(", ")}`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `comments-${new Date().toISOString().slice(0, 10)}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Copies, or downloads a .md file when the browser blocks the clipboard. */
async function copyText(text: string): Promise<"copied" | "downloaded"> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    download(text);
    return "downloaded";
  }
}

// ── Screenshots ──────────────────────────────────────────────────────────────

const SHOT_WIDTH = 1280;
const SHOT_LIMIT = 1_400_000;

/**
 * What the reviewer sees right now (the viewport, without this layer), with
 * the element they picked outlined. A JPEG data URL, or null if it fails.
 */
function finishShot(canvas: HTMLCanvasElement): string | null {
  let image = canvas.toDataURL("image/jpeg", 0.75);
  if (image.length > SHOT_LIMIT) {
    image = canvas.toDataURL("image/jpeg", 0.45);
  }
  return image.length > SHOT_LIMIT ? null : image;
}

async function captureShot(el: Element | null): Promise<string | null> {
  try {
    const target = el?.getBoundingClientRect() ?? null;
    const { innerWidth: w, innerHeight: h, scrollX, scrollY } = globalThis;
    const scale = Math.min(1, SHOT_WIDTH / w);
    // A modal in the browser's top layer is drawn on its own, over its backdrop:
    // in a copy of the page it would lose its place and its dimmed background.
    const modal = topModal();
    const keep = (node: Node) =>
      !(
        node instanceof Element &&
        (node === modal || node.classList.contains("pc-root") || node.hasAttribute(UI_ATTR))
      );
    const page = await domToCanvas(document.documentElement, {
      scale,
      backgroundColor: "#ffffff",
      filter: keep,
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }
    ctx.drawImage(
      page,
      scrollX * scale,
      scrollY * scale,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    if (modal) {
      ctx.fillStyle = getComputedStyle(modal, "::backdrop").backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const box = modal.getBoundingClientRect();
      const shot = await domToCanvas(modal, {
        scale,
        filter: (node) => node === modal || keep(node),
      });
      ctx.drawImage(shot, box.left * scale, box.top * scale, box.width * scale, box.height * scale);
    }
    if (!target) {
      return finishShot(canvas); // a general comment: just the view
    }
    // The picked element: soft blue wash and outline, like in comment mode.
    const pad = 4;
    const box = [
      (target.left - pad) * scale,
      (target.top - pad) * scale,
      (target.width + pad * 2) * scale,
      (target.height + pad * 2) * scale,
    ] as const;
    ctx.fillStyle = "rgb(0 149 246 / 12%)";
    ctx.fillRect(...box);
    ctx.strokeStyle = "#0095f6";
    ctx.lineWidth = 3;
    ctx.strokeRect(...box);
    return finishShot(canvas);
  } catch {
    return null;
  }
}

// ── Pieces ───────────────────────────────────────────────────────────────────

/**
 * The latest value, for a timer that must not restart when the parent
 * re-renders (in comment mode that's every frame). A timer keyed on an inline
 * callback would never fire, and its element would linger and replay later.
 */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

function useEveryFrame(active: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) {
      return;
    }
    let id = 0;
    const loop = () => {
      setTick((n) => (n + 1) % 1_000_000);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

type IconName =
  | "heart"
  | "heartFilled"
  | "chat"
  | "send"
  | "download"
  | "close"
  | "check"
  | "pin"
  | "target";

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, string> = {
    heart:
      "M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 6.9 4.5c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.5 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z",
    heartFilled:
      "M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 6.9 4.5c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.5 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z",
    chat: "M20.7 16.3A9 9 0 1 0 17 19.9L21 21z",
    send: "M22 3 9.2 10.1M22 3l-7 18-3.8-8.9L2 8.6z",
    download: "M12 4v11M7 10l5 5 5-5M5 20h14",
    close: "M6 6l12 12M18 6L6 18",
    check: "M5 12.5l4.5 4.5L19 7.5",
    pin: "M12 21s-6-5.4-6-11a6 6 0 1 1 12 0c0 5.6-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    target: "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  };
  const filled = name === "heartFilled";
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

function Avatar({
  email,
  size = 32,
  ring = false,
}: {
  email: string;
  size?: number;
  ring?: boolean;
}) {
  const face = (
    <span
      className="pc-avatar"
      style={{
        width: size,
        height: size,
        background: avatarColor(email),
        fontSize: Math.round(size * 0.38),
      }}
      title={fullName(email)}
    >
      {initials(email)}
    </span>
  );
  return ring ? <span className="pc-ring">{face}</span> : face;
}

function HeartButton({
  liked,
  onToggle,
  size = 14,
  label,
}: {
  liked: boolean;
  onToggle: () => void;
  size?: number;
  label: string;
}) {
  const [popKey, setPopKey] = useState(0);
  return (
    <button
      type="button"
      className={`pc-heart${liked ? " is-liked" : ""}`}
      aria-label={label}
      aria-pressed={liked}
      onClick={() => {
        if (!liked) {
          setPopKey((n) => n + 1);
        }
        onToggle();
      }}
    >
      <span key={popKey} className={popKey > 0 ? "pc-pop" : "pc-still"}>
        <Icon name={liked ? "heartFilled" : "heart"} size={size} />
      </span>
    </button>
  );
}

function Outline({ rect, label, flash }: { rect: DOMRect; label?: string; flash?: boolean }) {
  return (
    <div
      className={`pc-outline${flash ? " is-flash" : ""}`}
      style={{
        left: rect.left - 3,
        top: rect.top - 3,
        width: rect.width + 6,
        height: rect.height + 6,
      }}
    >
      {label ? (
        <span className={`pc-outline-label${rect.top < 30 ? " is-below" : ""}`}>{label}</span>
      ) : null}
    </div>
  );
}

interface ComposerTarget {
  el: Element;
  selector: string;
  label: string;
  key: number;
}

const COMPOSER_W = 340;
const COMPOSER_H = 104;

function Composer({
  target,
  author,
  draftRef,
  onSubmit,
  onCancel,
}: {
  target: ComposerTarget;
  author: string;
  draftRef: MutableRefObject<string>;
  onSubmit: (text: string, from: { x: number; y: number }) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  const rect = rectOf(target.el);
  if (!rect) {
    return null;
  }
  const left = Math.min(Math.max(12, rect.left), globalThis.innerWidth - COMPOSER_W - 12);
  let top = rect.bottom + 10;
  if (top + COMPOSER_H > globalThis.innerHeight - 80) {
    top = Math.max(12, rect.top - COMPOSER_H - 10);
  }

  const send = () => {
    const trimmed = text.trim();
    if (trimmed) {
      onSubmit(trimmed, { x: left, y: top });
    }
  };

  return (
    <div className="pc-composer" style={{ left, top, width: COMPOSER_W }} {...{ [UI_ATTR]: "" }}>
      <div className="pc-composer-target">
        <Icon name="pin" size={12} /> <span className="pc-composer-label">{target.label}</span>
      </div>
      <div className="pc-composer-row">
        <Avatar email={author} size={28} />
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          placeholder="Add a comment…"
          onChange={(e) => {
            setText(e.target.value);
            draftRef.current = e.target.value;
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
        />
        <button type="button" className="pc-post" disabled={!text.trim()} onClick={send}>
          Post
        </button>
      </div>
    </div>
  );
}

function Flyer({
  text,
  author,
  from,
  to,
  onDone,
}: {
  text: string;
  author: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  onDone: () => void;
}) {
  const [go, setGo] = useState(false);
  const done = useLatest(onDone);
  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setGo(true));
    });
    const fallback = setTimeout(() => done.current(), 900);
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      clearTimeout(fallback);
    };
  }, [done]);
  return (
    <div
      className="pc-flyer"
      style={{
        left: from.x,
        top: from.y,
        transform: go ? `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(0.25)` : "none",
        opacity: go ? 0.3 : 1,
      }}
      onTransitionEnd={(e) => {
        if (e.propertyName === "transform") {
          onDone();
        }
      }}
    >
      <Avatar email={author} size={22} />
      <span>
        <b>{handle(author)}</b> {text}
      </span>
    </div>
  );
}

function HeartBurst({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  const done = useLatest(onDone);
  useEffect(() => {
    const id = setTimeout(() => done.current(), 900);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div className="pc-burst" style={{ left: x, top: y }}>
      <Icon name="heartFilled" size={72} />
    </div>
  );
}

// ── Moving the tray ──────────────────────────────────────────────────────────

/** Sideways offset from centre and distance from the bottom edge, in px. */
interface TrayOffset {
  x: number;
  bottom: number;
}

const DEFAULT_OFFSET: TrayOffset = { x: 0, bottom: 16 };
const clamp = (value: number, min: number, max: number) => Math.max(Math.min(value, max), min);

function readOffset(): TrayOffset {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null");
    const { x, bottom } = (value ?? {}) as Partial<TrayOffset>;
    return typeof x === "number" && typeof bottom === "number" ? { x, bottom } : DEFAULT_OFFSET;
  } catch {
    return DEFAULT_OFFSET;
  }
}

/**
 * Drag the pill, or the open panel by its header, anywhere on screen. The spot
 * is remembered in this browser. A press that moves less than a few pixels is
 * still a click.
 */
function useDraggableTray(layoutKey: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState<TrayOffset>(readOffset);
  const drag = useRef<{ x: number; y: number; start: TrayOffset; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  const fit = useCallback((o: TrayOffset): TrayOffset => {
    const el = ref.current;
    if (!el) {
      return o;
    }
    const maxX = Math.max((globalThis.innerWidth - el.offsetWidth) / 2, 0);
    return {
      x: clamp(o.x, -maxX, maxX),
      bottom: clamp(o.bottom, 0, Math.max(globalThis.innerHeight - el.offsetHeight, 0)),
    };
  }, []);

  // Keep it on screen when the panel opens or the window shrinks.
  useLayoutEffect(() => {
    const refit = () =>
      setOffset((current) => {
        const next = fit(current);
        return next.x === current.x && next.bottom === current.bottom ? current : next;
      });
    refit();
    globalThis.addEventListener("resize", refit);
    return () => globalThis.removeEventListener("resize", refit);
  }, [fit, layoutKey]);

  const end = () => {
    const d = drag.current;
    justDragged.current = d?.moved ?? false;
    drag.current = null;
    document.documentElement.classList.remove("pc-dragging");
    if (d?.moved) {
      setOffset((current) => {
        localStorage.setItem(POSITION_KEY, JSON.stringify(current));
        return current;
      });
    }
  };

  const handle = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      // Buttons inside the header stay plain buttons.
      const button = (e.target as Element).closest("button");
      if (e.button !== 0 || (button && button !== e.currentTarget)) {
        return;
      }
      drag.current = { x: e.clientX, y: e.clientY, start: offset, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) {
        return;
      }
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 4) {
        return;
      }
      d.moved = true;
      document.documentElement.classList.add("pc-dragging");
      setOffset(fit({ x: d.start.x + dx, bottom: d.start.bottom - dy }));
    },
    onPointerUp: end,
    onPointerCancel: end,
  };

  /** True once, right after a drag, so letting go of the pill doesn't also open it. */
  const consumeDrag = () => {
    const dragged = justDragged.current;
    justDragged.current = false;
    return dragged;
  };

  return {
    ref,
    style: { left: `calc(50% + ${offset.x}px)`, bottom: offset.bottom },
    handle,
    consumeDrag,
  };
}

// ── Names, replies, rows ─────────────────────────────────────────────────────

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function NamePrompt({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);
  const trimmed = name.replaceAll(/\s+/g, " ").trim();
  return (
    <div
      className="pc-scrim"
      {...{ [UI_ATTR]: "" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <form
        className="pc-name"
        aria-label="Your name"
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed) {
            onSave(trimmed);
          }
        }}
      >
        <Avatar email={trimmed || "?"} size={64} ring />
        <div className="pc-name-title">What&rsquo;s your name?</div>
        <div className="pc-name-sub">
          So your teammates know who left each comment. You&rsquo;ll only be asked once.
        </div>
        <input
          ref={inputRef}
          className="pc-name-input"
          value={name}
          maxLength={40}
          placeholder="Your name"
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
        />
        <button type="submit" className="pc-name-btn" disabled={!trimmed}>
          Start commenting
        </button>
      </form>
    </div>
  );
}

interface ReplyTarget {
  parent: PrototypeComment;
  /** Who you tapped Reply on: the parent's author, or someone in the thread. */
  to: string;
  key: number;
}

function ReplyBox({
  me,
  target,
  onSend,
  onCancel,
}: {
  me: string;
  target: ReplyTarget;
  onSend: (text: string) => void;
  onCancel: () => void;
}) {
  // Replying inside a thread starts with @name, like Instagram.
  const [text, setText] = useState(
    target.to === target.parent.author ? "" : `@${handle(target.to)} `,
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = inputRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const send = () => {
    const trimmed = text.trim();
    if (trimmed) {
      onSend(trimmed);
    }
  };
  return (
    <div className="pc-reply">
      <div className="pc-reply-bar">
        <span>
          Replying to <b>{handle(target.to)}</b>
        </span>
        <button type="button" className="pc-icon-btn" aria-label="Cancel reply" onClick={onCancel}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="pc-reply-row">
        <Avatar email={me} size={32} />
        <div className="pc-reply-input">
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            placeholder={`Reply to ${handle(target.to)}…`}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 96)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              } else if (e.key === "Escape") {
                e.preventDefault();
                onCancel();
              }
            }}
          />
          <button type="button" className="pc-post" disabled={!text.trim()} onClick={send}>
            Post
          </button>
        </div>
      </div>
    </div>
  );
}

/** Comments on an element store this instead of a CSS path for general, whole-page comments. */
const GENERAL = "@page";

/** The panel's bottom box: a comment about the whole page, or pick an element. */
function PageComposer({
  me,
  onSend,
  onPick,
}: {
  me: string;
  onSend: (text: string) => void;
  onPick: () => void;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const send = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    onSend(trimmed);
    setText("");
    if (inputRef.current) {
      inputRef.current.style.height = "";
    }
  };
  return (
    <div className="pc-reply-row">
      <Avatar email={me} size={32} />
      <div className="pc-reply-input">
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          placeholder="Add a comment about this page…"
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 96)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        {text.trim() ? (
          <button type="button" className="pc-post" onClick={send}>
            Post
          </button>
        ) : (
          <button
            type="button"
            className="pc-pick"
            title={`Comment on something specific (${SHORTCUT})`}
            onClick={onPick}
          >
            <Icon name="target" size={16} />
            <kbd className="pc-kbd">{SHORTCUT}</kbd>
          </button>
        )}
      </div>
    </div>
  );
}

function CommentRow({
  comment: c,
  me,
  reply = false,
  focus = false,
  onGo,
  onLike,
  onReply,
  onResolve,
  onDelete,
  onShot,
}: {
  comment: PrototypeComment;
  me: string;
  reply?: boolean;
  focus?: boolean;
  onGo: () => void;
  onLike: () => void;
  onReply: () => void;
  onResolve?: () => void;
  onDelete: () => void;
  onShot?: () => void;
}) {
  const liked = c.likes.includes(me);
  return (
    <div className={`pc-item${reply ? " is-reply" : ""}${focus ? " is-focus" : ""}`}>
      <Avatar email={c.author} size={reply ? 24 : 28} ring={!reply} />
      <div className="pc-item-main">
        <button type="button" className="pc-item-text" title="Show on the page" onClick={onGo}>
          <b>{handle(c.author)}</b> {c.text}
        </button>
        {c.hasShot && onShot ? (
          <button
            type="button"
            className="pc-shot-thumb"
            aria-label="View screenshot"
            onClick={onShot}
          >
            <img src={`${API}/${encodeURIComponent(c.id)}/shot`} alt="" loading="lazy" />
          </button>
        ) : null}
        <div className="pc-item-meta">
          <span title={new Date(c.createdAt).toLocaleString()}>{shortAgo(c.createdAt)}</span>
          {c.likes.length > 0 ? (
            <span className="pc-strong" title={likedBy(c.likes, me)}>
              {c.likes.length} {c.likes.length === 1 ? "like" : "likes"}
            </span>
          ) : null}
          <button type="button" className="pc-meta-btn" onClick={onReply}>
            Reply
          </button>
          {onResolve ? (
            <button type="button" className="pc-meta-btn" onClick={onResolve}>
              {c.resolved ? "Reopen" : "Resolve"}
            </button>
          ) : null}
          {c.author === me ? (
            <button type="button" className="pc-meta-btn" onClick={onDelete}>
              Delete
            </button>
          ) : null}
        </div>
      </div>
      <HeartButton
        liked={liked}
        size={reply ? 12 : 14}
        label={liked ? "Unlike" : "Like"}
        onToggle={onLike}
      />
    </div>
  );
}

function ShotViewer({ comment, onClose }: { comment: PrototypeComment; onClose: () => void }) {
  const src = `${API}/${encodeURIComponent(comment.id)}/shot`;
  return (
    <div
      className="pc-scrim"
      {...{ [UI_ATTR]: "" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <figure className="pc-shot">
        <img src={src} alt={`What ${handle(comment.author)} saw when commenting`} />
        <figcaption className="pc-shot-caption">
          <Avatar email={comment.author} size={24} />
          <span className="pc-shot-text">
            <b>{handle(comment.author)}</b> {comment.text}
          </span>
          <a className="pc-link" href={src} target="_blank" rel="noreferrer">
            Full size
          </a>
          <button
            type="button"
            className="pc-icon-btn"
            aria-label="Close screenshot"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </figcaption>
      </figure>
    </div>
  );
}

/**
 * The signed-in email the page was served with. Read loosely, so it works
 * whether the app declares `__PROTOTYPE__` on globalThis or on Window.
 */
function bootstrapEmail(): string {
  const boot = (globalThis as { __PROTOTYPE__?: { email?: unknown } }).__PROTOTYPE__;
  return typeof boot?.email === "string" ? boot.email : "";
}

/** `?comments-skin=dopetycoon` previews a skin without a code change. */
function skinFromUrl(): string | null {
  return new URLSearchParams(location.search).get("comments-skin");
}

// ── Modals ───────────────────────────────────────────────────────────────────

/**
 * The open modal on top, if any. A native `<dialog>` opened with `showModal()`
 * sits in the browser's top layer, above every z-index, and freezes the rest of
 * the page, so the comment layer has to live inside it to be seen and used.
 */
function topModal(): HTMLDialogElement | null {
  const open = [...document.querySelectorAll("dialog[open]")].filter(
    (d): d is HTMLDialogElement => d instanceof HTMLDialogElement && d.matches(":modal"),
  );
  return open.at(-1) ?? null;
}

/**
 * Events from the comment layer that stop at its host. Library modals (Radix,
 * so Alloy's Dialog and Sheet) listen for these on the document: a press outside
 * closes the modal, focus outside is pulled back in, and wheel or touch outside
 * is blocked so the panel can't scroll. React still sees them: it listens on
 * the host itself.
 */
const SHIELDED_EVENTS = [
  "pointerdown",
  "mousedown",
  "focusin",
  "wheel",
  "touchstart",
  "touchmove",
  "keydown",
  "keyup",
];

/** Switch a one-off animation off for good, unless it holds its last frame. */
function stopReplay(target: EventTarget | null) {
  if (
    (target instanceof HTMLElement || target instanceof SVGElement) &&
    !getComputedStyle(target).animationFillMode.includes("forwards")
  ) {
    target.style.animation = "none";
  }
}

/** Before a move: finish any one-off animation still playing, so it won't restart. */
function settle(host: HTMLElement) {
  for (const animation of host.getAnimations({ subtree: true })) {
    const { effect } = animation;
    stopReplay(effect instanceof KeyframeEffect ? effect.target : null);
  }
}

/** The element the layer renders into: on the page, or inside the open modal. */
function useLayerHost(): { host: HTMLElement | null; modal: HTMLElement | null } {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [modal, setModal] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.setAttribute(HOST_ATTR, "");
    const stop = (e: Event) => e.stopPropagation();
    for (const type of SHIELDED_EVENTS) {
      el.addEventListener(type, stop);
    }
    // Moving the host (into a modal and back) would replay every animation in
    // it: the pill's count bump, a liked heart's pop… Switch each one-off
    // animation off once it has played. Ones that hold their last frame
    // (bursts, the heartbreak) go away with their element instead.
    el.addEventListener("animationend", (e) => stopReplay(e.target));
    // Moving the host keeps everything inside it (a half-typed comment too).
    const place = () => {
      const parent = topModal() ?? document.body;
      if (el.parentNode !== parent) {
        settle(el);
        (parent as ParentNode).append(el);
        setModal(parent === document.body ? null : parent); // cast: worker types shadow Element.append
      }
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    setHost(el);
    return () => {
      observer.disconnect();
      el.remove();
    };
  }, []);
  return { host, modal };
}

// ── Main ─────────────────────────────────────────────────────────────────────

const BLOCKED_EVENTS = [
  "pointerdown",
  "mousedown",
  "pointerup",
  "mouseup",
  "click",
  "dblclick",
  "auxclick",
  "contextmenu",
];
const DOUBLE_CLICK_MS = 240;
const COPY_LABEL = { copied: "Copied!", downloaded: "Downloaded" } as const;

interface Pin {
  key: string;
  x: number;
  y: number;
  kind: "comments" | "hearts";
  items: PrototypeComment[];
}

interface HeartBreakAt {
  key: number;
  x: number;
  y: number;
}

/**
 * Where on its element a heart was dropped, as fractions of the element's box
 * (`"0.42,0.8"`), kept in the heart's otherwise empty `text`. Hearts from before
 * this have no point and sit at the element's bottom-right corner.
 */
function fraction(v: number, size: number): number {
  return size > 0 ? Math.round(Math.min(1, Math.max(0, v / size)) * 1000) / 1000 : 0.5;
}

function heartPoint(el: Element, x: number, y: number): string {
  const r = el.getBoundingClientRect();
  return `${fraction(x - r.left, r.width)},${fraction(y - r.top, r.height)}`;
}

function parsePoint(text: string): { x: number; y: number } | null {
  const match = /^(\d*\.?\d+),(\d*\.?\d+)$/.exec(text);
  if (!match) {
    return null;
  }
  const [, x, y] = match;
  return { x: Number(x), y: Number(y) };
}

/** A white crack across the heart, shown when hovering your own heart pin. */
const CRACK = "M12.6 7.2 10.8 10.6l2.6 2.1-2.1 3.1 1 2.6";

/** Your heart, removed: it cracks in two and the halves fall away. */
function HeartBreak({ x, y }: { x: number; y: number }) {
  return (
    <div className="pc-heartbreak" style={{ left: x, top: y }} aria-hidden>
      <span className="pc-heartbreak-half is-left">
        <Icon name="heartFilled" size={18} />
      </span>
      <span className="pc-heartbreak-half is-right">
        <Icon name="heartFilled" size={18} />
      </span>
    </div>
  );
}

export function PrototypeComments({
  author: accessEmail = bootstrapEmail(),
  title,
  owners = [],
  skin = "instagram",
  screenshots = true,
}: {
  /** Who is commenting. Defaults to the Access email in `window.__PROTOTYPE__`. */
  author?: string;
  /** Heading for "Copy all". Defaults to the page title. */
  title?: string;
  /**
   * Emails that see Copy all / Download. Everyone else just sees the comments.
   * Empty means everyone. Locally (no Access) they always show.
   */
  owners?: string[];
  /** Look of the layer: "instagram" (built in) or a skin whose CSS the app imports. */
  skin?: string;
  /** Save a screenshot of the reviewer's view with each comment. */
  screenshots?: boolean;
}) {
  // No Access identity (local dev): use the name they type, asked for once.
  const anonymous = !accessEmail || accessEmail === ANONYMOUS;
  const [typedName, setTypedName] = useState(readName);
  const author = anonymous ? typedName || ANONYMOUS : accessEmail;
  const needsName = anonymous && !typedName;
  const canExport =
    anonymous ||
    owners.length === 0 ||
    owners.some((o) => o.trim().toLowerCase() === accessEmail.trim().toLowerCase());
  const [activeSkin] = useState(() => skinFromUrl() ?? skin);
  const { kind, comments, error, refresh, add, toggleLike, setResolved, remove } = useCommentStore(
    author,
    anonymous && typedName ? typedName : null,
  );

  const { host, modal } = useLayerHost();
  // While a modal is open, only what's inside it gets pins and outlines:
  // the rest of the page is behind it.
  const findVisible = (selector: string) => {
    const el = find(selector);
    return el && (!modal || modal.contains(el)) ? el : null;
  };
  const [mode, setMode] = useState(false);
  const [trail, setTrail] = useState<Element[]>([]);
  const [composer, setComposer] = useState<ComposerTarget | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [breaks, setBreaks] = useState<HeartBreakAt[]>([]);
  const [tab, setTab] = useState<"open" | "resolved" | "likes">("open");
  const [highlight, setHighlight] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ selector: string; key: number } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [flyer, setFlyer] = useState<{
    text: string;
    from: { x: number; y: number };
    key: number;
  } | null>(null);
  const [bursts, setBursts] = useState<{ x: number; y: number; key: number }[]>([]);
  const [bump, setBump] = useState(0);
  const [copied, setCopied] = useState<"copied" | "downloaded" | null>(null);
  const [askingName, setAskingName] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [viewing, setViewing] = useState<PrototypeComment | null>(null);
  /** The screenshot taken when the composer opened, so it shows the page as they saw it. */
  const shotRef = useRef<Promise<string | null> | null>(null);
  const tray = useDraggableTray(`${trayOpen}|${mode}|${replyTo ? "reply" : ""}`);
  /** What to do once they've told us their name. */
  const afterName = useRef<(() => void) | null>(null);
  const needsNameRef = useRef(needsName);
  needsNameRef.current = needsName;
  const viewingRef = useRef(viewing);
  viewingRef.current = viewing;
  const screenshotsRef = useRef(screenshots);
  screenshotsRef.current = screenshots;

  const pillRef = useRef<HTMLButtonElement>(null);
  const draftRef = useRef("");
  const clickTimer = useRef(0);
  const modeRef = useRef(mode);
  const trailRef = useRef(trail);
  const composerRef = useRef(composer);
  const trayOpenRef = useRef(trayOpen);
  const commentsRef = useRef(comments);
  modeRef.current = mode;
  trailRef.current = trail;
  composerRef.current = composer;
  trayOpenRef.current = trayOpen;
  commentsRef.current = comments;

  const notes = useMemo(
    () => comments.filter((c) => c.kind === "comment" && !c.parentId),
    [comments],
  );
  /** Replies by the comment they answer, oldest first. */
  const repliesTo = useMemo(() => {
    const byParent = new Map<string, PrototypeComment[]>();
    for (const c of comments) {
      if (c.parentId) {
        byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
      }
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    return byParent;
  }, [comments]);
  const hearts = useMemo(() => comments.filter((c) => c.kind === "heart"), [comments]);
  const openCount = notes.filter((c) => !c.resolved).length;
  const shown = notes
    .filter((c) => (tab === "open" ? !c.resolved : c.resolved))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  /** Hearts grouped by element, most-loved first. */
  const heartGroups = useMemo(() => {
    const groups = new Map<string, PrototypeComment[]>();
    for (const h of hearts) {
      const key = `${h.page.split("?")[0]}|${h.selector}`;
      groups.set(key, [...(groups.get(key) ?? []), h]);
    }
    return [...groups.values()].sort((a, b) => b.length - a.length);
  }, [hearts]);

  const closeComposer = useCallback(() => {
    setComposer(null);
    draftRef.current = "";
    shotRef.current = null;
  }, []);

  /** Runs `action` now, or after asking for their name if we don't know it yet. */
  const withName = useCallback((action: () => void) => {
    if (needsNameRef.current) {
      afterName.current = action;
      setAskingName(true);
      return;
    }
    action();
  }, []);

  // Once the name is saved (and the store can send it), do what they were doing.
  useEffect(() => {
    if (needsName || !afterName.current) {
      return;
    }
    const action = afterName.current;
    afterName.current = null;
    action();
  }, [needsName]);

  const saveName = (name: string) => {
    localStorage.setItem(NAME_KEY, name);
    setTypedName(name);
    setAskingName(false);
  };

  const toggleMode = useCallback(
    (next?: boolean) => {
      const on = next ?? !modeRef.current;
      if (on && needsNameRef.current) {
        withName(() => setMode(true));
        return;
      }
      setMode(on);
      if (!on) {
        setTrail([]);
        closeComposer();
      }
    },
    [closeComposer, withName],
  );

  const openTray = useCallback(
    (open: boolean) => {
      setTrayOpen(open);
      if (open) {
        void refresh();
      }
    },
    [refresh],
  );

  const heartElement = useCallback(
    (el: Element, at: { x: number; y: number }) => {
      const selector = selectorFor(el);
      const mine = commentsRef.current.some(
        (c) =>
          c.kind === "heart" && c.author === author && c.selector === selector && samePath(c.page),
      );
      if (mine) {
        return; // double-click only ever adds a heart
      }
      setBump((n) => n + 1);
      void add({
        kind: "heart",
        page: currentPage(),
        selector,
        label: describe(el),
        text: heartPoint(el, at.x, at.y), // pinned right where they double-clicked
        viewport: `${globalThis.innerWidth}×${globalThis.innerHeight}`,
      });
    },
    [add, author],
  );

  // Keyboard: C toggles, Esc backs out, ↑ / ↓ widen or narrow the pick.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e)) {
        e.preventDefault();
        toggleMode();
        return;
      }
      if (
        e.key === "Escape" &&
        (modeRef.current ||
          composerRef.current ||
          viewingRef.current ||
          trayOpenRef.current ||
          isOwnUi(e.target))
      ) {
        // Ours: don't let it close a modal underneath too.
        e.preventDefault();
      }
      if (e.key === "Escape" && isOwnUi(e.target) && isEditable(e.target)) {
        return; // the reply box or name field handles its own Esc
      }
      if (e.key === "Escape" && viewingRef.current) {
        e.preventDefault();
        setViewing(null);
        return;
      }
      if (e.key === "Escape" && !composerRef.current) {
        if (modeRef.current) {
          e.preventDefault();
          toggleMode(false);
        } else if (trayOpenRef.current) {
          setTrayOpen(false);
        }
        return;
      }
      if (!modeRef.current || composerRef.current) {
        return;
      }
      const { current } = trailRef;
      const top = current.at(-1);
      if (!top) {
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const parent = top.parentElement;
        if (parent && parent !== document.body && parent !== document.documentElement) {
          setTrail([...current, parent]);
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (current.length > 1) {
          setTrail(current.slice(0, -1));
        }
      }
    };
    globalThis.addEventListener("keydown", onKey, true);
    return () => globalThis.removeEventListener("keydown", onKey, true);
  }, [toggleMode]);

  // A modal that traps focus pulls it back when it moves into the comment box.
  // Remember where it was, and hand it back once the comment box or panel closes
  // (so Esc and Tab keep working in the modal).
  const pageFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const keep = (e: FocusEvent) => {
      if (!isOwnUi(e.target) && isOwnUi(e.relatedTarget)) {
        pageFocusRef.current = e.target instanceof HTMLElement ? e.target : null;
        e.stopImmediatePropagation();
      }
    };
    globalThis.addEventListener("focusout", keep, true);
    return () => globalThis.removeEventListener("focusout", keep, true);
  }, []);
  useEffect(() => {
    const saved = pageFocusRef.current;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (saved && lost && saved.isConnected) {
      saved.focus({ preventScroll: true });
    }
    if (!isOwnUi(document.activeElement)) {
      pageFocusRef.current = null;
    }
  }, [composer, trayOpen, replyTo, mode]);

  // Comment mode: hover picks; click opens the composer; double-click hearts.
  // Nothing reaches the page underneath.
  useEffect(() => {
    if (!mode) {
      return;
    }
    const root = document.documentElement;
    root.classList.add("pc-commenting");

    const onMove = (e: MouseEvent) => {
      if (composerRef.current) {
        return;
      }
      if (!(e.target instanceof Element) || isOwnUi(e.target)) {
        if (trailRef.current.length > 0) {
          setTrail([]);
        }
        return;
      }
      const el = refine(e.target);
      if (trailRef.current[0] !== el) {
        setTrail([el]);
      }
    };

    const pick = (target: Element) => {
      if (composerRef.current && draftRef.current.trim()) {
        return null;
      }
      return composerRef.current ? refine(target) : (trailRef.current.at(-1) ?? refine(target));
    };

    const block = (e: Event) => {
      if (isOwnUi(e.target)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (!(e.target instanceof Element) || !(e instanceof MouseEvent)) {
        return;
      }
      if (e.type === "dblclick") {
        clearTimeout(clickTimer.current);
        const el = pick(e.target) ?? refine(e.target);
        closeComposer();
        setBursts((list) => [...list, { x: e.clientX, y: e.clientY, key: Date.now() }]);
        heartElement(el, { x: e.clientX, y: e.clientY });
        return;
      }
      if (e.type !== "click") {
        return;
      }
      if (composerRef.current && draftRef.current.trim()) {
        document
          .querySelector(".pc-composer")
          ?.animate(
            [
              { transform: "translateX(0)" },
              { transform: "translateX(-6px)" },
              { transform: "translateX(6px)" },
              { transform: "translateX(0)" },
            ],
            { duration: 240 },
          );
        return;
      }
      if (e.detail > 1) {
        return; // second click of a double-click
      }
      const el = pick(e.target);
      clearTimeout(clickTimer.current);
      clickTimer.current = globalThis.setTimeout(() => {
        if (!el) {
          return;
        }
        setTrail([el]);
        // Start the screenshot now, so it shows the page as they saw it.
        shotRef.current = screenshotsRef.current ? captureShot(el) : null;
        setComposer({ el, selector: selectorFor(el), label: describe(el), key: Date.now() });
      }, DOUBLE_CLICK_MS);
    };

    globalThis.addEventListener("mousemove", onMove, true);
    for (const type of BLOCKED_EVENTS) {
      globalThis.addEventListener(type, block, true);
    }
    return () => {
      clearTimeout(clickTimer.current);
      root.classList.remove("pc-commenting");
      globalThis.removeEventListener("mousemove", onMove, true);
      for (const type of BLOCKED_EVENTS) {
        globalThis.removeEventListener(type, block, true);
      }
    };
  }, [mode, closeComposer, heartElement]);

  useEffect(() => {
    if (!flash) {
      return;
    }
    const id = setTimeout(() => setFlash(null), 1400);
    return () => clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const id = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const submit = (text: string, from: { x: number; y: number }) => {
    const target = composerRef.current;
    if (!target) {
      return;
    }
    const shot = shotRef.current;
    closeComposer();
    setTrail([]);
    setFlyer({ text, from, key: Date.now() });
    const comment: NewComment = {
      kind: "comment",
      page: currentPage(),
      selector: target.selector,
      label: target.label,
      text,
      viewport: `${globalThis.innerWidth}×${globalThis.innerHeight}`,
    };
    void (shot ? add(comment, shot) : add(comment));
  };

  const landFlyer = useCallback(() => {
    setFlyer(null);
    setBump((n) => n + 1);
  }, []);

  const goTo = (c: PrototypeComment) => {
    if (!samePath(c.page)) {
      location.assign(c.page);
      return;
    }
    const el = find(c.selector);
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      setFlash({ selector: c.selector, key: Date.now() });
    }
  };

  const exportAll = async () =>
    setCopied(await copyText(toMarkdown(comments, title ?? document.title)));

  // ── Overlay geometry (re-measured every frame while something is drawn) ──
  // Pins only while commenting, so they never pop in and out over the prototype
  // (a modal opening, a page changing) while people are just using it.
  const showPins = mode;
  const hovered = composer ? null : (trail.at(-1) ?? null);
  const pinSources = showPins
    ? comments.filter((c) => samePath(c.page) && !c.resolved && !c.parentId)
    : [];
  useEveryFrame(
    Boolean(
      hovered ||
      composer ||
      highlight ||
      flash ||
      flyer ||
      bursts.length > 0 ||
      pinSources.length > 0,
    ),
  );

  const hoveredRect = rectOf(hovered);
  const composerRect = composer ? rectOf(composer.el) : null;
  const highlightRect = highlight ? rectOf(findVisible(highlight)) : null;
  const flashRect = flash ? rectOf(findVisible(flash.selector)) : null;

  const pins: Pin[] = [];
  const grouped = new Map<string, Pin>();
  for (const c of pinSources) {
    const pinKind = c.kind === "heart" ? "hearts" : "comments";
    const point = pinKind === "hearts" ? parsePoint(c.text) : null;
    // Hearts with a drop point get a pin each; older ones share the corner.
    const key = point ? `heart|${c.id}` : `${pinKind}|${c.selector}`;
    const existing = grouped.get(key);
    const r = existing ? null : rectOf(findVisible(c.selector));
    if (existing) {
      existing.items.push(c);
    } else if (r && r.bottom >= 0 && r.top <= globalThis.innerHeight) {
      let x = Math.min(r.right, globalThis.innerWidth - 16) - (pinKind === "hearts" ? 0 : 6);
      let y = Math.max(r.top, 16) + (pinKind === "hearts" ? r.height : 0);
      if (point) {
        x = r.left + point.x * r.width;
        y = r.top + point.y * r.height;
      }
      const pin: Pin = { key, kind: pinKind, items: [c], x, y };
      grouped.set(key, pin);
      pins.push(pin);
    }
  }

  const pillRect = pillRef.current?.getBoundingClientRect();
  const flyTo = pillRect
    ? { x: pillRect.left + pillRect.width / 2 - 40, y: pillRect.top }
    : { x: globalThis.innerWidth / 2, y: globalThis.innerHeight - 40 };

  const focusComment = (id: string) => {
    openTray(true);
    setTab("open");
    setFocusId(id);
    requestAnimationFrame(() =>
      document.querySelector(`#pc-item-${CSS.escape(id)}`)?.scrollIntoView({ block: "nearest" }),
    );
  };

  const postGeneral = (text: string) =>
    withName(() => {
      setBump((n) => n + 1);
      setTab("open");
      const comment: NewComment = {
        kind: "comment",
        page: currentPage(),
        selector: GENERAL,
        label: "General",
        text,
        viewport: `${globalThis.innerWidth}×${globalThis.innerHeight}`,
      };
      void (screenshots ? add(comment, captureShot(null)) : add(comment));
    });

  const startReply = (parent: PrototypeComment, to: string) =>
    withName(() => {
      setExpanded((list) => (list.includes(parent.id) ? list : [...list, parent.id]));
      setReplyTo({ parent, to, key: Date.now() });
    });

  const sendReply = (text: string) => {
    if (!replyTo) {
      return;
    }
    const { parent } = replyTo;
    setReplyTo(null);
    setBump((n) => n + 1);
    void add({
      kind: "comment",
      parentId: parent.id,
      page: parent.page,
      selector: parent.selector,
      label: parent.label,
      text,
      viewport: `${globalThis.innerWidth}×${globalThis.innerHeight}`,
    });
  };

  const toggleThread = (id: string) =>
    setExpanded((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  // Clicking your own heart pin takes your heart back, with a heartbreak.
  const unheart = (heart: PrototypeComment, x: number, y: number) => {
    const at = { key: Date.now(), x, y };
    setBreaks((list) => [...list, at]);
    globalThis.setTimeout(() => setBreaks((list) => list.filter((b) => b !== at)), 800);
    void remove(heart.id);
  };

  const deleteComment = (c: PrototypeComment) => {
    setHighlight(null);
    if (replyTo?.parent.id === c.id) {
      setReplyTo(null);
    }
    void remove(c.id);
  };

  if (!host) {
    return null;
  }

  return createPortal(
    <div className="pc-root" data-skin={activeSkin}>
      {hoveredRect && hovered ? (
        <Outline
          rect={hoveredRect}
          label={`${describe(hovered)}${trail.length > 1 ? `  ↑${trail.length - 1}` : ""}`}
        />
      ) : null}
      {composerRect ? <Outline rect={composerRect} /> : null}
      {highlightRect ? <Outline rect={highlightRect} /> : null}
      {flashRect && flash ? <Outline key={flash.key} rect={flashRect} flash /> : null}

      {pins.map((pin) => {
        if (pin.kind === "hearts") {
          const mine = pin.items.find((h) => h.author === author);
          const others = pin.items.filter((h) => h !== mine).map((h) => handle(h.author));
          return (
            <button
              key={pin.key}
              type="button"
              className={`pc-pin-heart${mine ? " is-mine" : ""}`}
              style={{ left: pin.x, top: pin.y }}
              title={
                mine
                  ? `Your heart${others.length > 0 ? ` (and ${others.join(", ")})` : ""} · click to remove`
                  : `Hearted by ${others.join(", ")}`
              }
              aria-label={mine ? "Remove your heart" : "Hearts"}
              {...{ [UI_ATTR]: "" }}
              onClick={() => {
                if (mine) {
                  unheart(mine, pin.x, pin.y);
                } else {
                  openTray(true);
                  setTab("likes");
                }
              }}
            >
              <span className="pc-pin-heart-icon">
                <Icon name="heartFilled" size={12} />
                <svg className="pc-crack" viewBox="0 0 24 24" width={12} height={12} aria-hidden>
                  <path d={CRACK} />
                </svg>
              </span>
              {pin.items.length}
            </button>
          );
        }
        return (
          <button
            key={pin.key}
            type="button"
            className={`pc-pin${pin.items.some((c) => c.id === focusId) ? " is-focus" : ""}`}
            style={{ left: pin.x, top: pin.y }}
            title={pin.items.map((c) => `${handle(c.author)}: ${c.text}`).join("\n")}
            {...{ [UI_ATTR]: "" }}
            onClick={() => focusComment(pin.items[0]?.id ?? "")}
          >
            {pin.items.slice(0, 3).map((c) => (
              <Avatar key={c.id} email={c.author} size={22} />
            ))}
            {pin.items.length > 3 ? (
              <span className="pc-pin-more">+{pin.items.length - 3}</span>
            ) : null}
          </button>
        );
      })}
      {breaks.map((b) => (
        <HeartBreak key={b.key} x={b.x} y={b.y} />
      ))}

      {composer ? (
        <Composer
          key={composer.key}
          target={composer}
          author={author}
          draftRef={draftRef}
          onSubmit={submit}
          onCancel={closeComposer}
        />
      ) : null}

      {flyer ? (
        <Flyer
          key={flyer.key}
          text={flyer.text}
          author={author}
          from={flyer.from}
          to={flyTo}
          onDone={landFlyer}
        />
      ) : null}
      {bursts.map((b) => (
        <HeartBurst
          key={b.key}
          x={b.x}
          y={b.y}
          onDone={() => setBursts((list) => list.filter((x) => x.key !== b.key))}
        />
      ))}

      {viewing ? <ShotViewer comment={viewing} onClose={() => setViewing(null)} /> : null}

      {askingName ? (
        <NamePrompt
          initial={typedName}
          onSave={saveName}
          onCancel={() => {
            afterName.current = null;
            setAskingName(false);
          }}
        />
      ) : null}

      <div ref={tray.ref} className="pc-tray" style={tray.style} {...{ [UI_ATTR]: "" }}>
        {trayOpen ? (
          <section className="pc-panel" aria-label="Comments">
            <header className="pc-panel-head pc-drag" title="Drag to move" {...tray.handle}>
              <div className="pc-head-side">
                {canExport ? (
                  <>
                    <button
                      type="button"
                      className="pc-icon-btn"
                      aria-label="Copy all comments"
                      title={copied ? COPY_LABEL[copied] : "Copy all (Markdown)"}
                      disabled={comments.length === 0}
                      onClick={exportAll}
                    >
                      <Icon name={copied ? "check" : "send"} size={20} />
                    </button>
                    <button
                      type="button"
                      className="pc-icon-btn"
                      aria-label="Download as Markdown"
                      title="Download as Markdown"
                      disabled={comments.length === 0}
                      onClick={() => download(toMarkdown(comments, title ?? document.title))}
                    >
                      <Icon name="download" size={20} />
                    </button>
                  </>
                ) : null}
              </div>
              <div className="pc-head-title">
                <div className="pc-title">Comments</div>
                {copied ? <div className="pc-toast">{COPY_LABEL[copied]}</div> : null}
              </div>
              <div className="pc-head-side pc-head-end">
                <button
                  type="button"
                  className="pc-icon-btn"
                  aria-label="Close comments"
                  onClick={() => openTray(false)}
                >
                  <Icon name="close" size={20} />
                </button>
              </div>
            </header>

            <div className="pc-tabs" role="tablist">
              {(
                [
                  ["open", "Open", openCount],
                  ["resolved", "Resolved", notes.length - openCount],
                  ["likes", "Likes", hearts.length],
                ] as const
              ).map(([t, name, count]) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  className={`pc-tab${tab === t ? " is-on" : ""}`}
                  onClick={() => setTab(t)}
                >
                  {name} · {count}
                </button>
              ))}
            </div>

            {error ? <div className="pc-error">{error}</div> : null}

            <div className="pc-scroll">
              {tab === "likes" && heartGroups.length === 0 ? (
                <div className="pc-empty">
                  <div className="pc-empty-title">No likes yet</div>
                  <div>
                    Press <kbd className="pc-kbd">{SHORTCUT}</kbd>, then double-click anything to
                    heart it.
                  </div>
                </div>
              ) : null}
              {tab === "likes" && heartGroups.length > 0 ? (
                <div className="pc-hearts">
                  {heartGroups.map((group) => {
                    const [first] = group;
                    if (!first) {
                      return null;
                    }
                    return (
                      <div
                        key={first.id}
                        className="pc-hearts-row"
                        onMouseEnter={() =>
                          setHighlight(samePath(first.page) ? first.selector : null)
                        }
                        onMouseLeave={() => setHighlight(null)}
                      >
                        <span className="pc-hearts-faces">
                          {group.slice(0, 3).map((h) => (
                            <Avatar key={h.id} email={h.author} size={20} />
                          ))}
                        </span>
                        <button
                          type="button"
                          className="pc-hearts-text"
                          title={group.map((h) => handle(h.author)).join(", ")}
                          onClick={() => goTo(first)}
                        >
                          <b>
                            {group.length === 1 ? handle(first.author) : `${group.length} people`}
                          </b>{" "}
                          loved <span className="pc-hearts-target">{first.label}</span>
                        </button>
                        <span className="pc-hearts-count">
                          <Icon name="heartFilled" size={12} /> {group.length}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {tab !== "likes" && shown.length === 0 ? (
                <div className="pc-empty">
                  {tab === "open" ? (
                    <>
                      <div className="pc-empty-title">No comments yet</div>
                      <div>
                        Write one below about the whole page, or press{" "}
                        <kbd className="pc-kbd">{SHORTCUT}</kbd> and click anything to comment on
                        it.
                      </div>
                    </>
                  ) : (
                    <div>Nothing resolved yet.</div>
                  )}
                </div>
              ) : null}
              {tab !== "likes" && shown.length > 0 ? (
                <ul className="pc-list">
                  {shown.map((c) => {
                    const replies = repliesTo.get(c.id) ?? [];
                    const open = expanded.includes(c.id);
                    const row = (r: PrototypeComment, isReply: boolean) => (
                      <CommentRow
                        key={r.id}
                        comment={r}
                        me={author}
                        reply={isReply}
                        focus={!isReply && focusId === c.id}
                        onGo={() => goTo(r)}
                        onLike={() => withName(() => void toggleLike(r))}
                        onReply={() => startReply(c, r.author)}
                        {...(isReply
                          ? {}
                          : {
                              onResolve: () => {
                                setHighlight(null);
                                void setResolved(c.id, !c.resolved);
                              },
                            })}
                        onDelete={() => deleteComment(r)}
                        onShot={() => setViewing(r)}
                      />
                    );
                    return (
                      <li
                        key={c.id}
                        id={`pc-item-${c.id}`}
                        className="pc-thread"
                        onMouseEnter={() => {
                          setHighlight(samePath(c.page) ? c.selector : null);
                          setFocusId(c.id);
                        }}
                        onMouseLeave={() => setHighlight(null)}
                      >
                        {row(c, false)}
                        {replies.length > 0 ? (
                          <button
                            type="button"
                            className="pc-thread-toggle"
                            onClick={() => toggleThread(c.id)}
                          >
                            <span className="pc-thread-line" />
                            {open
                              ? "Hide replies"
                              : `View ${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}
                          </button>
                        ) : null}
                        {open ? replies.map((r) => row(r, true)) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>

            {replyTo ? (
              <footer className="pc-panel-foot is-reply">
                <ReplyBox
                  key={replyTo.key}
                  me={author}
                  target={replyTo}
                  onSend={sendReply}
                  onCancel={() => setReplyTo(null)}
                />
              </footer>
            ) : (
              <footer className="pc-panel-foot is-reply">
                <PageComposer
                  me={author}
                  onSend={postGeneral}
                  onPick={() => {
                    openTray(false);
                    toggleMode(true);
                  }}
                />
              </footer>
            )}
            {anonymous && typedName ? (
              <div className="pc-local">
                Commenting as <b>{typedName}</b> ·{" "}
                <button type="button" className="pc-link" onClick={() => setAskingName(true)}>
                  Change
                </button>
                {kind === "local" ? " · Saved in this browser only" : null}
              </div>
            ) : null}
            {kind === "local" && !(anonymous && typedName) ? (
              <div className="pc-local">Saved in this browser only</div>
            ) : null}
          </section>
        ) : null}

        <button
          ref={pillRef}
          type="button"
          className={`pc-pill pc-drag${mode ? " is-active" : ""}`}
          aria-expanded={trayOpen}
          title="Click to open · drag to move"
          {...tray.handle}
          onClick={() => {
            if (tray.consumeDrag()) {
              return;
            }
            if (mode) {
              toggleMode(false);
            } else {
              openTray(!trayOpen);
            }
          }}
        >
          {mode ? (
            <span className="pc-pill-label">
              Click to comment · double-click to ♥ · Esc to exit
            </span>
          ) : (
            <>
              <span className="pc-pill-stat">
                <Icon name="heart" size={20} />
                <span key={`h${bump}`} className={bump > 0 ? "pc-bump" : "pc-still"}>
                  {hearts.length}
                </span>
              </span>
              <span className="pc-pill-stat">
                <Icon name="chat" size={20} />
                <span key={`c${bump}`} className={bump > 0 ? "pc-bump" : "pc-still"}>
                  {openCount}
                </span>
              </span>
              <kbd className="pc-kbd">{SHORTCUT}</kbd>
            </>
          )}
        </button>
      </div>
    </div>,
    host,
  );
}
