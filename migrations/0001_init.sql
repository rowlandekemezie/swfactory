-- Items: papers, releases, threads and posts from every source.
CREATE TABLE items (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL,
  title        TEXT NOT NULL,
  url          TEXT NOT NULL,
  source       TEXT NOT NULL,
  author       TEXT,
  summary      TEXT NOT NULL DEFAULT '',
  tags         TEXT NOT NULL DEFAULT '[]',
  published_at INTEGER NOT NULL,
  ingested_at  INTEGER NOT NULL,
  relevance    REAL NOT NULL DEFAULT 0,
  points       INTEGER,
  comments     INTEGER,
  discuss_url  TEXT
);
CREATE INDEX items_published ON items (published_at DESC);
CREATE INDEX items_kind_published ON items (kind, published_at DESC);

-- Full-text search (external content table kept in sync by triggers).
CREATE VIRTUAL TABLE items_fts USING fts5(
  title, summary, tags, source,
  content = 'items', content_rowid = 'rowid',
  tokenize = 'porter unicode61'
);
CREATE TRIGGER items_ai AFTER INSERT ON items BEGIN
  INSERT INTO items_fts (rowid, title, summary, tags, source) VALUES (new.rowid, new.title, new.summary, new.tags, new.source);
END;
CREATE TRIGGER items_ad AFTER DELETE ON items BEGIN
  INSERT INTO items_fts (items_fts, rowid, title, summary, tags, source) VALUES ('delete', old.rowid, old.title, old.summary, old.tags, old.source);
END;
CREATE TRIGGER items_au AFTER UPDATE ON items BEGIN
  INSERT INTO items_fts (items_fts, rowid, title, summary, tags, source) VALUES ('delete', old.rowid, old.title, old.summary, old.tags, old.source);
  INSERT INTO items_fts (rowid, title, summary, tags, source) VALUES (new.rowid, new.title, new.summary, new.tags, new.source);
END;

-- Ingestion telemetry, surfaced on /status.
CREATE TABLE ingest_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at  INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  source      TEXT NOT NULL,
  ok          INTEGER NOT NULL,
  fetched     INTEGER NOT NULL DEFAULT 0,
  kept        INTEGER NOT NULL DEFAULT 0,
  ms          INTEGER NOT NULL DEFAULT 0,
  error       TEXT
);
CREATE INDEX ingest_runs_started ON ingest_runs (started_at DESC);
