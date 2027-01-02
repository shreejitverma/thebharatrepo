/**
 * What a `_headers` file does to the response for a path, worked out as Cloudflare's asset layer does it: every rule
 * whose pattern matches applies, in the byte order of the patterns; a rule first takes back the headers it names with
 * "!", then sets its own, and a header set by two rules is joined with a comma. Pass a full URL to include host-specific rules (https://developers.cloudflare.com/workers/static-assets/headers/).
 *
 * The build uses it to check every page of the export (scripts/build-cloudflare.ts), and the tests to check the rules.
 */

interface Rule {
  pattern: string;
  matches: RegExp;
  unset: string[];
  set: [name: string, value: string][];
}

const escape = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

function compile(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map((part) => escape(part).replace(/:([A-Za-z]\w*)/g, '(?<$1>[^/]+)'))
    .join('(?<splat>.*)');
  return new RegExp(`^${source}$`);
}

/** Reads a `_headers` file once, and returns the headers it gives a path, names in lower case. */
export function headerRules(text: string): (path: string) => Map<string, string> {
  const rules: Rule[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line, matches: compile(line), unset: [], set: [] });
      continue;
    }
    const rule = rules.at(-1);
    if (!rule) throw new Error(`_headers begins with a header and no path: ${line}`);
    const header = line.trim();
    if (header.startsWith('! ')) rule.unset.push(header.slice(2).toLowerCase());
    else rule.set.push([header.slice(0, header.indexOf(':')).toLowerCase(), header.slice(header.indexOf(':') + 1).trim()]);
  }
  const inOrder = rules.sort((a, b) => Buffer.compare(Buffer.from(a.pattern), Buffer.from(b.pattern)));
  return (path) => {
    const url = path.startsWith('https://') ? new URL(path) : null;
    const headers = new Map<string, string>();
    for (const { pattern, matches, unset, set } of inOrder) {
      const found = matches.exec(pattern.startsWith('/') ? url?.pathname ?? path : path);
      if (!found) continue;
      for (const name of unset) headers.delete(name);
      for (const [name, template] of set) {
        const value = template.replace(/:([A-Za-z]\w*)/g, (whole, key: string) => found.groups?.[key] ?? whole);
        headers.set(name, headers.has(name) ? `${headers.get(name)}, ${value}` : value);
      }
    }
    return headers;
  };
}
