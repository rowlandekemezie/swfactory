/** Hosts where a utm tag means nothing to anyone: papers, code, community threads, social posts, archives. */
const NO_UTM = /(^|\.)(arxiv\.org|github\.com|githubusercontent\.com|ycombinator\.com|lobste\.rs|bsky\.app|x\.com|twitter\.com|youtube\.com|youtu\.be|reddit\.com|archive\.org|wikipedia\.org)$/i;

export const UTM_SOURCE = "swfactory";

/**
 * An outbound link that tells the publisher where the reader came from, even when the
 * referrer is stripped. Only rendered links carry it; stored URLs stay clean.
 */
export const out = (u: string): string => {
  try {
    const url = new URL(u);
    if (!/^https?:$/.test(url.protocol) || NO_UTM.test(url.hostname) || url.searchParams.has("utm_source")) return u;
    url.searchParams.set("utm_source", UTM_SOURCE);
    return url.toString();
  } catch {
    return u;
  }
};
