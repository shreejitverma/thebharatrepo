import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { assertPreviewNotDeployed } from "./src/lib/content/debates";
import { contentRoots, loadContentUncached } from "./src/lib/content/load";
import { aliasRedirects, sourceAliasRedirects } from "./src/lib/content/redirects";
import { markdownHeaders, markdownRewrites } from "./src/lib/agents/negotiation";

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

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Old URLs of merged entities and renamed sources, generated from each surviving record's `aliases`.
  async redirects() {
    const g = loadContentUncached();
    return [...aliasRedirects(g.aliases), ...sourceAliasRedirects(g.sourceAliases)];
  },
  async headers() {
    // Font files live in a versioned directory (public/fonts/v1) and are never edited in place.
    return [
      ...["/pagefind/fragment/:file*", "/pagefind/index/:file*", "/pagefind/filter/:file*", "/fonts/:version/:file*"].map((source) => ({ source, headers: immutable })),
      ...markdownHeaders(),
    ];
  },
  // A content page requested with `Accept: text/markdown` gets its Markdown rendition (src/lib/agents/negotiation.ts):
  // routing only, so Vercel serves it as a static file with no function.
  async rewrites() {
    return { beforeFiles: markdownRewrites(), afterFiles: [], fallback: [] };
  },
  outputFileTracingExcludes: { "*": [...unpublishedDebateFiles(), "src/lib/content/__fixtures__/**", "e2e/**"] },
};

export default nextConfig;
