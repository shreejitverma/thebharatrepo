import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { assertPreviewNotDeployed } from "./src/lib/content/debates";
import { assertFixturesNotDeployed, contentRoots, loadContentUncached } from "./src/lib/content/load";
import { aliasRedirects, sourceAliasRedirects } from "./src/lib/content/redirects";
import { discoveryHeaders, homeMarkdownRewrite, markdownHeaders, markdownRewrites } from "./src/lib/agents/negotiation";
import { DEFAULT_LOCALE, LOCALE_CODES, localePath } from "./src/i18n/locales";

/** Pagefind names its index, filter and fragment chunks by content hash, and fonts sit in versioned directories, so a URL never changes meaning. */
const immutable = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];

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

const nextConfig: NextConfig = {
  reactCompiler: true,
  // The root layout is under app/[lang], so no layout sits above an unmatched address: src/app/global-not-found.tsx
  // is the site's 404 page, served as one static document.
  experimental: { globalNotFound: true },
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
   *    (src/lib/agents/negotiation.ts), a static file in public/, so Vercel serves it with no function. These run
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
      beforeFiles: [...markdownRewrites(), homeMarkdownRewrite()],
      afterFiles: [
        { source: "/", destination: `/${DEFAULT_LOCALE}` },
        // The first segment is anything but a language code ("hi" alone or followed by "/"; "history" is not one).
        { source: `/:first((?!(?:${codes})(?:[/]|$))[^/]+)/:rest*`, destination: `/${DEFAULT_LOCALE}/:first/:rest*` },
      ],
      fallback: [],
    };
  },
  async headers() {
    // Font files live in a versioned directory (public/fonts/v1) and are never edited in place.
    return [
      ...["/pagefind/fragment/:file*", "/pagefind/index/:file*", "/pagefind/filter/:file*", "/fonts/:version/:file*"].map((source) => ({ source, headers: immutable })),
      ...markdownHeaders(),
      ...discoveryHeaders(),
    ];
  },
  outputFileTracingExcludes: { "*": [...unpublishedDebateFiles(), "src/lib/content/__fixtures__/**", "e2e/**"] },
};

export default nextConfig;
