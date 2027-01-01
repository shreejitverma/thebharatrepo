/**
 * Markdown renditions of the content pages, for AI agents and other readers that want the text without the page:
 * every entity, article, source, learning path and published debate, served at its page URL plus ".md"
 * (scripts/build-agent-files.ts writes them as static files).
 *
 * Each rendition carries what the page does, in reading order: title, summary, datings with their grades and lenses,
 * claims with numbered citations, relations as links, and a numbered list of the cited works with their verified
 * identifiers, then the review status, the canonical URL, the licence and how to cite. Links to other content pages
 * point at their Markdown renditions; links to every other page at the page itself. Pure functions of the content.
 */

import YAML from 'yaml';
import type { Article, ContentGraph, DebateDoc, LearningPathDoc } from '../content/load';
import { CITATION_GROUP, extractCitations, parseCitationGroup } from '../content/load';
import type { CitationRef, Dating, Entity, Leader, OrderOfBattle, Source } from '../content/schema';
import { applyOrderTranslation } from '../content/translations';
import { LOCALES } from '../../i18n/locales';
import {
  CATEGORY_LABELS,
  BOND_INBOUND_LABELS,
  BOND_LABELS,
  GRADE_LABELS,
  KIN_LABELS,
  KIN_RELATION_INBOUND_LABELS,
  KIN_RELATION_LABELS,
  PARENTAGE_LABELS,
  PORTION_LABELS,
  BOND_STATUS_LABELS,
  ORIGIN_MODE_LABELS,
  KIND_LABELS,
  METHOD_LABELS,
  READING_LEVEL_LABELS,
  ROUTE_KIND_LABELS,
  isTraditional,
  reviewStatusText,
  type Grade,
} from '../content/labels';
import { primaryDating, rankDatings, summarizeDatings } from '../content/lens';
import { buildReferences, toCitationUse, type CitedBy, type EntityContext } from '../content/references';
import { relationGroups } from '../content/relations';
import { FAMILY_GROUPS, kinshipOf, parseNodeRef, type Family, type KinLink, type TieLink } from '../content/kinship';
import { debateHref, debatePlacement, placementLabel, publishedDebates } from '../content/debates';
import { learnHref, pathPlacement, pathsForEntity, resolveSteps } from '../content/learning';
import { entityHref, kaalchakraHref, sourceHref } from '../content/hrefs';
import { formatSource } from '../content/kaalchakra';
import { sourceIdentifiers, verifiedImage } from '../content/verification';
import { DATA_LICENSE, DATA_LICENSE_URL } from '../content/open-data';
import { REPO_URL, SITE_NAME, SITE_URL } from '../content/site-url';
import { formatRange, formatYear, rangeAnchor } from '../time';
import { articleHref, markdownPath } from './pages';

export interface MarkdownContext {
  graph: ContentGraph;
  /** Source id -> everything citing it (buildCitationIndex). */
  citedBy: ReadonlyMap<string, CitedBy>;
  /** Paths of the pages that have a Markdown rendition; links to them point at it. */
  markdownPaths: ReadonlySet<string>;
  site?: string;
}

/* ---------- Inline helpers ---------- */

/** Escapes the characters that would turn plain content text into Markdown syntax. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>]/g, '\\$&');
}

/**
 * A link target in a Markdown page: the Markdown rendition when the page has one, else the page with its query or
 * fragment (`rest`, which means nothing in a rendition and is dropped there).
 */
function linkTo(ctx: MarkdownContext, path: string, rest = ''): string {
  const site = ctx.site ?? SITE_URL;
  return ctx.markdownPaths.has(path) ? `${site}${markdownPath(path)}` : `${site}${path}${rest}`;
}

function link(ctx: MarkdownContext, text: string, path: string): string {
  return `[${escapeMarkdown(text)}](${linkTo(ctx, path)})`;
}

function gradeText(grade: Grade): string {
  return `grade ${grade} (${GRADE_LABELS[grade].toLowerCase()})`;
}

function lensText(traditional: boolean): string {
  return traditional ? 'Tradition lens' : 'Scholarship lens';
}

/** Numbers cited works in order of first use, each once, with every distinct locator; markers read "[2, p. 14]". */
class References {
  private readonly order = new Map<string, number>();

  constructor(private readonly ctx: MarkdownContext) {}

  marker(refs: readonly CitationRef[]): string {
    const parts = refs.map((ref) => {
      const { id, locator } = toCitationUse(ref);
      let n = this.order.get(id);
      if (n === undefined) {
        n = this.order.size + 1;
        this.order.set(id, n);
      }
      return locator ? `${n}, ${escapeMarkdown(locator)}` : String(n);
    });
    return parts.length ? `[${parts.join('; ')}]` : '';
  }

  get size(): number {
    return this.order.size;
  }

  /** The numbered list of works, as a "## Sources" section; empty when nothing was cited. */
  section(heading = 'Sources'): string[] {
    if (!this.order.size) return [];
    return [`## ${heading}`, '', ...[...this.order].map(([id, n]) => `${n}. ${sourceLine(this.ctx, id)}`), ''];
  }
}

