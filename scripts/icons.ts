// Not type-checked with the Worker: it runs under Bun with the globally installed Playwright.
/**
 * Renders the site icons into public/: an SVG favicon, a 48px PNG served as /favicon.ico,
 * the Apple touch icon, and the 192/512px manifest icons (the 512 doubles as the logo in
 * structured data). Search engines can't use a data: URI favicon, so these are real files.
 *
 *   bun scripts/icons.ts
 */
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

/** The mark on a dark tile. `pad` leaves room for platforms that crop to a circle. */
const svg = (pad = 0) => {
  const s = 20 + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${s} ${s}"><rect x="${-pad}" y="${-pad}" width="${s}" height="${s}" fill="${pad ? "#121211" : "none"}"/><rect x=".75" y=".75" width="18.5" height="18.5" rx="4.5" fill="#121211"/><path d="M4.5 14h3.25v-3.25H11V7.5h4.5" fill="none" stroke="#fdfdfc" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
};

await writeFile("public/favicon.svg", svg());

const pngs: Array<[file: string, size: number, pad: number]> = [
  ["favicon.ico", 48, 0], // PNG bytes under the name browsers and crawlers ask for by default
  ["apple-touch-icon.png", 180, 3],
  ["icon-192.png", 192, 3],
  ["icon-512.png", 512, 3],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, pad] of pngs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg(pad)}`);
  await writeFile(`public/${file}`, await page.screenshot({ omitBackground: true }));
}
await browser.close();
console.log(`${pngs.length + 1} icons → public/`);
