/** Site-internal Markdown link targets in a body (`[text](/path)`), without query or fragment, outside code. */
export function internalLinks(body: string): string[] {
  const visible = body.replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
  return [...visible.matchAll(/\]\((\/[^)\s?#]*)[^)]*\)/g)].map((m) => m[1].replace(/\/+$/, '') || '/');
}
