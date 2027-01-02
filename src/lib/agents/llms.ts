/**
 * llms.txt (https://llmstxt.org): a reading guide to the site for AI agents, written as a static file by
 * scripts/build-agent-files.ts. An H1, a blockquote summary, a few paragraphs of context, then H2 sections of links;
 * the "Optional" section holds links an agent may skip when its context is short.
 *
 * Every content page has a Markdown rendition (page URL plus ".md"), so the links below point at those. There is no
 * llms-full.txt: the Markdown of the whole archive runs to many megabytes (llms.txt states the measured size), far past
 * what an agent can take in one read, and the open data export holds the same records in a form made for bulk use.
 */

import type { ContentGraph } from '../content/load';
import { kindListingHref, typeListingHref } from '../content/listing';
import { CATEGORIES, CATEGORY_LABELS, GRADES, GRADE_LABELS, KINDS, KIND_LABELS, READING_LEVEL_LABELS } from '../content/labels';
import { debateHref, publishedDebates } from '../content/debates';
import { learnHref } from '../content/learning';
import { DATA_FILES, DATA_LICENSE, DATA_LICENSE_URL, fileDescription, translationFilesDescription, entityFilesOf, translationFilesByLanguage, type DataFile, type Manifest } from '../content/open-data';
import { ENTITY_FILES_DESCRIPTION, parseEntityFileName } from '../content/entity-files';
import { REPO_URL, SITE_NAME, SITE_URL } from '../content/site-url';
import { entityHref } from '../content/hrefs';
import { DEFAULT_LOCALE, LOCALES, LOCALE_CODES, localePath, type Locale } from '../../i18n/locales';
import { getMessages } from '../../i18n/messages';
import type { Messages } from '../../i18n/messages';
import { hubData } from '../epics/hub-data';
import { lineageHref, treeHref, warHref } from '../epics/hubs';
import { linkedHubs } from '../epics/summary';
import { warDayCount, warHasContent } from '../epics/war';
import { articleHref, markdownPath } from './pages';
import { escapeMarkdown } from './markdown';
import { FEED_LIMIT, feedPath, feeds } from './feed';
import { A2A_PATH, AGENT_CARD_PATH, AGENT_SKILLS_INDEX_PATH, AI_CATALOG_PATH, MCP_PATH, RESEARCH_SKILL, SEARCH_PATH, SERVER_CARD_PATH, agentSkillPath } from './endpoints';
import { MCP_TOOL_NAMES } from './mcp-constants';

export interface LlmsInput {
  graph: Pick<ContentGraph, 'entities' | 'sources' | 'articles' | 'debates' | 'learningPaths' | 'translations' | 'tellings' | 'lineages' | 'houses' | 'ordersOfBattle'>;
  manifest: Manifest;
  /** Size in bytes of each open data file. */
  dataSizes: Record<DataFile | 'manifest.json', number>;
  /** Total size in bytes of every Markdown rendition, to say why there is no llms-full.txt. */
  markdownBytes: number;
  site?: string;
}

function mb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : mb(bytes);
}

const count = (n: number) => n.toLocaleString('en-US');

/**
 * One line per language other than English: where its pages are and how much content is translated into it. The
 * interface of every page is translated; content without a translation is shown in English, marked, and is
 * canonical to the English page.
 */
function languageLines(g: LlmsInput['graph'], site: string, example: string): string[] {
  const english = new Intl.DisplayNames(['en'], { type: 'language' });
  return LOCALE_CODES.filter((l): l is Locale => l !== DEFAULT_LOCALE).map((locale) => {
    const set = g.translations.get(locale);
    const n = (map: ReadonlyMap<string, unknown> | undefined, one: string, many: string) => `${count(map?.size ?? 0)} ${map?.size === 1 ? one : many}`;
    const translated = set?.entities.has(example) ? example : set ? [...set.entities.keys()][0] : undefined;
    return (
      `- ${english.of(LOCALES[locale].htmlLang)} (${LOCALES[locale].name}) at ${site}${localePath(locale, '/')}: every page's interface, and ${n(set?.entities, 'record', 'records')}, ` +
      `${n(set?.articles, 'article', 'articles')}, ${n(set?.learningPaths, 'learning path', 'learning paths')} and ${n(set?.sources, 'source note', 'source notes')} translated so far` +
      `${translated ? `, for example ${site}${localePath(locale, entityHref(translated))}` : ''}. Search in it at ${site}${localePath(locale, '/search')}?q=.`
    );
  });
}