/** One cited work: its citation, its identifiers (linked only when verified) and its source record. */
function sourceLine(ctx: MarkdownContext, id: string): string {
  const s = ctx.graph.sources.get(id);
  if (!s) throw new Error(`markdown: unknown source ${id}`);
  return `${escapeMarkdown(formatSource(s))}. ${identifierText(s)}${identifierText(s) ? ' ' : ''}Source record: ${linkTo(ctx, sourceHref(s.id))}`;
}

function identifierText(s: Source): string {
  return sourceIdentifiers(s)
    .map((i) => (i.href ? `${i.kind} [${escapeMarkdown(i.value)}](${i.href}).` : `${i.kind} \`${i.value}\` (unverified, not linked).`))
    .join(' ');
}

function frontmatter(fields: Record<string, string | undefined>): string[] {
  const defined = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  return ['---', YAML.stringify(defined, { lineWidth: 0 }).trimEnd(), '---', ''];
}

function footer(ctx: MarkdownContext, path: string, title: string, review?: Parameters<typeof reviewStatusText>[0]): string[] {
  const site = ctx.site ?? SITE_URL;
  const canonical = `${site}${path}`;
  return [
    '---',
    '',
    ...(review ? [`- Review status: ${reviewStatusText(review)}.`] : []),
    `- Canonical page: ${canonical}`,
    `- Evidence grades and lenses: ${site}/methodology`,
    `- Licence: ${DATA_LICENSE} (${DATA_LICENSE_URL}). Attribute ${SITE_NAME} with a link to the canonical page, indicate changes, and share adaptations under the same licence.`,
    `- Cite as: ${SITE_NAME}, "${title}", ${canonical}. Cite the works listed under Sources for the evidence itself.`,
    `- Report an error: ${REPO_URL}/issues`,
    '',
  ];
}

function datingLine(d: Dating, refs: References): string {
  const parts = [`**${formatRange(d.range)}**${d.label ? `, ${escapeMarkdown(d.label)}` : ''}.`];
  parts.push(`${METHOD_LABELS[d.method]}, ${gradeText(d.grade)}, ${lensText(isTraditional(d.method))}.`);
  if (d.note) parts.push(escapeMarkdown(d.note));
  parts.push(`Sources: ${refs.marker(d.sources)}`);
  return `- ${parts.join(' ')}`;
}

function datingSection(datings: readonly Dating[], refs: References): string[] {
  const ordered = rankDatings(datings, (d) => isTraditional(d.method));
  return [
    '## When, and how we know',
    '',
    'Scholarship first, then tradition; within each, the best evidence grade first. The first dating stands for the record.',
    '',
    ...ordered.map((d) => datingLine(d, refs)),
    '',
  ];
}

function years(x: { from?: number; to?: number }): string {
  return x.from !== undefined && x.to !== undefined ? ` (${formatYear(x.from)} to ${formatYear(x.to)})` : '';
}

/* ---------- Entities ---------- */

const FAMILY_HEADINGS: Record<(typeof FAMILY_GROUPS)[number], string> = { parents: 'Parents', spouses: 'Spouses', siblings: 'Siblings', children: 'Children', coSpouses: 'Co-spouses', inLaws: 'In-laws', siblingsInLaw: 'Siblings-in-law', cousins: 'Cousins' };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The Family section of a person's page: the kinship the build derives from the authored bonds (kinship.ts), each
 * line with the telling that says so and, for a parent, child or spouse, the place in its text. Empty for an entity
 * without bonds, so every other page is unchanged.
 */
