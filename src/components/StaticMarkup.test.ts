/** The oracle is React's own static renderer, which server components cannot import and a test can. */

import Link from 'next/link';
import { createElement as h, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PrintedMarkup from './PrintedMarkup';
import StaticMarkup, { staticMarkup } from './StaticMarkup';

const Named = ({ name, children }: { name: string; children?: ReactNode }) => h('b', { className: 'n' }, name, children);

describe('static markup', () => {
  it.each<[string, ReactNode]>([
    ['text with every escaped character', h('p', null, `a < b & "c" > 'd'`)],
    ['attributes with every escaped character', h('p', { title: `a < b & "c" > 'd'\nnext`, lang: undefined }, 'x')],
    ['numbers, falsy children and nested arrays', h('ul', null, 0, null, false, undefined, true, ['a', [h('li', { key: 1 }, 1.5)]], '')],
    ['fragments and components', h(Fragment, null, h(Named, { name: 'x' }, h('i', null, 'y')), ' ', h(Named, { name: 'z' }))],
    ['svg attributes', h('g', { 'data-t': 'a b', 'aria-hidden': 'true', role: 'button', tabIndex: 0 }, h('text', { x: 1.5, y: 2, textAnchor: 'middle' }, h('tspan', { dy: 16 }, 'Karṇa कर्ण')), h('path', { d: 'M0 0h10' }), h('use', { href: '#m' }))],
    ['boolean attributes', h('details', { open: true, hidden: false, 'aria-expanded': false }, h('summary', null, 's'), h('br'))],
  ])('writes %s as React does', (_, node) => {
    expect(staticMarkup(node)).toBe(renderToStaticMarkup(h(Fragment, null, node)));
  });

  it('writes a next/link as the anchor it renders', () => {
    const link = h(Link, { href: '/hi/archive/person/karna', prefetch: false, className: 'name', lang: 'hi' }, 'कर्ण');
    expect(staticMarkup(link)).toBe('<a href="/hi/archive/person/karna" class="name" lang="hi">कर्ण</a>');
  });

  it('gives an element the same markup as if React rendered its content', () => {
    const items = [h('li', { key: 1 }, 'a & b'), h('li', { key: 2 }, h(Named, { name: 'c' }))];
    const html = renderToStaticMarkup(h(StaticMarkup, { as: 'ul', className: 'l', children: items }));
    expect(html.replace(/ data-printed="[0-9a-f]{16}"/, '')).toBe(renderToStaticMarkup(h('ul', { className: 'l' }, items)));
  });

  it('hands the browser a key and not the content, which the page already has', () => {
    const element = StaticMarkup({ as: 'ul', className: 'l', children: h('li', null, 'only once') }) as { props: object };
    expect(JSON.stringify(element.props)).not.toContain('only once');
    expect(element.props).toEqual({ as: 'ul', of: expect.stringMatching(/^[0-9a-f]{16}$/), attributes: { className: 'l' } });
  });

  it('fails the build where the content it names was never printed', () => {
    expect(() => renderToStaticMarkup(h(PrintedMarkup, { as: 'ul', of: '0', attributes: {} }))).toThrow(/nothing was printed/);
  });

  it('refuses what would need React in the browser', () => {
    expect(() => staticMarkup(h('button', { onClick: () => {} }, 'x'))).toThrow(/onClick/);
    expect(() => staticMarkup(h('p', { style: { color: 'red' } }))).toThrow(/style/);
    expect(() => staticMarkup(h('path', { strokeWidth: 2 }))).toThrow(/strokeWidth/);
    expect(() => staticMarkup(h({ $$typeof: Symbol.for('react.memo'), type: Named } as never, { name: 'x' }))).toThrow(/browser/);
  });
});
