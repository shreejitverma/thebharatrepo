import Link from 'next/link';
import { Children, createElement, Fragment, isValidElement, type ReactNode } from 'react';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' };
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

const ATTRIBUTES: Record<string, string> = { className: 'class', htmlFor: 'for', tabIndex: 'tabindex', textAnchor: 'text-anchor', viewBox: 'viewBox', preserveAspectRatio: 'preserveAspectRatio' };
/** Elements without an end tag, in the HTML these components write. */
const VOID = new Set(['br', 'hr', 'img', 'input', 'wbr']);

function attribute(name: string, value: unknown): string {
  if (value === undefined || value === null) return '';
  const key = ATTRIBUTES[name] ?? name;
  if (key === name && /[A-Z]/.test(name) && !(name in ATTRIBUTES)) throw new Error(`StaticMarkup: the attribute ${name} is not supported`);
  if (typeof value === 'boolean' && !/^(aria|data)-/.test(key)) return value ? ` ${key}=""` : '';
  if (!['string', 'number', 'boolean'].includes(typeof value)) throw new Error(`StaticMarkup: the value of ${name} is not text`);
  return ` ${key}="${escape(String(value))}"`;
}

/**
 * The HTML of elements that never change after the build, as React's static renderer writes it (that renderer cannot be
 * imported by a server component). Components are called, so they must be plain synchronous functions; a next/link is
 * written as the anchor it is. Anything else that needs React in the browser (a handler, a style object, another
 * client component) throws, and so fails the build.
 */
export function staticMarkup(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') return escape(String(node));
  if (!isValidElement<Record<string, unknown>>(node)) {
    if (Array.isArray(node)) return node.map(staticMarkup).join('');
    return Children.toArray(node).map(staticMarkup).join('');
  }
  const { type } = node;
  const { children, ...props } = node.props;
  if (type === Fragment) return staticMarkup(children as ReactNode);
  if (type === Link) {
    return staticMarkup(createElement('a', { ...props, prefetch: undefined }, children as ReactNode));
  }
  if (typeof type === 'function') return staticMarkup((type as (props: unknown) => ReactNode)(node.props));
  if (typeof type !== 'string') throw new Error('StaticMarkup: a component that runs in the browser cannot be static');
  const open = `<${type}${Object.entries(props).map(([k, v]) => attribute(k, v)).join('')}`;
  return VOID.has(type) ? `${open}/>` : `${open}>${staticMarkup(children as ReactNode)}</${type}>`;
}

/**
 * An element whose content is finished HTML. When a page loads, React walks every element it rendered before anything
 * on the page answers; it does not look inside this one. For large content that nothing in the browser re-renders: a
 * family tree of 200 persons is 10,000 elements. A link inside loads its page in full instead of a soft navigation.
 */
export default function StaticMarkup({ as, children, ...props }: { as: 'svg' | 'ul'; children: ReactNode } & Record<string, unknown>) {
  return createElement(as, { ...props, dangerouslySetInnerHTML: { __html: staticMarkup(children) } });
}