function familySection(ctx: MarkdownContext, e: Entity, refs: References): string[] {
  const g = ctx.graph;
  const family: Family | undefined = kinshipOf(g).get(e.id);
  if (!family && !e.origin) return [];
  const person = (id: string) => {
    const other = g.entities.get(id);
    if (other) return link(ctx, other.names.en, entityHref(other.id));
    // A name-only member of a catalogue has a name and no page.
    const node = parseNodeRef(id);
    const member = node && g.lineages.find((l) => l.id === node.lineage)?.members.find((m) => 'node' in m && m.node === node.node);
    return escapeMarkdown(member && 'node' in member ? member.name.en : id);
  };
  const told = (telling: string) => fmtTold(g.tellings.get(telling)?.label ?? telling);
  const kin = (l: KinLink) =>
    `- ${capital(KIN_LABELS[l.term])}: ${person(l.id)}` +
    (l.parentage ? `, ${PARENTAGE_LABELS[l.parentage]}` : '') +
    (l.patronymic ? ' (read from a patronymic)' : '') +
    (l.via?.length ? `, through ${l.via.map(person).join(' and ')}` : '') +
    (l.legal ? ', and of the same legal father' : '') +
    (l.marriage ? `, ${escapeMarkdown(l.marriage)}` : '') +
    (l.contested ? `, ${BOND_STATUS_LABELS.contested}` : '') +
    `. ${told(l.telling)}.` +
    (l.note ? ` ${escapeMarkdown(l.note)}` : '') +
    (l.sources?.length ? ` Sources: ${refs.marker(l.sources)}` : '');
  const out = ['## Family', '', 'Each line gives a tie as one telling of the story states it, with that telling named. A tie without a source line is derived from the parent, child and spouse ties of the same telling.', ''];
  if (e.origin) {
    out.push('### Origin', '', `- ${capital(ORIGIN_MODE_LABELS[e.origin.mode])}. ${told(e.origin.telling)}.${e.origin.note ? ` ${escapeMarkdown(e.origin.note)}` : ''} Sources: ${refs.marker(e.origin.sources)}`, '');
  }
  if (!family) return out;
  // What the other person is to this one, or this one to them: "Maternal uncle: X", "slain by X", "slew Y".
  const tie = (t: TieLink) => {
    const label = t.relation ? `${(t.direction === 'outbound' ? KIN_RELATION_LABELS : KIN_RELATION_INBOUND_LABELS)[t.relation]}:` : t.direction === 'outbound' ? BOND_LABELS[t.bond] : BOND_INBOUND_LABELS[t.bond];
    const event = t.event ? g.entities.get(t.event) : undefined;
    return `${capital(label)} ${person(t.id)}${t.portion ? `, ${PORTION_LABELS[t.portion]}` : ''}${event ? `, in ${link(ctx, event.names.en, entityHref(event.id))}` : ''}${t.contested ? `, ${BOND_STATUS_LABELS.contested}` : ''}`;
  };
  const how = (t: { role?: string; parentage?: keyof typeof PARENTAGE_LABELS }) => (t.role && t.parentage ? ` (as ${t.role}, ${PARENTAGE_LABELS[t.parentage]})` : '');
  for (const group of FAMILY_GROUPS) {
    if (!family[group].length) continue;
    out.push(`### ${FAMILY_HEADINGS[group]}`, '', ...family[group].map(kin), '');
  }
  if (family.ties.length) {
    out.push('### Other bonds', '', `Each line reads "${escapeMarkdown(e.names.en)} <bond> <person>"; a line that names a kinship says what that person is to ${escapeMarkdown(e.names.en)}, as the text states it.`, '');
    for (const t of family.ties) out.push(`- ${tie(t)}. ${told(t.telling)}.${t.note ? ` ${escapeMarkdown(t.note)}` : ''} Sources: ${refs.marker(t.sources)}`);
    out.push('');
  }
  if (family.asserted.length) {
    out.push('### Said by a character', '', 'A tie on this list is asserted by a character of the story, not stated by its narrator. It is recorded as that character\'s statement and enters none of the lists above.', '');
    for (const t of family.asserted) out.push(`- ${tie(t)}${how(t)}, as ${person(t.speaker)} says. ${told(t.telling)}.${t.note ? ` ${escapeMarkdown(t.note)}` : ''} Sources: ${refs.marker(t.sources)}`);
    out.push('');
  }
  if (family.qualified.length) {
    out.push('### Denied, conditional or foretold', '', 'A tie on this list is one its telling denies, states under a condition it leaves open, or only foretells. It enters none of the lists above.', '');
    for (const t of family.qualified) out.push(`- ${tie(t)}${how(t)}: ${BOND_STATUS_LABELS[t.status]}${t.speaker ? `, as ${person(t.speaker)} says` : ''}. ${told(t.telling)}.${t.note ? ` ${escapeMarkdown(t.note)}` : ''} Sources: ${refs.marker(t.sources)}`);
    out.push('');
  }
  return out;
}

/** "As told in <telling>": the locator is given with the numbered source that follows. */
function fmtTold(telling: string): string {
  return `As told in ${escapeMarkdown(telling)}`;
}

/**
 * The order of battle of a war, on the page of its event: what the war view of its hub shows. The notes are in English
 * and, under each, in every language that has them (translations.ts), since the renditions are in English only and no
 * other text of the page depends on the language.
 */
