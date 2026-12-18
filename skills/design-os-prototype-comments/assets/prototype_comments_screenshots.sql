-- Screenshots: what the reviewer was looking at when they commented, with the
-- element outlined. One JPEG (as a data URL) per top-level comment.
CREATE TABLE IF NOT EXISTS prototype_comment_shots (
  comment_id TEXT PRIMARY KEY,
  image TEXT NOT NULL,
  created_at TEXT NOT NULL
);