/**
 * The epic hubs the site links (linkedHubs), each with the pages under it that have something to show: the same rule
 * as the sitemap, so no line leads to a noindex page. These pages are HTML only.
 */
function epicLines(g: LlmsInput['graph'], site: string): string[] {
  const t = getMessages(DEFAULT_LOCALE).epic;
  const n = (k: number, one: string, many: string) => `${count(k)} ${k === 1 ? one : many}`;
  return linkedHubs(g).flatMap(({ hub, characters, episodes }) => {
    const d = hubData(g, hub);
    const s = t.hubs[hub.id as keyof Messages['epic']['hubs']];
    const days = warDayCount(d.wars);
    return [
      `- [${s.title}](${site}${hub.path}): ${s.metaDescription} ${n(characters, 'character', 'characters')} and ${n(episodes, 'episode', 'episodes')}.`,
      ...(d.combined.nodes.length ? [`- [${s.name}: family trees](${site}${treeHref(hub)}): every house in one tree, and a tree of each of ${n(d.named.length, 'house', 'houses')}, with the telling and place of every tie`] : []),
      ...(d.lineages.length ? [`- [${s.name}: lineages](${site}${lineageHref(hub)}): ${n(d.lineages.length, 'recited lineage or catalogue', 'recited lineages and catalogues')}, each as its passage gives it, and the recitations of one house side by side`] : []),
      ...(hub.war && warHasContent(d.wars)
        ? [`- [${s.name}: the war](${site}${warHref(hub)}): ${[...(d.wars.some((w) => w.order) ? ['the order of battle'] : []), ...(days ? [`${n(days, 'day', 'days')} with commanders, formations and the fallen`] : [])].join(', then ')}`]
        : []),
    ];
  });
}

