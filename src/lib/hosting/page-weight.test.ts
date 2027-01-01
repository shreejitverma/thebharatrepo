import { describe, expect, it } from 'vitest';
import { PAGE_BUDGET, PAGE_CEILINGS, countElements, overWeight, weighPage } from './page-weight';

describe('page weight', () => {
  it('counts elements, not end tags, comments or the text of scripts and styles', () => {
    expect(countElements('<!DOCTYPE html><html><body><p>a &lt; b</p><br/><!-- <i></i> --><script>if(a<b)x="<b>"</script><svg><path d=""/></svg></body></html>')).toBe(7);
    expect(countElements('')).toBe(0);
  });

  it('weighs a page compressed, unpacked and in elements', () => {
    const html = Buffer.from(`<ul>${'<li>x</li>'.repeat(500)}</ul>`);
    const w = weighPage(html);
    expect(w).toMatchObject({ bytes: html.length, elements: 501 });
    expect(w.compressed).toBeGreaterThan(0);
    expect(w.compressed).toBeLessThan(html.length / 10);
  });

  it('names each limit a page is over, and only those', () => {
    expect(overWeight({ ...PAGE_BUDGET }, PAGE_BUDGET)).toBeNull();
    expect(overWeight({ compressed: 100_001, bytes: 10, elements: 6_001 }, PAGE_BUDGET)).toBe('100.0 KB compressed (limit 100.0 KB compressed), 6001 elements (limit 6000 elements)');
  });

  it('holds only pages of the epics to a ceiling of their own', () => {
    expect(Object.keys(PAGE_CEILINGS)).toEqual(['/mahabharata/tree', '/mahabharata/lineages/compare/yadava', '/ramayana/tree']);
  });
});
