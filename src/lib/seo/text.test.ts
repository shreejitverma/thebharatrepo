import { describe, expect, it } from 'vitest';
import { audit, decodeEntities, length, readHead, type PageHead } from './audit';
import { coreTitle, fitTitle, metaDescription, templateDescription, titleText } from './text';

const SITE = 'The Bharat Repo';

describe('titles', () => {
  it('uses the fullest candidate whose length is 50 to 65 characters, with the site name where it fits', () => {
    expect(fitTitle(['Ashoka (person, c. 268 to 232 BCE)', 'Ashoka (c. 268 to 232 BCE)', 'Ashoka'], SITE)).toBe('Ashoka (person, c. 268 to 232 BCE)');
    const name = 'Gandhari Birch-Bark Scrolls';
    // 76 with the site name, 58 without: the words that tell pages apart are kept, the site name goes.
    expect(fitTitle([`${name} (artifact, c. 1st century CE)`, `${name} (c. 1st century CE)`, name], SITE)).toEqual({ absolute: `${name} (artifact, c. 1st century CE)` });
    // Nothing in the range: the first that is not too long, with the site name if it fits.
    expect(fitTitle(['Rigveda (text, c. 1500 to 1200 BCE, oral composition in the Punjab)', 'Rigveda'], SITE)).toBe('Rigveda');
  });

  it('never cuts a title, and falls back to the barest candidate without the site name', () => {
    const long = 'Pala Illuminated Ashtasahasrika Prajnaparamita Codices (c. 1000 CE)';
    expect(length(long)).toBeGreaterThan(65);
    expect(fitTitle([long], SITE)).toEqual({ absolute: long });
    const longer = 'x'.repeat(80);
    expect(fitTitle([longer, 'y'.repeat(70)], SITE)).toEqual({ absolute: 'y'.repeat(70) });
    expect(titleText(fitTitle(['Ashoka'], SITE), SITE)).toBe('Ashoka | The Bharat Repo');
    expect(coreTitle({ absolute: long })).toBe(long);
    expect(() => fitTitle([' '], SITE)).toThrow();
  });

  it('cuts the long value of a description template, not the words that say what the page is', () => {
    const citation = `A. Author. (2001). ${'A very long title of a book about the past '.repeat(5).trim()}. Test Press.`;
    const en = templateDescription('{citation}. Every record in The Bharat Repo that cites it.', 'citation', citation);
    const hi = templateDescription('{citation}। The Bharat Repo की हर प्रविष्टि जो इसे उद्धृत करती है।', 'citation', citation);
    for (const d of [en, hi]) expect(length(d)).toBeLessThanOrEqual(160);
    expect(en).toMatch(/^A\. Author\. \(2001\)\. A very long .*\u2026 Every record in The Bharat Repo that cites it\.$/);
    expect(hi).toMatch(/\u2026 The Bharat Repo की हर प्रविष्टि जो इसे उद्धृत करती है।$/);
    expect(en).not.toBe(hi);
    expect(templateDescription('{citation}. Short.', 'citation', 'X. (2001). Y.')).toBe('X. (2001). Y. Short.');
  });

  it('counts characters, not UTF-16 units or bytes, for Devanagari too', () => {
    expect(length('अशोक')).toBe(4);
    expect(length('𝔸')).toBe(1);
  });
});

