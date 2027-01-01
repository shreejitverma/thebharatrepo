import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { assertPreviewNotDeployed } from "./src/lib/content/debates";
import { assertFixturesNotDeployed, contentRoots, loadContentUncached } from "./src/lib/content/load";
import { aliasRedirects, sourceAliasRedirects } from "./src/lib/content/redirects";
import { discoveryHeaders, homeMarkdownRewrite, markdownHeaders, markdownRewrites } from "./src/lib/agents/negotiation";
import { DEFAULT_LOCALE, LOCALE_CODES, localePath } from "./src/i18n/locales";
import { BUILD_ID_PLACEHOLDER } from "./src/lib/hosting/build-id";
import { IMMUTABLE, IMMUTABLE_DIRECTORIES } from "./src/lib/hosting/cloudflare";
import { cloudflareBuild } from "./src/lib/hosting/target";

/**
 * Unpublished debate drafts (owner rule, see src/lib/content/debates.ts). Every page is prerendered, but the
 * content loader's file reads make the tracer copy the whole content tree into each server bundle, so drafts
 * are excluded from the traced files and never ship in a production deployment, even as unserved files.
 * Every content root is covered (CONTENT_ROOTS, for example the e2e fixture draft in a `build:e2e` build).
 * The schema check stays in content:validate; this only reads the `published` flag.
 */
function unpublishedDebateFiles(): string[] {
  if (process.env.DEBATES_PREVIEW === "1") return [];
  return contentRoots().flatMap((root) => {
    const dir = path.join(root, "debates");
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".yaml") && !/^published:\s*true\s*(#.*)?$/m.test(fs.readFileSync(path.join(dir, f), "utf8")))
      .map((f) => path.relative(process.cwd(), path.join(dir, f)).split(path.sep).join("/"));
  });
}

assertPreviewNotDeployed();
assertFixturesNotDeployed();

/** Shared by both hosts. */
/** Whether a rewrite or header rule matches on the Accept header (in `has` or `missing`). */
function dependsOnAccept(rule: { has?: { type: string; key?: string }[]; missing?: { type: string; key?: string }[] }): boolean {
  return [...(rule.has ?? []), ...(rule.missing ?? [])].some((c) => c.type === "header" && c.key?.toLowerCase() === "accept");
}

const base: NextConfig = {
  reactCompiler: true,
  // The root layout is under app/[lang], so no layout sits above an unmatched address: src/app/global-not-found.tsx
  // is the site's 404 page, served as one static document.
  experimental: { globalNotFound: true },
};

/**
 * Cloudflare Workers static assets (docs/deploy/cloudflare.md): a static export in out/, which
 * scripts/build-cloudflare.ts then lays out for Cloudflare. An export has no server, so the redirects, rewrites and
 * headers below do not exist in it; that script and the Worker (src/lib/hosting/) replace each one from the same sources.
 * The build id is a placeholder that the script replaces with a hash of the client code, so that a page whose content did
 * not change is the same file in the next deploy (src/lib/hosting/build-id.ts).
 */
const cloudflareConfig: NextConfig = { ...base, output: "export", generateBuildId: () => BUILD_ID_PLACEHOLDER };

/** Vercel, and `next start` locally: every page prerendered, routed by the rules below. */
const serverConfig: NextConfig = {
  ...base,
  async redirects() {
    const g = loadContentUncached();
    // Old URLs of merged entities and renamed sources, generated from each surviving record's `aliases`, in every language.
    const aliases = [...aliasRedirects(g.aliases), ...sourceAliasRedirects(g.sourceAliases)];
    return [
      ...LOCALE_CODES.flatMap((locale) => aliases.map((r) => ({ ...r, source: localePath(locale, r.source), destination: localePath(locale, r.destination) }))),
      // The default language has one public URL per page, the unprefixed one; its internal /en form redirects there.
      { source: `/${DEFAULT_LOCALE}`, destination: "/", permanent: true },
      { source: `/${DEFAULT_LOCALE}/:path*`, destination: "/:path*", permanent: true },
    ];
  },
  /**
   * Two kinds of rewrite, in this order:
   *
   * 1. beforeFiles: an English content page requested with `Accept: text/markdown` is served its Markdown rendition
   *    (src/lib/agents/negotiation.ts), a static file in public/. Left out on Vercel (see below). These run
   *    before the filesystem and before the language rewrites, and only match unprefixed English paths, so a
   *    /hi/... page is never rewritten to Markdown (English is the only language with renditions).
   * 2. afterFiles: every route lives under app/[lang] (src/i18n/locales.ts). The default language keeps its
   *    unprefixed public URLs: a path that does not start with a language code is served from /en/<path>, so no
   *    existing URL changed when other languages were added, and no request is redirected. These run after public
   *    files and before the dynamic [lang] route, so /fonts, /pagefind, /data and the .md files are still served
   *    as files.
   */
  async rewrites() {
    const codes = LOCALE_CODES.join("|");
    return {
      // Not on Vercel: its edge cache does not vary on Accept, so a Markdown response cached for one agent was served
      // to every browser as plain text (6 Dec 2026). The Cloudflare Worker negotiates instead, sending Vary: Accept
      // with no HTML caching; on Vercel the renditions stay reachable at <page>.md and through rel="alternate" links.
      beforeFiles: process.env.VERCEL ? [] : [...markdownRewrites(), homeMarkdownRewrite()],
      afterFiles: [
        { source: "/", destination: `/${DEFAULT_LOCALE}` },
        // The first segment is anything but a language code ("hi" alone or followed by "/"; "history" is not one).
        { source: `/:first((?!(?:${codes})(?:[/]|$))[^/]+)/:rest*`, destination: `/${DEFAULT_LOCALE}/:first/:rest*` },
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      ...IMMUTABLE_DIRECTORIES.map((dir) => ({ source: `${dir}/:file*`, headers: [{ key: "Cache-Control", value: IMMUTABLE }] })),
      // On Vercel, drop every rule that depends on the Accept header: its edge cache keys neither rewrites nor
      // headers on Accept, so a Content-Type: text/markdown set for one agent was cached with the HTML page and sent
      // to browsers, which then showed the home page as plain text (6 Dec 2026).
      ...[...markdownHeaders(), ...discoveryHeaders()].flatMap((rule) =>
        !process.env.VERCEL || !dependsOnAccept(rule)
          ? [rule]
          : // The home page's discovery Link header only excludes Markdown requests; with no negotiation on Vercel it
            // can apply to every request.
            rule.source === "/" && rule.missing && !rule.has
            ? [{ source: rule.source, headers: rule.headers }]
            : [],
      ),
    ];
  },
  // out/ and build/ are the Cloudflare export of an earlier build in the same checkout (never present on Vercel).
  outputFileTracingExcludes: { "*": [...unpublishedDebateFiles(), "src/lib/content/__fixtures__/**", "e2e/**", "out/**", "build/**"] },
};

export default cloudflareBuild() ? cloudflareConfig : serverConfig;
