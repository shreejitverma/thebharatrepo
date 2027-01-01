/** The style a drawing's file carries, from the real style sheets: what the site draws a tree with, and no more. */

import { describe, expect, it } from 'vitest';
import { drawingStyle } from './drawing-style';
import { EDGE_STYLES } from './tree';

describe('the style of a drawing by itself', () => {
  const css = drawingStyle('mbh-ce');

  it('draws every kind of line, mark and box', () => {
    for (const s of EDGE_STYLES) expect(css).toContain(`.tree__edge--${s} .tree__edge-line`);
    for (const part of ['.tree__node rect', '.tree__qualifier', '.tree__edge--spoken', '.tree__edge--marriage', '.tree__junction', '.tree__badge rect', '.spoken-mark circle', "[data-hc='5']"]) expect(css).toContain(part);
  });

  it('gives every variable it uses a value, in the light and in the dark', () => {
    const [light, dark] = css.split('@media (prefers-color-scheme:dark)');
    const darkValues = dark.slice(0, dark.indexOf('}}'));
    for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) {
      expect(css, name).toContain(`${name}:`);
      if (/^--(ink|bg|accent|k-)/.test(name)) for (const values of [light, darkValues]) expect(values, name).toContain(`${name}:`);
    }
  });

  it('shows the telling the page shows first, or every telling', () => {
    expect(css).toContain('[data-t]:not([data-t~="mbh-ce"]){display:none}');
    expect(drawingStyle(undefined)).not.toContain('data-t~=');
  });
});
