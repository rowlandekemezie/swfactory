/**
 * Tiny, allocation-light HTML templating. `html` escapes interpolations unless
 * they are already `Raw` (another `html` result, or `raw()`).
 */
export class Raw {
  constructor(readonly value: string) {}
  toString() {
    return this.value;
  }
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]!);
export const raw = (s: string) => new Raw(s);

type Value = Raw | string | number | boolean | null | undefined | ReadonlyArray<Value>;

const render = (v: Value): string => {
  if (v == null || v === false || v === true) return "";
  if (v instanceof Raw) return v.value;
  if (Array.isArray(v)) return v.map(render).join("");
  return esc(v);
};

export const html = (strings: TemplateStringsArray, ...values: Value[]): Raw => {
  let out = strings[0]!;
  for (let i = 0; i < values.length; i++) out += render(values[i]!) + strings[i + 1]!;
  return new Raw(out);
};

export const attrs = (o: Record<string, string | number | boolean | undefined | null>) =>
  raw(
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== null && v !== false)
      .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`))
      .join(""),
  );
