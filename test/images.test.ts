import { describe, expect, test } from "bun:test";
import { githubOwner, licenseLabel, parseArxivFigure, parseOaiCredit, parseOaiLicense, parseOgImage, skipPreview } from "../src/ingest/images.ts";

describe("parseOgImage", () => {
  test("reads og:image in either attribute order, resolves relative URLs, decodes entities", () => {
    const a = `<html><head><meta content="/img/card.png?a=1&amp;b=2" property="og:image"></head><body></body></html>`;
    expect(parseOgImage(a, "https://example.com/post/1")).toBe("https://example.com/img/card.png?a=1&b=2");
    const b = `<head><meta property='og:image' content='https://cdn.x.dev/c.jpg'><meta name="twitter:image" content="https://cdn.x.dev/t.jpg"></head>`;
    expect(parseOgImage(b, "https://x.dev/")).toBe("https://cdn.x.dev/c.jpg");
  });
  test("falls back to twitter:image, ignores body metas, tiny images and SVG", () => {
    expect(parseOgImage(`<head><meta name="twitter:image" content="https://a.b/t.png"></head>`, "https://a.b/")).toBe("https://a.b/t.png");
    expect(parseOgImage(`<head></head><body><meta property="og:image" content="https://a.b/x.png"></body>`, "https://a.b/")).toBeNull();
    expect(parseOgImage(`<head><meta property="og:image" content="https://a.b/x.png"><meta property="og:image:width" content="120"></head>`, "https://a.b/")).toBeNull();
    expect(parseOgImage(`<head><meta property="og:image" content="https://a.b/logo.svg"></head>`, "https://a.b/")).toBeNull();
    expect(parseOgImage(`<head><meta property="og:image" content="data:image/png;base64,AAAA"></head>`, "https://a.b/")).toBeNull();
  });
});

describe("arXiv figures", () => {
  const page = `<html><head><title>x</title></head><body>
    <figure class="ltx_figure" id="S1.F1"><div class="ltx_block">alg</div><figcaption class="ltx_caption">Algorithm 1: no picture</figcaption></figure>
    <figure class="ltx_figure" id="S2.F2">
      <figure class="ltx_figure ltx_figure_panel"><img class="ltx_graphics" src="x1.png" width="40" height="40" alt=""></figure>
      <figure class="ltx_figure ltx_figure_panel"><img class="ltx_graphics" src="2512.01234v2/overview.png" width="830" height="383" alt="Refer to caption"></figure>
      <figcaption class="ltx_caption ltx_centering"><span class="ltx_tag ltx_tag_figure">Figure 2: </span>The harness wraps the model &amp; its <em>tools</em>.</figcaption>
    </figure>
    <figure class="ltx_figure" id="S3.F3"><img src="x9.png" width="600" height="300"><figcaption>Figure 3: later</figcaption></figure>
  </body></html>`;
  test("takes the first substantial figure with its own caption; paths resolve like a browser's", () => {
    // arXiv serves /html/<id> and figure paths carry the version directory (seen in production).
    expect(parseArxivFigure(page, "https://arxiv.org/html/2512.01234")).toEqual({
      url: "https://arxiv.org/html/2512.01234v2/overview.png",
      caption: "Figure 2. The harness wraps the model & its tools.",
    });
  });
  test("honours <base href>", () => {
    const p = `<head><base href="/html/2501.00001v1/"></head><figure class="ltx_figure"><img src="x1.png" width="500" height="300"></figure>`;
    expect(parseArxivFigure(p, "https://arxiv.org/html/2501.00001")?.url).toBe("https://arxiv.org/html/2501.00001v1/x1.png");
  });
  test("no usable figure → null", () => {
    expect(parseArxivFigure(`<figure class="ltx_table"><img src="t.png" width="900" height="400"></figure>`, "https://arxiv.org/html/1v1")).toBeNull();
  });
  test("only reuse-friendly licenses pass", () => {
    expect(licenseLabel("http://creativecommons.org/licenses/by/4.0/")).toBe("CC BY 4.0");
    expect(licenseLabel("http://creativecommons.org/licenses/by-nc-sa/4.0/")).toBe("CC BY-NC-SA 4.0");
    expect(licenseLabel("http://creativecommons.org/publicdomain/zero/1.0/")).toBe("CC0");
    expect(licenseLabel("http://creativecommons.org/licenses/by-nc-nd/4.0/")).toBeNull();
    expect(licenseLabel("http://arxiv.org/licenses/nonexclusive-distrib/1.0/")).toBeNull();
    expect(licenseLabel(null)).toBeNull();
  });
  test("reads license and credit from an OAI-PMH record", () => {
    const rec = `<arXiv><authors><author><keyname>Lopopolo</keyname><forenames>R.</forenames></author><author><keyname>Hashimoto</keyname></author><author><keyname>B&#246;ckeler</keyname></author></authors><license>http://creativecommons.org/licenses/by/4.0/</license></arXiv>`;
    expect(parseOaiLicense(rec)).toBe("http://creativecommons.org/licenses/by/4.0/");
    expect(parseOaiCredit(rec)).toBe("Lopopolo et al.");
    expect(parseOaiCredit(`<keyname>Wang</keyname><keyname>Li</keyname>`)).toBe("Wang and Li");
    expect(parseOaiLicense("<arXiv></arXiv>")).toBeNull();
  });
});

describe("sources", () => {
  test("release owner and skipped hosts", () => {
    expect(githubOwner("https://github.com/anthropics/claude-code/releases/tag/v2.1.0")).toBe("anthropics");
    expect(skipPreview("https://x.com/someone/status/1")).toBe(true);
    expect(skipPreview("https://news.ycombinator.com/item?id=1")).toBe(true);
    expect(skipPreview("https://example.com/paper.pdf")).toBe(true);
    expect(skipPreview("https://simonwillison.net/2026/Feb/1/x/")).toBe(false);
  });
});

describe("readUntil", () => {
  const stream = (parts: string[]) =>
    new Response(new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }));
  test("keeps reading past tables and SVG diagrams until a raster figure closes", async () => {
    const { readUntil, untilFirstRasterFigure } = await import("../src/ingest/images.ts");
    const stop = untilFirstRasterFigure();
    const parts = ['<figure class="ltx_table">t</figure>', '<figure class="ltx_figure"><svg/></figure>', '<figure class="ltx_figure"><img class="ltx_graphics" src="a.png">', "</figure>", "<p>never read</p>"];
    const text = await readUntil(stream(parts), stop, 1e6);
    expect(text).toContain('src="a.png"');
    expect(text).not.toContain("never read");
  });
});
