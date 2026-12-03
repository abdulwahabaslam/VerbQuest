/** Pure helpers for showing how a conjugated form relates to the verb stem. */

export interface FormPart {
  text: string;
  /** true when these letters differ from the stem (ending or stem change). */
  changed: boolean;
}

/** Infinitive without the reflexive "sich" and without a separable prefix: "sich freuen" -> "freuen", "aufstehen" -> "stehen". */
export function baseInfinitive(infinitive: string, separablePrefix: string | null): string {
  let base = infinitive.replace(/^sich\s+/, '');
  if (separablePrefix && base.startsWith(separablePrefix)) base = base.slice(separablePrefix.length);
  return base;
}

export function verbStem(base: string): string {
  if (base.endsWith('en')) return base.slice(0, -2);
  if (base.endsWith('n')) return base.slice(0, -1);
  return base;
}

/** Splits a form at the first letter that differs from the stem. */
export function diffFromStem(form: string, stem: string): FormPart[] {
  const max = Math.min(form.length, stem.length);
  let i = 0;
  while (i < max && form[i] === stem[i]) i++;
  const parts: FormPart[] = [];
  if (i > 0) parts.push({ text: form.slice(0, i), changed: false });
  if (i < form.length) parts.push({ text: form.slice(i), changed: true });
  return parts;
}

/** "stehe auf" with prefix "auf" -> { main: "stehe", particle: "auf" }. */
export function splitSeparable(
  form: string,
  separablePrefix: string | null,
): { main: string; particle: string | null } {
  if (separablePrefix && form.endsWith(` ${separablePrefix}`)) {
    return { main: form.slice(0, -(separablePrefix.length + 1)), particle: separablePrefix };
  }
  return { main: form, particle: null };
}

/** Splits `text` into segments, flagging whole words that match one of `words` (case-sensitive). */
export function markWords(text: string, words: string[]): { text: string; match: boolean }[] {
  const escaped = words.filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return [{ text, match: false }];
  const re = new RegExp(`(?<![\\p{L}])(${escaped.join('|')})(?![\\p{L}])`, 'gu');
  const out: { text: string; match: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > last) out.push({ text: text.slice(last, start), match: false });
    out.push({ text: m[0], match: true });
    last = start + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), match: false });
  return out;
}
