/**
 * A name set in a fixed-width box of a drawing: at most two lines of at most `max` characters each, broken at spaces,
 * the second line ending in an ellipsis when the name is longer. SVG text does not wrap, so the build breaks it.
 * Client-safe.
 */
export function nameLines(name: string, max: number): [string, string?] {
  const clean = name.replace(/\s+/g, ' ').trim();
  if ([...clean].length <= max) return [clean];
  const words = clean.split(' ');
  let first = '';
  let i = 0;
  while (i < words.length && [...(first ? `${first} ${words[i]}` : words[i])].length <= max) first = first ? `${first} ${words[i++]}` : words[i++];
  if (!first) {
    // One word longer than the line: cut it.
    const chars = [...words[0]];
    first = chars.slice(0, max - 1).join('') + '-';
    words[0] = chars.slice(max - 1).join('');
  }
  const rest = words.slice(i).join(' ');
  const chars = [...rest];
  return [first, chars.length <= max ? rest : `${chars.slice(0, max - 1).join('').trimEnd()}…`];
}