function orderSection(ctx: MarkdownContext, e: Entity, refs: References): string[] {
  const g = ctx.graph;
  const order = g.ordersOfBattle.get(e.id);
  if (!order) return [];
  const translated = [...g.translations].flatMap(([locale, set]) => {
    const t = set.ordersOfBattle.get(order.war);
    return t ? [{ name: LOCALES[locale].name, stale: t.stale, order: applyOrderTranslation(order, t.data) }] : [];
  });
  const first = order.sides[0].leaders[0]?.telling ?? order.sides[0].strength[0]?.telling;
  const label = (telling: string) => g.tellings.get(telling)?.label ?? telling;
  /** Named only where it is not the telling the section opens with. */
  const told = (telling: string) => (telling === first ? '' : ` ${fmtTold(label(telling))}.`);
  const notes = (note: string | undefined, of: (o: OrderOfBattle) => string | undefined) =>
    note ? [`  - Note: ${escapeMarkdown(note)}`, ...translated.map((t) => `  - ${t.name}${t.stale ? ' (the English has changed since)' : ''}: ${escapeMarkdown(of(t.order)!)}`)] : [];
  const row = (l: Pick<Leader, 'person' | 'name' | 'realm' | 'telling' | 'sources' | 'command' | 'akshauhinis' | 'note'>, of: (o: OrderOfBattle) => string | undefined) => {
    const who = l.person ? link(ctx, g.entities.get(l.person)!.names.en, entityHref(l.person)) : escapeMarkdown(l.name!.en);
    const facts = [
      ...(l.command ? [`commands ${l.command.of === 'host' ? 'the host' : 'a division'} ${refs.marker(l.command.sources)}`] : []),
      ...(l.akshauhinis ? [`brings ${akshauhinis(l.akshauhinis.count)} ${refs.marker(l.akshauhinis.sources)}`] : []),
    ];
    return [`- ${who}${l.realm ? ` of ${escapeMarkdown(l.realm.en)}` : ''}${l.sources ? ` ${refs.marker(l.sources)}` : ''}${facts.length ? `: ${facts.join('; ')}` : ''}.${told(l.telling)}`, ...notes(l.note, of)];
  };
  return [
    '## Order of battle',
    '',
    `As told in ${escapeMarkdown(label(first))}, unless a line names another telling. A total is the telling's own and is never added up from the parts; a name without a link has no record in the archive.`,
    '',
    ...(order.unit ? [`- One akshauhini ${refs.marker(order.unit.sources)}.${told(order.unit.telling)}`, ...notes(order.unit.note, (o) => o.unit?.note), ''] : []),
    ...order.sides.flatMap((side, i) => [
      `### ${escapeMarkdown(side.name.en)}`,
      '',
      ...side.strength.flatMap((t, j) => [`- Strength: ${akshauhinis(t.akshauhinis)} ${refs.marker(t.sources)}.${told(t.telling)}`, ...notes(t.note, (o) => o.sides[i].strength[j].note)]),
      ...side.leaders.flatMap((l, j) => row(l, (o) => o.sides[i].leaders[j].note)),
      '',
    ]),
    ...(order.apart.length ? ['### Who joined neither side', '', ...order.apart.flatMap((l, j) => row(l, (o) => o.apart[j].note)), ''] : []),
  ];
}

const akshauhinis = (n: number) => `${n} akshauhini${n === 1 ? '' : 's'}`;

