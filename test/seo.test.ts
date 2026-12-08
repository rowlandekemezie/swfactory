import { describe, expect, test } from "bun:test";
import { faq } from "../src/content/faq.ts";
import { tracks } from "../src/content/tracks.ts";
import { aboutPage } from "../src/render/pages.ts";
import { aboutNodes, graph, lessonNodes } from "../src/render/schema.ts";
import { robots, sitemap } from "../src/render/text.ts";

describe("search and answer engines", () => {
  test("robots.txt blocks nothing and points at the sitemap", () => {
    expect(robots()).not.toContain("Disallow");
    expect(robots()).toContain("Sitemap: https://swfactory.org/sitemap.xml");
  });

  test("the FAQ in structured data is the FAQ on the page", () => {
    const page = aboutPage().value;
    const declared = (aboutNodes()[0]!.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>);
    expect(declared).toHaveLength(faq.length);
    for (const q of declared) {
      expect(page).toContain(q.name.replace(/'/g, "&apos;"));
      expect(page).toContain(q.acceptedAnswer.text.replace(/'/g, "&apos;"));
    }
  });

  test("every lesson is in the sitemap and its graph links back to the site", () => {
    const xml = sitemap([]);
    for (const t of tracks)
      for (const l of t.lessons) {
        expect(xml).toContain(`<loc>https://swfactory.org/learn/${t.slug}/${l.slug}</loc>`);
        const ids = graph(lessonNodes(t, l))["@graph"].map((n) => n["@id"]).filter(Boolean);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).toContain("https://swfactory.org/#org");
      }
  });
});
