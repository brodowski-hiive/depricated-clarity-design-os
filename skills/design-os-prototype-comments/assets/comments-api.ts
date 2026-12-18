/**
 * Prototype comments API: copied verbatim by Design OS's `design-os-prototype-comments` skill.
 * Mount it in src/index.tsx before the `/api/*` 404:
 *
 *   app.route("/api/comments", commentsApi(caller));
 *
 * Needs a D1 binding named DB and the prototype_comments migrations.
 *
 * Who wrote what comes from Cloudflare Access (the `author` callback). When
 * there is no real identity (local dev, where the scaffold's caller() falls back
 * to local@hiive.com), the name the reviewer typed is used instead; the client
 * sends it in the X-Commenter-Name header.
 */
import { Hono, type Context } from "hono";

interface Row {
  id: string;
  kind: string;
  page: string;
  selector: string;
  label: string;
  text: string;
  author: string;
  viewport: string;
  resolved: number;
  created_at: string;
  parent_id: string | null;
  has_shot?: number;
}

interface LikeRow {
  comment_id: string;
  author: string;
}

const toComment = (r: Row, likes: string[]) => ({
  id: r.id,
  kind: r.kind === "heart" ? "heart" : "comment",
  page: r.page,
  selector: r.selector,
  label: r.label,
  text: r.text,
  author: r.author,
  viewport: r.viewport,
  resolved: r.resolved === 1,
  createdAt: r.created_at,
  parentId: r.parent_id ?? null,
  hasShot: r.has_shot === 1,
  likes,
});

/** Screenshots are JPEG data URLs, kept under D1's 2 MB row limit. */
const SHOT_PREFIX = "data:image/jpeg;base64,";
const MAX_SHOT = 1_500_000;

/** What the scaffold's caller() returns when Access hasn't identified anyone. */
const ANONYMOUS = "local@hiive.com";

function typedName(c: Context): string | null {
  const raw = c.req.header("x-commenter-name");
  if (!raw) {
    return null;
  }
  try {
    const name = decodeURIComponent(raw).replaceAll(/\s+/g, " ").trim().slice(0, 40);
    return name || null;
  } catch {
    return null;
  }
}

function field(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim() !== "" && value.length <= max ? value : null;
}

async function body(c: Context): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await c.req.json();
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function likesFor(db: D1Database, commentId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      "SELECT author FROM prototype_comment_likes WHERE comment_id = ? ORDER BY created_at ASC",
    )
    .bind(commentId)
    .all<{ author: string }>();
  return results.map((r) => r.author);
}