export function entityMarkdown(ctx: MarkdownContext, e: Entity): string {
  const g = ctx.graph;
  const path = entityHref(e.id);
  const refs = new References(ctx);
  const names = [e.names.iast, e.names.native].filter(Boolean).map((n) => escapeMarkdown(n!));
  const facts = [
    `- Kind: ${KIND_LABELS[e.kind]} (${e.type})`,
    `- Primary date: ${summarizeDatings(e.datings)}`,
    ...(e.names.alternates?.length ? [`- Also known as: ${e.names.alternates.map(escapeMarkdown).join('; ')}`] : []),
    ...(e.region ? [`- Region: ${escapeMarkdown(e.region)}`] : []),
    ...(e.location ? [`- Place: ${escapeMarkdown(e.location.name)} (latitude ${e.location.lat}, longitude ${e.location.lon})`] : []),
    ...(e.wikidata ? [`- Wikidata: [${e.wikidata}](https://www.wikidata.org/wiki/${e.wikidata})`] : []),
    `- On the Kaalchakra: ${ctx.site ?? SITE_URL}${kaalchakraHref({ id: e.id })}`,
  ];
  const img = e.image ? verifiedImage(e.image.commons) : null;
  if (img && e.image) facts.push(`- Image: [${escapeMarkdown(e.image.alt)}](${img.pageUrl}), Wikimedia Commons, ${escapeMarkdown(img.license)}${img.artist ? `, ${escapeMarkdown(img.artist)}` : ''}`);

  const body: string[] = [`# ${escapeMarkdown(e.names.en)}`, '', ...(names.length ? [names.join(' · '), ''] : []), escapeMarkdown(e.summary), '', ...facts, ''];
  if (e.summaries?.teen || e.summaries?.kids) {
    body.push('## Other reading levels', '');
    if (e.summaries.teen) body.push(`- ${READING_LEVEL_LABELS.teen}: ${escapeMarkdown(e.summaries.teen)}`);
    if (e.summaries.kids) body.push(`- ${READING_LEVEL_LABELS.kids}: ${escapeMarkdown(e.summaries.kids)}`);
    body.push('');
  }
  body.push(...datingSection(e.datings, refs));
  if (e.debate) body.push('## Where scholars disagree', '', escapeMarkdown(e.debate), '');
  if (e.claims.length) body.push('## Key claims', '', ...e.claims.map((c) => `- ${escapeMarkdown(c.text)} Evidence: ${gradeText(c.grade)}. Sources: ${refs.marker(c.sources)}`), '');
  if (e.extents?.length) {
    body.push('## Extent on the map', '', ...e.extents.map((x) => `- ${escapeMarkdown(x.label ?? 'Approximate extent')}${years(x)}${x.note ? `. ${escapeMarkdown(x.note)}` : ''}. Evidence: ${gradeText(x.grade)}. Sources: ${refs.marker(x.sources)}`), '');
  }
  if (e.routes?.length) {
    body.push('## Routes on the map', '', ...e.routes.map((r) => `- ${escapeMarkdown(r.label)}, ${ROUTE_KIND_LABELS[r.kind]}${years(r)}${r.note ? `. ${escapeMarkdown(r.note)}` : ''}. Evidence: ${gradeText(r.grade)}. Sources: ${refs.marker(r.sources)}`), '');
  }

  const anchor = (id: string) => {
    const other = g.entities.get(id);
    return other ? rangeAnchor(primaryDating(other.datings).range) : 0;
  };
  const groups = relationGroups(g.entities, g.inbound, e.id, (a, b) => anchor(a) - anchor(b) || a.localeCompare(b));
  if (groups.length) {
    body.push('## Relations', '', `Each line reads "${escapeMarkdown(e.names.en)} <relation> <record>".`, '');
    for (const group of groups) {
      body.push(`### ${escapeMarkdown(group.label.charAt(0).toUpperCase() + group.label.slice(1))}`, '');
      for (const edge of group.edges) {
        const other = g.entities.get(edge.other)!;
        body.push(`- ${link(ctx, other.names.en, entityHref(other.id))}, ${summarizeDatings(other.datings)}${edge.note ? `. ${escapeMarkdown(edge.note)}` : ''}`);
      }
      body.push('');
    }
  }
  body.push(...familySection(ctx, e, refs));
  body.push(...orderSection(ctx, e, refs));
  const debates = publishedDebates(g.debates).filter((d) => d.relatedEntities.includes(e.id));
  if (debates.length) body.push('## Debates', '', ...debates.map((d) => `- ${link(ctx, d.title, debateHref(d))}: ${escapeMarkdown(d.question)}`), '');
  const paths = pathsForEntity(g, e.id);
  if (paths.length) body.push('## Learning paths', '', ...paths.map((p) => `- ${link(ctx, p.title, learnHref(p))}, ${READING_LEVEL_LABELS[p.level]} level`), '');
  const articles = g.articlesByEntity.get(e.id) ?? [];
  if (articles.length) body.push('## Articles', '', ...articles.map((a) => `- ${link(ctx, a.title, articleHref(a))}`), '');
  body.push(...refs.section());

  return [
    ...frontmatter({ title: e.names.en, url: `${ctx.site ?? SITE_URL}${path}`, kind: KIND_LABELS[e.kind], type: e.type, id: e.id, license: DATA_LICENSE }),
    ...body,
    ...footer(ctx, path, e.names.en, e.review),
  ].join('\n');
}

/* ---------- Articles ---------- */

