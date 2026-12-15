import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getIndex } from '@/lib/content/site';
import { KINDS } from '@/lib/content/labels';
import WheelSvg from './WheelSvg';
import { orderedItems, toPlacedItem } from './shared';
import { STATIC_WHEEL_LENS, WHEEL_MARKS_ID, wheelMarksDocument } from './wheelMarks';

/** Every circle and path, written the same way whether React or the document serializer produced it. */
function shapes(markup: string): string[] {
  return (markup.replace(/><\/(circle|path)>/g, '/>').match(/<(circle|path) [^>]*\/>/g) ?? []).filter((s) => !s.includes('fill="transparent"'));
}

describe('wheelMarksDocument', () => {
  const items = orderedItems(getIndex(), STATIC_WHEEL_LENS).map(toPlacedItem);
  const doc = wheelMarksDocument(items, KINDS, STATIC_WHEEL_LENS);

  it('draws exactly the marks the wheel renders inline, in the same order, without touch targets', () => {
    const inline = renderToStaticMarkup(createElement(WheelSvg, { items, kinds: KINDS, lens: STATIC_WHEEL_LENS, selectedId: null }));
    const rotor = inline.slice(inline.indexOf('<g class="kc-mark"'), inline.indexOf('class="kc-wheel__overlay"'));
    const expected = shapes(rotor);
    expect(expected.length).toBeGreaterThan(items.length);
    expect(shapes(doc)).toEqual(expected);
    expect(doc).not.toContain('fill="transparent"');
  });

  it('is a standalone SVG document with the group a <use> references', () => {
    expect(doc.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">')).toBe(true);
    expect(doc).toContain(`<g id="${WHEEL_MARKS_ID}">`);
  });

  it('lets a static wheel draw its marks from the document instead of inline', () => {
    const html = renderToStaticMarkup(createElement(WheelSvg, { items: [], count: items.length, marksHref: `/marks.svg#${WHEEL_MARKS_ID}`, kinds: KINDS, lens: STATIC_WHEEL_LENS, selectedId: null }));
    expect(html).toContain(`<use href="/marks.svg#${WHEEL_MARKS_ID}"></use>`);
    expect(html).not.toContain('kc-mark');
    expect(html).toContain(`${items.length} moments`);
  });
});
