/**
 * What the file of a tree's drawing needs to be looked at on its own, without the site's style sheets: the rules of
 * epics.css for the parts of a drawing and the colours of globals.css they use, light and dark, read when the site is
 * built so that the two never differ. The tree page removes it from the drawing it reads in and styles that itself.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string) => readFileSync(path.join(process.cwd(), 'src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The rules of a style sheet that stand in no @media or other block. */
const topRules = (css: string) => {
  const out: { selector: string; body: string }[] = [];
  for (let at = 0; ; ) {
    const open = css.indexOf('{', at);
    if (open < 0) return out;
    let depth = 1;
    let end = open + 1;
    for (; depth && end < css.length; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
    const selector = css.slice(at, open).replace(/\s+/g, ' ').trim();
    if (!selector.startsWith('@')) out.push({ selector, body: css.slice(open + 1, end - 1).replace(/\s+/g, ' ').trim() });
    at = end;
  }
};
const variables = (body: string) => new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

/** The parts of a drawing: the classes TreeDrawing.tsx gives them. A swatch of the page's key shares the lines' rules. */
const PART = /\.(tree__(node|qualifier|edge|edge-\w+|marks|badge|junction)|spoken-mark)\b/;
const HOUSE = /^\.tree \[data-hc=/;

let sheet: string | undefined;

function partsSheet(): string {
  const rules = topRules(read('styles/epics.css')).flatMap(({ selector, body }) => {
    const parts = selector.split(/,\s*/).filter((s) => PART.test(s) || HOUSE.test(s) || s === '.tree');
    return parts.length ? [`${parts.map((s) => s.replace(/^\.tree( |$)/, (_, rest: string) => (rest ? '' : 'svg'))).join(',')}{${body}}`] : [];
  });
  const globals = read('app/globals.css');
  const light = variables(topRules(globals).find((r) => r.selector === ':root')!.body);
  const dark = variables(topRules(globals).find((r) => r.selector === ":root[data-theme='dark']")!.body);
  const used = new Set([...rules.join('').matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  const colours = (from: ReadonlyMap<string, string>) => [...used].flatMap((v) => (from.has(v) && !v.startsWith('--font') ? [`${v}:${from.get(v)}`] : [])).join(';');
  return [
    `svg{${colours(light)};--font-ui:'Noto Sans',system-ui,sans-serif;background:var(--bg-elev)}`,
    `@media (prefers-color-scheme:dark){svg{color-scheme:dark;${colours(dark)}}}`,
    ...rules,
    // Nothing opens or closes a branch without script.
    '.tree__toggle{display:none}',
  ].join('\n');
}

/** The style of a drawing by itself, showing the telling `primary` as the page does at first, or every telling. */
export function drawingStyle(primary: string | undefined): string {
  sheet ??= partsSheet();
  return primary === undefined ? sheet : `${sheet}\n[data-t]:not([data-t~="${primary}"]){display:none}`;
}
