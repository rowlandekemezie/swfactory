-- Carousels: a six-slide explainer per story, written by Workers AI from the source text
-- and checked against it before it is shown.
-- slides: NULL = not made yet; '' = tried, nothing usable (slides_note says why); otherwise JSON.
-- slides_at: last attempt, so transient failures wait before the next one.
ALTER TABLE items ADD COLUMN slides TEXT;
ALTER TABLE items ADD COLUMN slides_at INTEGER;
ALTER TABLE items ADD COLUMN slides_note TEXT;
