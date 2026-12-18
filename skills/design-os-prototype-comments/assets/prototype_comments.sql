-- Prototype comments (from Design OS's `design-os-prototype-comments` skill): reviewers' notes
-- and hearts pinned to elements on the page, plus likes and replies on each other's notes.
CREATE TABLE IF NOT EXISTS prototype_comments (
  id TEXT PRIMARY KEY,
  -- 'comment' (has text) or 'heart' (a like on the element itself, no text)
  kind TEXT NOT NULL DEFAULT 'comment',
  page TEXT NOT NULL,
  selector TEXT NOT NULL,
  label TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL,
  viewport TEXT NOT NULL DEFAULT '',
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  -- set on replies: the top-level comment this answers (one level deep)
  parent_id TEXT
);

CREATE INDEX IF NOT EXISTS prototype_comments_created_at ON prototype_comments (created_at);
CREATE INDEX IF NOT EXISTS prototype_comments_parent ON prototype_comments (parent_id);

CREATE TABLE IF NOT EXISTS prototype_comment_likes (
  comment_id TEXT NOT NULL REFERENCES prototype_comments (id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (comment_id, author)
);

-- Screenshots: what the reviewer saw when commenting, element outlined (JPEG data URL).
CREATE TABLE IF NOT EXISTS prototype_comment_shots (
  comment_id TEXT PRIMARY KEY,
  image TEXT NOT NULL,
  created_at TEXT NOT NULL
);
