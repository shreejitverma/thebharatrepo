/**
 * WebMCP's declarative form attributes (https://github.com/webmachinelearning/webmcp/blob/main/declarative-api-explainer.md):
 * a <form> with `toolname` and `tooldescription` is exposed to browser agents as a tool, and `toolparamdescription`
 * describes each of its inputs. React passes them to the DOM as written; these declarations let TypeScript accept them.
 */
import 'react';

declare module 'react' {
  // The type parameter must match React's declaration for the interfaces to merge.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface InputHTMLAttributes<T> {
    toolparamdescription?: string;
  }
}
