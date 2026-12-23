/**
 * The mark of a line a character tells: an opening quotation mark in a small disc, so the line is told from the
 * narrator's by its shape and not by colour alone. Decorative: the line's own name and the lists say who tells it.
 */
export function SpokenMarkShape() {
  return (
    <>
      <circle r={5.8} />
      <path d="M-.4-2.6C-2.1-2.1-3.1-.8-3.1.8a1.4 1.4 0 1 0 1.4-1.3C-1.6-1.2-1.1-1.6-.2-1.9ZM3.1-2.6C1.4-2.1.4-.8.4.8A1.4 1.4 0 1 0 1.8-.5C1.9-1.2 2.4-1.6 3.3-1.9Z" />
    </>
  );
}

export default function SpokenMark({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g className="spoken-mark" transform={`translate(${x} ${y})${scale === 1 ? '' : ` scale(${scale})`}`} aria-hidden="true">
      <SpokenMarkShape />
    </g>
  );
}