describe('meta descriptions', () => {
  const s1 = 'Ashoka, who called himself Devanampiya Piyadasi, was the third Maurya emperor.';
  const s2 = 'He came to the throne a few years before his consecration in about 268 BCE and reigned until about 232 BCE.';
  const s3 = 'After the conquest of Kalinga he turned to Buddhism.';

  it('keeps a summary that fits, and whole sentences when they reach 120 characters', () => {
    expect(metaDescription('Short and whole.')).toBe('Short and whole.');
    const two = `${s2} ${s3}`;
    expect(length(two)).toBeLessThanOrEqual(160);
    expect(metaDescription(`${two} ${s1} ${s1}`)).toBe(two);
  });

  it('cuts at a word with an ellipsis when whole sentences would be too short, and never passes 160', () => {
    const d = metaDescription(`${s1} ${s2} ${s3}`);
    expect(length(d)).toBeLessThanOrEqual(160);
    expect(length(d)).toBeGreaterThanOrEqual(120);
    expect(d.startsWith(s1)).toBe(true);
    expect(d.endsWith('…')).toBe(true);
    expect(d).not.toMatch(/\s…$/);
    // A single sentence longer than the limit.
    const one = metaDescription(`${'word '.repeat(60).trim()}.`);
    expect(length(one)).toBeLessThanOrEqual(160);
    expect(one).toMatch(/word…$/);
  });

  it('does not break a sentence at "c." before a year, and splits Hindi at the danda', () => {
    const circa = `The site was occupied from c. 2600 BCE and abandoned by c. 1900 BCE, as radiocarbon dates from several trenches show clearly. ${s2}`;
    expect(metaDescription(circa)).toMatch(/^The site was occupied from c\. 2600 BCE and abandoned by c\. 1900 BCE, as radiocarbon dates from several trenches show clearly\.$/);
    const hi = 'मौर्य राज्य ने पहली बार उपमहाद्वीप के बड़े भाग को एक शासन के अधीन जोड़ा, जैसा कि अशोक के अपने अभिलेखों से हम जानते हैं। इसका इतिहास यूनानी उद्धरण-अंशों और बाद के ग्रंथों से भी निर्मित होता है।';
    const first = 'मौर्य राज्य ने पहली बार उपमहाद्वीप के बड़े भाग को एक शासन के अधीन जोड़ा, जैसा कि अशोक के अपने अभिलेखों से हम जानते हैं।';
    // The first sentence alone is under 120 characters, so the second is cut at a word to fill the room.
    expect(length(first)).toBeLessThan(120);
    const d = metaDescription(hi);
    expect(d.startsWith(`${first} `)).toBe(true);
    expect(d.endsWith('\u2026')).toBe(true);
    expect(length(d)).toBeLessThanOrEqual(160);
    // With two whole sentences that reach 120, the cut is at the danda.
    expect(metaDescription(`${first} ${first} ${first}`, { min: 100, max: 160 })).toBe(first);
  });
});