export function llmsTxt({ graph: g, manifest, dataSizes, markdownBytes, site = SITE_URL }: LlmsInput): string {
  const split = entityFilesOf(manifest).length > 0;
  const md = (path: string) => `${site}${markdownPath(path)}`;
  const debates = publishedDebates(g.debates);
  const kinds = KINDS.map((k) => [k, [...g.entities.values()].filter((e) => e.kind === k).length] as const).filter(([, n]) => n > 0);
  const exampleEntity = g.entities.get('person.ashoka') ?? [...g.entities.values()][0];
  const example = entityHref(exampleEntity.id);
  const grades = getMessages(DEFAULT_LOCALE).pages.methodology.grades.text;
  const epics = epicLines(g, site);
  const languages = languageLines(g, site, exampleEntity.id);

  const lines: string[] = [
    `# ${SITE_NAME}`,
    '',
    `> The evidence-based archive of the history, knowledge and living traditions of Bharat (India) and Sanatana Dharma. Every entry is placed in time on the Kaalchakra, a wheel of time; every dating and claim cites its sources and carries an evidence grade from A (directly attested) to E (speculative); and every source identifier (DOI, ISBN, OCLC, Wikidata, Wikimedia Commons) is machine-verified before it is published. Content and data are ${DATA_LICENSE}; code is MIT.`,
    '',
    `The archive holds ${count(manifest.counts.entities)} records (people, events, texts, sites, polities, artifacts, traditions, concepts and cosmology), ${count(manifest.counts.datings)} datings, ${count(manifest.counts.sources)} sources, ${count(manifest.counts.articles)} articles, ${count(manifest.counts.learningPaths)} learning paths and ${count(debates.length)} debates.`,
    'Entries and articles are drafted with AI models and marked draft until a subject editor reviews them; every page states its review status.',
    '',
    '### Evidence grades',
    '',
    ...GRADES.map((grade) => `- ${grade}, ${GRADE_LABELS[grade].toLowerCase()}: ${grades[grade]}`),
    '',
    'Datings are plural. The Scholarship lens holds datings from archaeology, inscriptions, coins, texts, linguistics, genetics and documents; the Tradition lens holds Puranic, Siddhantic and sampradaya chronology, always grade D, shown faithfully and never as dated history. Where they disagree both are shown. The first dating of a record (scholarship first, then the best grade) stands for it.',
    'Pages write years as CE and BCE; the open data uses astronomical year numbers (1 BCE is year 0, 2 BCE is year -1).',
    '',
    '### Markdown for agents',
    '',
    `- Every archive record, article, source, learning path and debate has a Markdown version at its page URL plus \`.md\`, for example ${site}${example}.md.`,
    '- Requesting a page URL with an `Accept: text/markdown` header returns the same Markdown.',
    '- Each page names its Markdown version in `<link rel="alternate" type="text/markdown">` and in a `Link` response header.',
    `- A Markdown page lists its datings and claims with grades, numbered citations, relations as links, and the cited works with their verified identifiers, then the review status, licence and how to cite. A person with recorded kinship has a Family section: parents, spouses, siblings and children, each tie with the telling that states it and its locator.`,
    `- Kinship is told per telling: a tie reads "as told in <telling> <locator>", and tellings that disagree are all listed. The MCP tools get_family and get_lineage give a family and a recited lineage as data; ${split ? 'entity files carry the bonds on each entity and archive.json carries' : 'archive.json carries the bonds on each entity and'} the lists tellings, lineages, clusters and ordersOfBattle. Other site pages are HTML; ${site}/sitemap.xml lists them all.`,
    `- There is no llms-full.txt: the Markdown of every page together is ${mb(markdownBytes)}, too large to read in one request. For the whole archive use archive.json${split ? ' and every file listed under entityFiles' : ` (${size(dataSizes['archive.json'])})`} under Open data below; for one record, its Markdown page.`,
    '',
    '### Interfaces for agents',
    '',
    `- MCP server: ${site}${MCP_PATH} (Streamable HTTP, read-only tools: ${MCP_TOOL_NAMES.join(', ')}). Server Card: ${site}${SERVER_CARD_PATH}.`,
    `- A2A agent: ${site}${A2A_PATH}, described by ${site}${AGENT_CARD_PATH}; deterministic search, entries with citations, and citing.`,
    `- Search for Agents: ${site}${SEARCH_PATH}?q={query} returns Markdown results.`,
    `- Agent skill for researching and citing the archive: ${site}${agentSkillPath(RESEARCH_SKILL)} (index: ${site}${AGENT_SKILLS_INDEX_PATH}).`,
    `- Catalogs of every interface: ${site}${AI_CATALOG_PATH} (AI Catalog) and ${site}/.well-known/api-catalog (RFC 9727).`,
    `- No authentication is needed anywhere; registering is optional and only raises rate limits: ${site}/auth.md.`,
    '- The MCP server, the A2A agent and the search endpoint are answered by the Cloudflare Worker; where they answer 404, use the Markdown pages and the open data.',
    '',
    ...(languages.length
      ? [
          '### Languages',
          '',
          `English, at the unprefixed URLs, is the source of every record. The site is also published in ${languages.length === 1 ? 'one other language' : `${languages.length} other languages`}, each under its language code:`,
          '',
          ...languages,
          '- A page whose content is not translated yet shows the English text, marked as English, and names the English page as its canonical URL. Each page lists its versions in `<link rel="alternate" hreflang>`, and the sitemaps indexed by sitemap.xml list every indexable language version with its alternates.',
          '- The Markdown versions, this file and archive.json are English; the open data has every translation too, in the files archive.json lists under `translationFiles`.',
          '',
        ]
      : []),
    '## Start here',
    '',
    `- [Methodology](${site}/methodology): how evidence is graded, the two lenses, dating methods, calendars and source verification`,
    `- [Archive](${site}/archive): a few records of each kind and links to the full lists, which are plain HTML: every record of a kind in time order (${kinds.map(([k, n]) => `[${KIND_LABELS[k]} ${count(n)}](${site}${kindListingHref(k)})`).join(', ')}), and every record of a type A to Z (such as [people](${site}${typeListingHref('person')}))`,
    `- [Kaalchakra](${site}/kaalchakra): the interactive wheel, river, map and list of the archive in time; for text, use the archive and the Markdown records`,
    `- [Search](${site}/search?q=ashoka): full-text search; replace the q parameter`,
    `- [Bibliography](${site}/sources): the most cited works of each type and links to every source, by letter and by type; each source's page lists the records that cite it`,
    `- [Corrections](${site}/corrections): the public log of substantive changes, by day`,
    '',
    ...(epics.length
      ? [
          '## The epics',
          '',
          `The figures and episodes of each epic, as its named tellings give them and never as dated history. These pages are HTML; each figure and episode has a Markdown record, and ${split ? 'the bonds are in the entity files and the lineages are in archive.json' : 'the bonds and lineages are in archive.json'}.`,
          '',
          ...epics,
          '',
        ]
      : []),
    '## Open data',
    '',
    `Regenerated from the validated content on every build and checked by re-importing it through the same validators. Schema version ${manifest.schemaVersion}${manifest.contentCommitDate ? `, content as of ${manifest.contentCommitDate.slice(0, 10)}` : ''}.`,
    '',
    ...(Object.keys(DATA_FILES) as DataFile[]).map((name) => `- [${name}](${site}/data/${name}): ${fileDescription(name, manifest)} ${DATA_FILES[name].format}, ${size(dataSizes[name])}`),
    ...(entityFilesOf(manifest).length ? [`- Entities by type: ${entityFilesOf(manifest).map((file) => `[${parseEntityFileName(file)}](${site}/data/${file})`).join(', ')}. ${ENTITY_FILES_DESCRIPTION} JSON, ${size(entityFilesOf(manifest).reduce((sum, file) => sum + manifest.bytes[file], 0))} together`] : []),
    ...[...translationFilesByLanguage(manifest)].map(
      ([language, files]) =>
        `- Translations into ${new Intl.DisplayNames(['en'], { type: 'language' }).of(LOCALES[language as Locale].htmlLang)}: ${files.map(({ file, records }) => `[${records}](${site}/data/${file})`).join(', ')}. ${translationFilesDescription(manifest)} JSON, ${size(files.reduce((sum, { file }) => sum + manifest.bytes[file], 0))} together`,
    ),
    `- [manifest.json](${site}/data/manifest.json): schema version, licence, record counts, content date, and the size and SHA-256 checksum of every other file`,
    `- [Open data page](${site}/data): how to read the files`,
    '',
    '## Articles',
    '',
    ...CATEGORIES.flatMap((c) =>
      g.articles
        .filter((a) => a.category === c)
        .sort((a, b) => a.title.localeCompare(b.title))
        .map((a) => `- [${escapeMarkdown(a.title)}](${md(articleHref(a))}): ${CATEGORY_LABELS[c]}. ${escapeMarkdown(a.summary)}`),
    ),
    '',
    '## Learning paths',
    '',
    ...[...g.learningPaths]
      .sort((a, b) => a.title.localeCompare(b.title))
      .map((p) => `- [${escapeMarkdown(p.title)}](${md(learnHref(p))}): ${READING_LEVEL_LABELS[p.level]} level, ${escapeMarkdown(p.audience)}. ${escapeMarkdown(p.summary)}`),
    '',
    ...(debates.length
      ? ['## Debates', '', 'Where credible positions disagree: each position at its strongest, with named proponents, graded evidence and what would change the picture.', '', ...debates.map((d) => `- [${escapeMarkdown(d.title)}](${md(debateHref(d))}): ${escapeMarkdown(d.question)}`), '']
      : []),
    '## Licence and citation',
    '',
    `- Content and open data: [${DATA_LICENSE}](${DATA_LICENSE_URL}). Attribute ${SITE_NAME} with a link to the page or dataset, indicate changes, and share adaptations under the same licence. Wikimedia images keep their own licences.`,
    `- Code: MIT, at ${REPO_URL}.`,
    `- Cite a page by its title and URL, for example: ${SITE_NAME}, "${exampleEntity.names.en}", ${site}${example}. For a claim, also cite the works the page lists as its sources, and give the evidence grade.`,
    `- Report an error: ${REPO_URL}/issues`,
    '',
    '## Optional',
    '',
    `- [Sitemap](${site}/sitemap.xml): an index of sitemaps listing every indexable page, with its last change`,
    ...feeds(g)
      .filter((f) => !f.category)
      .map((f) => `- [${f.locale === DEFAULT_LOCALE ? 'Atom feed' : `Atom feed in ${new Intl.DisplayNames(['en'], { type: 'language' }).of(LOCALES[f.locale].htmlLang)}`}](${site}${feedPath(f.locale)}): the ${FEED_LIMIT} newest added or changed records and articles${f.locale === DEFAULT_LOCALE ? `; each article category has its own, such as ${site}${feedPath(f.locale, 'history')}` : ''}`),
    `- [Learning paths index](${site}/learn)`,
    ...(debates.length ? [`- [Debates index](${site}/debates)`] : []),
    `- [Source repository](${REPO_URL}): the content as YAML and Markdown, with its full history`,
    '',
  ];
  return lines.join('\n');
}