/** Rewrites a site-internal link target "/path?query#fragment" to an absolute URL, its Markdown rendition when it has one. */
function rewriteInternalLinks(ctx: MarkdownContext, body: string): string {
  return body.replace(/\]\((\/[^)\s?#]*)([^)\s]*)\)/g, (_all, path: string, rest: string) => `](${linkTo(ctx, path.replace(/\/+$/, '') || '/', rest)})`);
}

export function articleMarkdown(ctx: MarkdownContext, a: Article): string {
  const g = ctx.graph;
  const path = articleHref(a);
  // The numbering of the HTML page (render.ts): in-text citations in order of first use, then the datings' sources.
  const numbered = buildReferences(extractCitations(a.body), a.datings.flatMap((d) => d.sources.map(toCitationUse)));
  const number = new Map(numbered.map((r) => [r.id, r.n]));
  const text = rewriteInternalLinks(ctx, a.body).replace(CITATION_GROUP, (_all, inner: string) => {
    const cites = parseCitationGroup(inner).map((c) => {
      const n = number.get(c.id);
      if (n === undefined) throw new Error(`markdown: ${a.file} cites unknown source ${c.id}`);
      return c.locator ? `${n}, ${c.locator}` : String(n);
    });
    return `\\[${cites.join('; ')}\\]`;
  });
  const datingMarker = (d: Dating) =>
    `[${d.sources.map((ref) => {
      const { id, locator } = toCitationUse(ref);
      return locator ? `${number.get(id)}, ${escapeMarkdown(locator)}` : String(number.get(id));
    }).join('; ')}]`;
  const ordered = rankDatings(a.datings, (d) => isTraditional(d.method));
  const linked = a.entities.map((id) => g.entities.get(id)).filter((e) => e !== undefined);

  const body = [
    `# ${escapeMarkdown(a.title)}`,
    '',
    escapeMarkdown(a.summary),
    '',
    `- Category: ${link(ctx, CATEGORY_LABELS[a.category], `/${a.category}`)}`,
    `- Primary date: ${summarizeDatings(a.datings)}`,
    `- Published: ${a.date}${a.updated ? `; updated ${a.updated}` : ''}`,
    '',
    '## When, and how we know',
    '',
    'Scholarship first, then tradition; within each, the best evidence grade first.',
    '',
    ...ordered.map((d) =>
      `- **${formatRange(d.range)}**${d.label ? `, ${escapeMarkdown(d.label)}` : ''}. ${METHOD_LABELS[d.method]}, ${gradeText(d.grade)}, ${lensText(isTraditional(d.method))}.${d.note ? ` ${escapeMarkdown(d.note)}` : ''} Sources: ${datingMarker(d)}`,
    ),
    '',
    '## Article',
    '',
    text.trim(),
    '',
    ...(linked.length ? ['## In the archive', '', ...linked.map((e) => `- ${link(ctx, e.names.en, entityHref(e.id))}, ${summarizeDatings(e.datings)}`), ''] : []),
    ...(numbered.length
      ? ['## Sources', '', ...numbered.map((r) => `${r.n}. ${sourceLine(ctx, r.id)}${r.locators.length ? ` Cited at: ${r.locators.map(escapeMarkdown).join('; ')}.` : ''}`), '']
      : []),
  ];
  return [
    ...frontmatter({ title: a.title, url: `${ctx.site ?? SITE_URL}${path}`, category: CATEGORY_LABELS[a.category], published: a.date, updated: a.updated, license: DATA_LICENSE }),
    ...body,
    ...footer(ctx, path, a.title, a.review),
  ].join('\n');
}

/* ---------- Sources ---------- */

function contextLine(ctx: EntityContext, md: MarkdownContext): string {
  const at = ctx.locators.length ? `, cited at ${ctx.locators.map(escapeMarkdown).join('; ')}` : '';
  const told = (telling: string) => `as told in ${escapeMarkdown(md.graph.tellings.get(telling)?.label ?? telling)}`;
  switch (ctx.kind) {
    case 'dating':
      return `Dating ${formatRange(ctx.dating.range)}, ${METHOD_LABELS[ctx.dating.method]}${ctx.dating.label ? ` (${escapeMarkdown(ctx.dating.label)})` : ''}, grade ${ctx.dating.grade}${at}`;
    case 'claim':
      return `Claim: ${escapeMarkdown(ctx.claim.text)} Grade ${ctx.claim.grade}${at}`;
    case 'extent':
      return `Extent on the map: ${escapeMarkdown(ctx.extent.label ?? 'Approximate extent')}${years(ctx.extent)}, grade ${ctx.extent.grade}${at}`;
    case 'route':
      return `Route on the map: ${escapeMarkdown(ctx.route.label)}, ${ROUTE_KIND_LABELS[ctx.route.kind]}${years(ctx.route)}, grade ${ctx.route.grade}${at}`;
    case 'bond': {
      const b = ctx.bond;
      const person = (id: string) => {
        const e = md.graph.entities.get(id);
        return e ? link(md, e.names.en, entityHref(id)) : escapeMarkdown(id);
      };
      const details = [
        ...(b.role ? [b.role] : []),
        ...(b.parentage ? [PARENTAGE_LABELS[b.parentage]] : []),
        ...(b.relation ? [KIN_RELATION_LABELS[b.relation]] : []),
        ...(b.status && b.status !== 'stated' ? [BOND_STATUS_LABELS[b.status]] : []),
        ...(b.speaker ? [`as ${person(b.speaker)} says`] : []),
      ];
      return `Bond: ${BOND_LABELS[b.bond]} ${person(b.target)}${details.length ? ` (${details.join(', ')})` : ''}, ${told(b.telling)}${at}`;
    }
    case 'origin':
      return `Birth: ${ORIGIN_MODE_LABELS[ctx.origin.mode]}, ${told(ctx.origin.telling)}${at}`;
    case 'formation':
      return `Battle formation: ${escapeMarkdown(ctx.formation.name)}${at}`;
  }
}

export function sourceMarkdown(ctx: MarkdownContext, s: Source): string {
  const site = ctx.site ?? SITE_URL;
  const path = sourceHref(s.id);
  const cited = ctx.citedBy.get(s.id);
  const facts: [string, string | number | undefined][] = [
    ['Type', s.type.replace(/-/g, ' ')],
    ['Authors', s.authors.join('; ') || undefined],
    ['Editors', s.editors.join('; ') || undefined],
    ['Year', s.year],
    ['Publisher', s.publisher],
    ['Journal', s.journal],
    ['Volume', s.volume],
    ['Pages', s.pages],
    ['Corpus', s.corpus],
  ];
  const ids = sourceIdentifiers(s);
  const body: string[] = [
    `# ${escapeMarkdown(s.title)}`,
    '',
    escapeMarkdown(formatSource(s)),
    '',
    ...facts.filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `- ${k}: ${escapeMarkdown(String(v))}`),
    ...ids.map((i) => (i.href ? `- ${i.kind}: [${escapeMarkdown(i.value)}](${i.href})` : `- ${i.kind}: \`${i.value}\` (not linked: only a source's verified identifiers are linked)`)),
    ...(s.note ? [`- Note: ${escapeMarkdown(s.note)}`] : []),
    '',
    '## Cited in the archive',
    '',
  ];
  const total = cited ? cited.entities.length + cited.articles.length + cited.corrections.length + cited.quizzes.length + cited.debates.length : 0;
  if (!cited || total === 0) body.push('0 records cite this source.', '');
  else {
    if (cited.articles.length) {
      body.push(`### Articles (${cited.articles.length})`, '');
      for (const { article: a, inText, dating, locators } of cited.articles) {
        const how = [inText ? `cited ${inText === 1 ? 'once' : `${inText} times`} in the text` : '', dating ? 'for its dating' : ''].filter(Boolean).join(' and ');
        body.push(`- ${link(ctx, a.title, articleHref(a))}: ${how}${locators.length ? `, at ${locators.map(escapeMarkdown).join('; ')}` : ''}`);
      }
      body.push('');
    }
    if (cited.entities.length) {
      body.push(`### Archive records (${cited.entities.length})`, '');
      for (const { entity: e, contexts } of cited.entities) {
        body.push(`- ${link(ctx, e.names.en, entityHref(e.id))}, ${KIND_LABELS[e.kind]}`, ...contexts.map((c) => `  - ${contextLine(c, ctx)}`));
      }
      body.push('');
    }
    if (cited.corrections.length) {
      body.push(`### Corrections (${cited.corrections.length})`, '');
      for (const { correction: c, anchor, locator } of cited.corrections) {
        body.push(`- [${c.date}: ${escapeMarkdown(c.target)}](${site}/corrections#${anchor})${locator ? `, cited at ${escapeMarkdown(locator)}` : ''}`);
      }
      body.push('');
    }
    if (cited.quizzes.length) {
      body.push(`### Learning-path quizzes (${cited.quizzes.length})`, '');
      for (const { path: p, questions } of cited.quizzes) {
        body.push(`- ${link(ctx, p.title, learnHref(p))}`, ...questions.map((q) => `  - ${escapeMarkdown(q.question)}${q.locator ? `, cited at ${escapeMarkdown(q.locator)}` : ''}`));
      }
      body.push('');
    }
    if (cited.debates.length) {
      body.push(`### Debates (${cited.debates.length})`, '');
      for (const { debate: d, contexts } of cited.debates) {
        body.push(`- ${link(ctx, d.title, debateHref(d))}`, ...contexts.map((c) => `  - ${escapeMarkdown(c.label)}${c.locators.length ? `, cited at ${c.locators.map(escapeMarkdown).join('; ')}` : ''}`));
      }
      body.push('');
    }
  }
  return [
    ...frontmatter({ title: s.title, url: `${site}${path}`, type: s.type, id: s.id, license: DATA_LICENSE }),
    ...body,
    ...footer(ctx, path, s.title),
  ].join('\n');
}

/* ---------- Learning paths ---------- */

export function learningMarkdown(ctx: MarkdownContext, p: LearningPathDoc): string {
  const g = ctx.graph;
  const path = learnHref(p);
  const refs = new References(ctx);
  const place = pathPlacement(g, p);
  const steps = resolveSteps(g, p);
  const letter = (i: number) => String.fromCharCode(65 + i);
  const body: string[] = [
    `# ${escapeMarkdown(p.title)}`,
    '',
    escapeMarkdown(p.summary),
    '',
    `- Level: ${READING_LEVEL_LABELS[p.level]}`,
    `- Audience: ${escapeMarkdown(p.audience)}`,
    ...(place ? [`- When: ${placementLabel(place)}`] : []),
    `- Printable pack: ${ctx.site ?? SITE_URL}${path}/print`,
    '',
    '## Goals',
    '',
    ...p.goals.map((goal) => `- ${escapeMarkdown(goal)}`),
    '',
    '## Steps',
    '',
    ...steps.map((s, i) => `${i + 1}. ${link(ctx, s.title, s.href)}: ${escapeMarkdown(s.step.note)}`),
    '',
  ];
  if (p.quiz.length) {
    body.push('## Quiz', '', 'Each question has one correct choice. The answer and why every choice is right or wrong follow the choices.', '');
    p.quiz.forEach((q, i) => {
      const correct = q.choices.findIndex((c) => c.correct);
      body.push(
        `### Question ${i + 1}`,
        '',
        escapeMarkdown(q.question),
        '',
        ...q.choices.map((c, j) => `- ${letter(j)}. ${escapeMarkdown(c.text)}`),
        '',
        `Answer: ${letter(correct)}. Sources: ${refs.marker(q.sources)}`,
        '',
        ...q.choices.map((c, j) => `- ${letter(j)} is ${c.correct ? 'correct' : 'wrong'}: ${escapeMarkdown(c.explanation)}`),
        '',
      );
    });
  }
  body.push(...refs.section());
  return [
    ...frontmatter({ title: p.title, url: `${ctx.site ?? SITE_URL}${path}`, level: READING_LEVEL_LABELS[p.level], id: p.id, license: DATA_LICENSE }),
    ...body,
    ...footer(ctx, path, p.title, p.review),
  ].join('\n');
}

/* ---------- Debates ---------- */

export function debateMarkdown(ctx: MarkdownContext, d: DebateDoc): string {
  if (!d.published) throw new Error(`markdown: ${d.id} is unpublished and must never be rendered`);
  const g = ctx.graph;
  const path = debateHref(d);
  const refs = new References(ctx);
  const place = debatePlacement(g, d);
  const evidence = (ev: { text: string; grade: Grade; sources: CitationRef[] }) => `- ${escapeMarkdown(ev.text)} Evidence: ${gradeText(ev.grade)}. Sources: ${refs.marker(ev.sources)}`;
  const body: string[] = [
    `# ${escapeMarkdown(d.title)}`,
    '',
    `**${escapeMarkdown(d.question)}**`,
    '',
    escapeMarkdown(d.summary),
    '',
    ...(d.alternates?.length ? [`- Also known as: ${d.alternates.map(escapeMarkdown).join('; ')}`] : []),
    ...(place ? [`- When: ${placementLabel(place)}`] : []),
    `- Positions: ${d.positions.length}`,
    '',
  ];
  if (d.commonGround.length) body.push('## What every position accepts', '', ...d.commonGround.map(evidence), '');
  body.push('## The positions', '', 'Each position is stated as its proponents would state it, with the evidence it relies on and the strongest objections it has to answer.', '');
  for (const p of d.positions) {
    body.push(
      `### ${escapeMarkdown(p.label)}`,
      '',
      `${p.lens === 'tradition' ? 'Tradition' : 'Scholarship'} lens, ${gradeText(p.grade)}${p.range ? `, proposes ${formatRange(p.range)}` : ''}.`,
      '',
      escapeMarkdown(p.statement),
      '',
      'Named proponents:',
      '',
      ...p.proponents.map((pr) => `- ${escapeMarkdown(pr.name)}${pr.role ? `, ${escapeMarkdown(pr.role)}` : ''}${pr.work ? `. Statement: ${refs.marker([pr.work])}` : ''}`),
      '',
      'Evidence:',
      '',
      ...p.evidence.map(evidence),
      '',
      ...(p.objections.length ? ['Strongest objections:', '', ...p.objections.map((o) => `- ${escapeMarkdown(o)}`), ''] : []),
    );
  }
  body.push('## What would change this', '', ...d.whatWouldChangeThis.map((w) => `- ${escapeMarkdown(w)}`), '');
  const related = d.relatedEntities.map((id) => g.entities.get(id)!).filter(Boolean);
  body.push('## Related records', '', ...related.map((e) => `- ${link(ctx, e.names.en, entityHref(e.id))}, ${summarizeDatings(e.datings)}`), '');
  const articles = d.relatedArticles.map((ref) => g.articles.find((a) => `${a.category}/${a.slug}` === ref)).filter((a) => a !== undefined);
  if (articles.length) body.push('## Related articles', '', ...articles.map((a) => `- ${link(ctx, a.title, articleHref(a))}`), '');
  body.push(...refs.section());
  return [
    ...frontmatter({ title: d.title, url: `${ctx.site ?? SITE_URL}${path}`, question: d.question, id: d.id, license: DATA_LICENSE }),
    ...body,
    ...footer(ctx, path, d.title, d.review),
  ].join('\n');
}

/* ---------- All pages ---------- */

/**
 * Every Markdown rendition, keyed by its URL path (page path plus ".md"). Unpublished debates are never rendered,
 * whatever the build. `citedBy` must come from the same graph.
 */
export function renderMarkdownPages(ctx: Omit<MarkdownContext, 'markdownPaths'> & { markdownPaths?: ReadonlySet<string> }): Map<string, string> {
  const g = ctx.graph;
  const pages: [string, (c: MarkdownContext) => string][] = [
    ...[...g.entities.values()].map((e) => [entityHref(e.id), (c: MarkdownContext) => entityMarkdown(c, e)] as [string, (c: MarkdownContext) => string]),
    ...g.articles.map((a) => [articleHref(a), (c: MarkdownContext) => articleMarkdown(c, a)] as [string, (c: MarkdownContext) => string]),
    ...[...g.sources.values()].map((s) => [sourceHref(s.id), (c: MarkdownContext) => sourceMarkdown(c, s)] as [string, (c: MarkdownContext) => string]),
    ...g.learningPaths.map((p) => [learnHref(p), (c: MarkdownContext) => learningMarkdown(c, p)] as [string, (c: MarkdownContext) => string]),
    ...publishedDebates(g.debates).map((d) => [debateHref(d), (c: MarkdownContext) => debateMarkdown(c, d)] as [string, (c: MarkdownContext) => string]),
  ];
  const full: MarkdownContext = { ...ctx, markdownPaths: ctx.markdownPaths ?? new Set(pages.map(([p]) => p)) };
  return new Map(pages.map(([path, render]) => [markdownPath(path), render(full)]));
}