describe('page audit', () => {
  const html = (o: { title?: string; description?: string; canonical?: string; lang?: string; h1?: number; hreflang?: Record<string, string>; jsonld?: string[]; robots?: string; og?: boolean }) =>
    `<!DOCTYPE html><html lang="${o.lang ?? 'en'}"><head>${o.title !== undefined ? `<title>${o.title}</title>` : ''}` +
    `${o.description !== undefined ? `<meta name="description" content="${o.description}"/>` : ''}` +
    `${o.robots ? `<meta name="robots" content="${o.robots}"/>` : ''}` +
    `${o.canonical ? `<link rel="canonical" href="${o.canonical}"/>` : ''}` +
    Object.entries(o.hreflang ?? {}).map(([l, h]) => `<link rel="alternate" hrefLang="${l}" href="${h}"/>`).join('') +
    `${o.og === false ? '' : '<meta property="og:image" content="https://x/og.png"/>'}` +
    (o.jsonld ?? []).map((t) => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"${t}"}</script>`).join('') +
    `</head><body>${'<h1>H</h1>'.repeat(o.h1 ?? 1)}</body></html>`;
  const en = 'https://s/a';
  const hi = 'https://s/hi/a';
  const pair = { en, hi, 'x-default': en };
  const ok = { description: 'd'.repeat(130), jsonld: ['BreadcrumbList'] };

  it('reads the head of a page, decoding entities', () => {
    const h = readHead(en, html({ ...ok, title: 'A &amp; B &#x27;c&#39; | The Bharat Repo', canonical: en, hreflang: pair }));
    expect(h).toMatchObject({ title: "A & B 'c' | The Bharat Repo", canonical: en, lang: 'en', h1: 1, noindex: false, ogImage: 'https://x/og.png', jsonLdTypes: ['BreadcrumbList'] });
    expect(h.hreflang).toEqual(pair);
    expect(decodeEntities('&quot;&lt;&gt;&nbsp;&unknown;')).toBe('"<> &unknown;');
  });

  it('reports missing fields, wrong h1 counts and language, one-sided hreflang, and duplicates among indexed pages only', () => {
    const heads: PageHead[] = [
      readHead(en, html({ ...ok, title: 'Same', canonical: en, hreflang: pair })),
      readHead(hi, html({ ...ok, title: 'Same', canonical: hi, lang: 'hi', hreflang: { en, 'x-default': en } })),
      readHead('https://s/b', html({ title: 'Same', canonical: 'https://s/b', h1: 2, og: false })),
      // A fallback page, canonical to another page, and a noindex page: neither counts for duplicates.
      readHead('https://s/hi/b', html({ ...ok, title: 'Same', canonical: 'https://s/b', lang: 'en' })),
      readHead('https://s/c', html({ ...ok, title: 'Same', canonical: 'https://s/c', robots: 'noindex, follow' })),
    ];
    const r = audit(heads, { expectLang: (u) => (u.includes('/hi/') ? 'hi' : 'en'), contentPage: (u) => u.endsWith('/b') });
    const problems = r.errors.map((e) => `${e.url} ${e.problem}`);
    expect(problems).toEqual(
      expect.arrayContaining([
        'https://s/a hreflang hi -> https://s/hi/a does not name the same set back',
        'https://s/hi/a the hreflang set does not include the canonical URL',
        'https://s/b no meta description',
        'https://s/b 2 <h1> elements',
        'https://s/b no og:image',
        'https://s/b no BreadcrumbList',
        'https://s/hi/b <html lang="en">, expected "hi"',
      ]),
    );
    expect(r.indexed).toBe(3);
    expect(r.duplicateTitles).toEqual([{ title: 'Same', urls: [en, hi, 'https://s/b'] }]);
    expect(r.titleShort.map((p) => p.url)).toEqual([en, hi, 'https://s/b']);
  });

  it('requires a printable page to be noindex with no canonical URL', () => {
    const print = 'https://s/learn/a/print';
    const opts = { expectLang: () => 'en', contentPage: () => false, noCanonical: (u: string) => u.endsWith('/print') };
    const good = readHead(print, html({ ...ok, title: 'P', robots: 'noindex, follow' }));
    expect(audit([good], opts).errors).toEqual([]);
    const withCanonical = readHead(print, html({ ...ok, title: 'P', canonical: print, robots: 'noindex, follow' }));
    expect(audit([withCanonical], opts).errors).toEqual([{ url: print, problem: 'a canonical URL on a page that must have none' }]);
    const indexable = readHead(print, html({ ...ok, title: 'P' }));
    expect(audit([indexable], opts).errors).toEqual([{ url: print, problem: 'indexable, but must be noindex' }]);
    // Every other page still needs its canonical.
    expect(audit([readHead(en, html({ ...ok, title: 'T' }))], opts).errors).toEqual([{ url: en, problem: 'no canonical URL' }]);
  });

  it('reads the links of a page and reports the internal links the caller requires', () => {
    const page = readHead(en, html({ ...ok, title: 'T', canonical: en }).replace('<h1>H</h1>', '<h1>H</h1><a href="/kaalchakra?id=x">K</a><a class="x" href="/archive#person">P</a>'));
    expect(page.links).toEqual(['/kaalchakra?id=x', '/archive#person']);
    const r = audit([page], { expectLang: () => 'en', contentPage: () => false, linkProblems: (h) => (h.links.some((l) => l.startsWith('/archive/')) ? [] : ['no link to another record']) });
    expect(r.errors).toEqual([{ url: en, problem: 'no link to another record' }]);
  });
});
