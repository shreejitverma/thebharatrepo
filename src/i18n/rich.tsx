import { Fragment, type ReactNode } from 'react';

/**
 * Fills a message's {name} placeholders with elements, so a sentence keeps its links, keys and emphasis in
 * the word order of any language. An unknown placeholder throws, as fmt does. Usable from server and client
 * components.
 */
export function rich(template: string, nodes: Record<string, ReactNode>): ReactNode[] {
  return template
    .split(/(\{\w+\})/)
    .filter((part) => part !== '')
    .map((part, i) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      if (name === undefined) return part;
      if (!(name in nodes)) throw new Error(`message "${template}" needs a value for {${name}}`);
      return <Fragment key={i}>{nodes[name]}</Fragment>;
    });
}
