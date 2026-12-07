-- Pictures: arXiv figures (openly licensed papers only), publisher previews, source marks.
-- image: NULL = not looked yet, '' = looked, nothing usable, otherwise the source URL.
ALTER TABLE items ADD COLUMN image TEXT;
ALTER TABLE items ADD COLUMN image_kind TEXT;
ALTER TABLE items ADD COLUMN image_caption TEXT;
ALTER TABLE items ADD COLUMN image_credit TEXT;
ALTER TABLE items ADD COLUMN image_checked_at INTEGER;
CREATE INDEX items_image_pending ON items (published_at DESC) WHERE image IS NULL;

-- Only re-index search when searchable columns change (not on every picture update).
DROP TRIGGER items_au;
CREATE TRIGGER items_au AFTER UPDATE OF title, summary, tags, source ON items BEGIN
  INSERT INTO items_fts (items_fts, rowid, title, summary, tags, source) VALUES ('delete', old.rowid, old.title, old.summary, old.tags, old.source);
  INSERT INTO items_fts (rowid, title, summary, tags, source) VALUES (new.rowid, new.title, new.summary, new.tags, new.source);
END;
