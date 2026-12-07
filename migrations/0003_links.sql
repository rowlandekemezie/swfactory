-- Link health: does each story still lead somewhere?
-- link_status: last HTTP status seen (0 = the request failed); NULL = never checked.
-- link_fails: consecutive checks that found the page gone (404/410, or a redirect to the home page).
-- Items with link_fails >= 2 are kept for the record but left out of every list.
ALTER TABLE items ADD COLUMN link_status INTEGER;
ALTER TABLE items ADD COLUMN link_fails INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN link_checked_at INTEGER;
CREATE INDEX items_link_pending ON items (link_checked_at) WHERE kind IN ('post', 'discussion');
