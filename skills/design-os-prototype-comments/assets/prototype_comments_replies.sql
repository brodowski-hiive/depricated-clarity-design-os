-- Replies: a comment with a parent_id is a reply to that comment (one level deep).
ALTER TABLE prototype_comments ADD COLUMN parent_id TEXT;
CREATE INDEX IF NOT EXISTS prototype_comments_parent ON prototype_comments (parent_id);