/**
 * The full schema, same as prototype_comments.sql. CI only applies migrations
 * the first time a prototype is ever deployed, so adding comments to a
 * prototype that's already live leaves a new, empty database. When the main
 * table is missing, the API creates everything itself. Existing databases are
 * left to the migrations.
 */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS prototype_comments (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'comment',
    page TEXT NOT NULL,
    selector TEXT NOT NULL,
    label TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL,
    viewport TEXT NOT NULL DEFAULT '',
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    parent_id TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS prototype_comments_created_at ON prototype_comments (created_at)",
  "CREATE INDEX IF NOT EXISTS prototype_comments_parent ON prototype_comments (parent_id)",
  `CREATE TABLE IF NOT EXISTS prototype_comment_likes (
    comment_id TEXT NOT NULL REFERENCES prototype_comments (id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (comment_id, author)
  )`,
  `CREATE TABLE IF NOT EXISTS prototype_comment_shots (
    comment_id TEXT PRIMARY KEY,
    image TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

/** Checked once per worker instance; a failed check is retried next request. */
let schemaReady = false;

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady) {
    return;
  }
  const existing = await db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'prototype_comments'")
    .first();
  if (!existing) {
    await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  }
  schemaReady = true;
}

export function commentsApi(identity: (c: Context) => string) {
  const api = new Hono<{ Bindings: Env }>();
  api.use("*", async (c, next) => {
    await ensureSchema(c.env.DB);
    await next();
  });
  const author = (c: Context) => {
    const who = identity(c);
    return who && who !== ANONYMOUS ? who : (typedName(c) ?? who);
  };

  api.get("/", async (c) => {
    const [comments, likes] = await c.env.DB.batch<Row | LikeRow>([
      c.env.DB.prepare(
        "SELECT c.*, EXISTS (SELECT 1 FROM prototype_comment_shots s WHERE s.comment_id = c.id) AS has_shot FROM prototype_comments c ORDER BY c.created_at ASC",
      ),
      c.env.DB.prepare(
        "SELECT comment_id, author FROM prototype_comment_likes ORDER BY created_at ASC",
      ),
    ]);
    const byComment = new Map<string, string[]>();
    for (const like of (likes?.results ?? []) as LikeRow[]) {
      byComment.set(like.comment_id, [...(byComment.get(like.comment_id) ?? []), like.author]);
    }
    const rows = (comments?.results ?? []) as Row[];
    return c.json(rows.map((r) => toComment(r, byComment.get(r.id) ?? [])));
  });

  // A comment (needs text), a reply to one (parentId), or a heart on the
  // element (no text; one per person per element).
  api.post("/", async (c) => {
    const input = await body(c);
    const kind = input.kind === "heart" ? "heart" : "comment";
    // A heart's text is only where on the element it was dropped ("0.42,0.8").
    const point =
      typeof input.text === "string" && /^\d*\.?\d+,\d*\.?\d+$/.test(input.text) ? input.text : "";
    const text = kind === "heart" ? point : field(input.text, 4000);
    let page = field(input.page, 500);
    let selector = field(input.selector, 2000);
    let label = field(input.label, 200);
    let parentId: string | null = null;
    if (kind === "comment" && typeof input.parentId === "string") {
      // Replies hang off a top-level comment and sit on the same element.
      const parent = await c.env.DB.prepare(
        "SELECT * FROM prototype_comments WHERE id = ? AND kind = 'comment' AND parent_id IS NULL",
      )
        .bind(input.parentId)
        .first<Row>();
      if (!parent) {
        return c.json({ error: "the comment you replied to is gone" }, 404);
      }
      ({ page, selector, label } = parent);
      parentId = parent.id;
    }
    if (text === null || !page || !selector || !label) {
      return c.json({ error: "text, page, selector and label are required" }, 400);
    }
    const who = author(c);
    if (kind === "heart") {
      const existing = await c.env.DB.prepare(
        "SELECT * FROM prototype_comments WHERE kind = 'heart' AND author = ? AND selector = ? AND page = ?",
      )
        .bind(who, selector, page)
        .first<Row>();
      if (existing) {
        return c.json(toComment(existing, await likesFor(c.env.DB, existing.id)));
      }
    }
    const row: Row = {
      id: crypto.randomUUID(),
      kind,
      page,
      selector,
      label,
      text: text.trim(),
      author: who,
      viewport: typeof input.viewport === "string" ? input.viewport.slice(0, 40) : "",
      resolved: 0,
      created_at: new Date().toISOString(),
      parent_id: parentId,
    };
    await c.env.DB.prepare(
      "INSERT INTO prototype_comments (id, kind, page, selector, label, text, author, viewport, resolved, created_at, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        row.id,
        row.kind,
        row.page,
        row.selector,
        row.label,
        row.text,
        row.author,
        row.viewport,
        row.resolved,
        row.created_at,
        row.parent_id,
      )
      .run();
    return c.json(toComment(row, []), 201);
  });

  // Like or unlike someone's comment. Returns who likes it now.
  api.post("/:id/like", async (c) => {
    const id = c.req.param("id");
    const who = author(c);
    const exists = await c.env.DB.prepare("SELECT id FROM prototype_comments WHERE id = ?")
      .bind(id)
      .first();
    if (!exists) {
      return c.json({ error: "not found" }, 404);
    }
    const removed = await c.env.DB.prepare(
      "DELETE FROM prototype_comment_likes WHERE comment_id = ? AND author = ?",
    )
      .bind(id, who)
      .run();
    if (!removed.meta.changes) {
      await c.env.DB.prepare(
        "INSERT INTO prototype_comment_likes (comment_id, author, created_at) VALUES (?, ?, ?)",
      )
        .bind(id, who, new Date().toISOString())
        .run();
    }
    return c.json({ likes: await likesFor(c.env.DB, id) });
  });

  // Attach a screenshot to your own comment (sent right after posting it).
  api.put("/:id/shot", async (c) => {
    const id = c.req.param("id");
    const input = await body(c);
    const { image } = input;
    if (typeof image !== "string" || !image.startsWith(SHOT_PREFIX) || image.length > MAX_SHOT) {
      return c.json({ error: "image must be a JPEG data URL under 1.5 MB" }, 400);
    }
    const mine = await c.env.DB.prepare(
      "SELECT id FROM prototype_comments WHERE id = ? AND author = ?",
    )
      .bind(id, author(c))
      .first();
    if (!mine) {
      return c.json({ error: "not found or not yours" }, 404);
    }
    await c.env.DB.prepare(
      "INSERT INTO prototype_comment_shots (comment_id, image, created_at) VALUES (?, ?, ?) ON CONFLICT (comment_id) DO UPDATE SET image = excluded.image",
    )
      .bind(id, image, new Date().toISOString())
      .run();
    return c.json({ ok: true });
  });

  // The screenshot itself, as an image (works as an <img src> or a link).
  api.get("/:id/shot", async (c) => {
    const row = await c.env.DB.prepare(
      "SELECT image FROM prototype_comment_shots WHERE comment_id = ?",
    )
      .bind(c.req.param("id"))
      .first<{ image: string }>();
    if (!row) {
      return c.json({ error: "no screenshot" }, 404);
    }
    const bytes = Uint8Array.from(
      atob(row.image.slice(SHOT_PREFIX.length)),
      (ch) => ch.codePointAt(0) ?? 0,
    );
    return c.body(bytes, 200, {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=86400",
    });
  });

  // Anyone can resolve or reopen.
  api.patch("/:id", async (c) => {
    const input = await body(c);
    if (typeof input.resolved !== "boolean") {
      return c.json({ error: "resolved must be true or false" }, 400);
    }
    const result = await c.env.DB.prepare("UPDATE prototype_comments SET resolved = ? WHERE id = ?")
      .bind(input.resolved ? 1 : 0, c.req.param("id"))
      .run();
    return result.meta.changes ? c.json({ ok: true }) : c.json({ error: "not found" }, 404);
  });

  // Only the author can delete (this also removes a heart). Deleting a comment
  // takes its replies, and everyone's likes on them, with it.
  api.delete("/:id", async (c) => {
    const id = c.req.param("id");
    const who = author(c);
    const mine = await c.env.DB.prepare(
      "SELECT id FROM prototype_comments WHERE id = ? AND author = ?",
    )
      .bind(id, who)
      .first();
    if (!mine) {
      return c.json({ error: "not found or not yours" }, 404);
    }
    await c.env.DB.batch([
      c.env.DB.prepare(
        "DELETE FROM prototype_comment_likes WHERE comment_id = ? OR comment_id IN (SELECT id FROM prototype_comments WHERE parent_id = ?)",
      ).bind(id, id),
      c.env.DB.prepare("DELETE FROM prototype_comment_shots WHERE comment_id = ?").bind(id),
      c.env.DB.prepare("DELETE FROM prototype_comments WHERE id = ? OR parent_id = ?").bind(id, id),
    ]);
    return c.json({ ok: true });
  });

  return api;
}
