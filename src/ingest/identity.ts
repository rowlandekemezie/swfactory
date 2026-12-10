import type { Item } from "../domain/model.ts";

/** An address without the parts a site changes when it moves a post: scheme, www and trailing slash. */
export const urlKey = (u: string) => u.replace(/\/+$/, "").replace(/^http:\/\//, "https://").replace("://www.", "://");

/** A stored post, as far as telling whether an incoming one is the same story. */
export interface Stored {
  id: string;
  source: string;
  title: string;
  url: string;
  publishedAt: number;
}

/** How far apart two copies of one post can be dated and still match on title alone. */
const TITLE_WINDOW = 2 * 864e5;

/**
 * Feeds move posts: a new slug, a redirect, www or not. An RSS id is a hash of the
 * address, so a moved post would arrive as a second story. Give it the id of the row
 * already stored for it: same source, and either the same address or the same title
 * dated within two days. `stored` comes oldest first, so the first copy keeps its place.
 */
export const rehome = (items: ReadonlyArray<Item>, stored: ReadonlyArray<Stored>): Item[] => {
  const known = new Set(stored.map((s) => s.id));
  return items.map((i) => {
    if (known.has(i.id)) return i;
    const key = urlKey(i.url);
    const home = stored.find(
      (s) => s.source === i.source && (urlKey(s.url) === key || (s.title === i.title && Math.abs(s.publishedAt - i.publishedAt) <= TITLE_WINDOW)),
    );
    return home ? { ...i, id: home.id } : i;
  });
};
