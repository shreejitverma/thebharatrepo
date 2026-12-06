/**
 * robots.txt, written as a static file by scripts/build-agent-files.ts.
 *
 * Owner policy: search engines and AI assistants fetching a page for a person may read the whole site. AI training is
 * not granted here (ai-train=no): training crawlers are blocked by Cloudflare until its Pay per crawl admits the site,
 * and are then charged through it, all enforced at Cloudflare's edge, not in this file. Cloudflare's Bot Preference
 * Sync prepends its managed bot rules above this file's content, so the served robots.txt starts with them.
 *
 * Content Signals (https://contentsignals.org, Cloudflare's Content Signals Policy) state the permitted uses: the
 * comment block is the policy's standard text, and the Content-Signal line sits in the group it applies to.
 *
 * Nothing is disallowed: /_next/ holds the scripts and styles a crawler needs to render pages, and the site has no
 * private or API routes.
 */

import { SITE_URL } from '../content/site-url';

/** The permitted uses, in the order Cloudflare writes them. */
export const CONTENT_SIGNALS = { search: 'yes', 'ai-input': 'yes', 'ai-train': 'no' } as const;

export function contentSignalValue(): string {
  return Object.entries(CONTENT_SIGNALS)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
}

/** The Content Signals Policy text, verbatim as Cloudflare publishes it in robots.txt. */
const CONTENT_SIGNALS_POLICY = `# As a condition of accessing this website, you agree to
# abide by the following content signals:

# (a)  If a content-signal = yes, you may collect content
# for the corresponding use.
# (b)  If a content-signal = no, you may not collect content
# for the corresponding use.
# (c)  If the website operator does not include a content
# signal for a corresponding use, the website operator
# neither grants nor restricts permission via content signal
# with respect to the corresponding use.

# The content signals and their meanings are:

# search: building a search index and providing search
# results (e.g., returning hyperlinks and short excerpts
# from your website's contents).  Search does not include
# providing AI-generated search summaries.
# ai-input: inputting content into one or more AI models
# (e.g., retrieval augmented generation, grounding, or other
# real-time taking of content for generative AI search
# answers).
# ai-train: training or fine-tuning AI models.

# ANY RESTRICTIONS EXPRESSED VIA CONTENT-SIGNALS ARE EXPRESS
# RESERVATIONS OF RIGHTS UNDER ARTICLE 4 OF THE EUROPEAN
# UNION DIRECTIVE 2019/790 ON COPYRIGHT AND RELATED RIGHTS
# IN THE DIGITAL SINGLE MARKET.`;

export function robotsTxt(site = SITE_URL): string {
  return `${CONTENT_SIGNALS_POLICY}

# Search engines and AI agents acting for a person may read every page, including its Markdown
# version at the page URL plus .md, and the open data in /data/. A guide for AI agents: ${site}/llms.txt
#
# AI training access is governed by Cloudflare, not by this file: training crawlers are blocked
# until Cloudflare's pay per crawl admits this site, and are then charged through it. Cloudflare
# prepends its managed bot rules above this file.

User-agent: *
Content-Signal: ${contentSignalValue()}
Allow: /

Sitemap: ${site}/sitemap.xml
`;
}
