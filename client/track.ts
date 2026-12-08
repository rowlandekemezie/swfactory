/* Analytics facade. Events queue until PostHog loads (once the page is idle), and nothing happens
   at all when the page carries no PostHog key. Prerendered pages start only when they're shown. */
type Props = Record<string, string | number | boolean | null | undefined>;
interface Capture {
  capture(event: string, props?: Props, opts?: { transport?: "XHR" | "fetch" | "sendBeacon" }): unknown;
}

let ph: Capture | null = null;
const queue: Array<[string, Props | undefined]> = [];
const meta = () => document.querySelector<HTMLMetaElement>('meta[name="ph"]');

/** sendBeacon: the event survives the page navigating away right after it. */
export const track = (event: string, props?: Props) => {
  if (!meta()?.content) return;
  if (ph) ph.capture(event, props, { transport: "sendBeacon" });
  else if (queue.length < 50) queue.push([event, props]);
};

export const startAnalytics = () => {
  const m = meta();
  if (!m?.content) return;
  const load = () =>
    void import("./posthog.ts").then(({ start }) => {
      ph = start(m.content, m.dataset.ui ?? "https://us.posthog.com") as unknown as Capture;
      for (const [e, p] of queue.splice(0)) ph.capture(e, p, { transport: "sendBeacon" });
    });
  const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(load, { timeout: 2500 }) : setTimeout(load, 1200));
  // Speculation rules prerender pages that may never be seen: count a page only once it is shown.
  if ((document as Document & { prerendering?: boolean }).prerendering) document.addEventListener("prerenderingchange", idle, { once: true });
  else idle();
};

/** What a click on a story is about, read from the post it sits in. */
export const storyProps = (el: Element | null): Props => {
  const host = el?.closest<HTMLElement>("[data-id]");
  if (!host) return {};
  return { item_id: host.dataset.id, item_title: host.dataset.title?.slice(0, 120), source: host.dataset.src, kind: host.dataset.kind };
};
