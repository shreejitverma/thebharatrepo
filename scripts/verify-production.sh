#!/usr/bin/env bash
# Checks a deployed site the way a browser and an AI agent use it, and exits non-zero on any failure.
#
#   bash scripts/verify-production.sh https://www.thebharatrepo.com            everything
#   bash scripts/verify-production.sh https://www.thebharatrepo.com hi         what one Worker serves: site, agents or a
#                                                                              language (src/lib/hosting/deployments.ts)
#
# Run by CI after every production deploy (a failure rolls the Worker back) and on a schedule by
# .github/workflows/production-monitor.yml. Guards against the 6 Dec 2026 outage: a cache that ignored Accept served
# the Markdown renditions to browsers, so every page showed as plain text. The Markdown probes therefore run first,
# and every page must then still come back to a browser as a styled HTML document.
set -u
BASE="${1:?usage: verify-production.sh <base-url> [site|agents|hi]}"
PART="${2:-all}"
case "$PART" in all | site | agents | hi) ;; *) echo "unknown part $PART: site, agents, hi, or none for everything" >&2; exit 2 ;; esac
part() { [ "$PART" = all ] || [ "$PART" = "$1" ]; }
BROWSER='text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

# --retry-max-time: curl obeys Retry-After, and the OAuth 503 (no signing key) sends 3600 seconds. Without the cap the
# check waited for hours, so a deploy would be cancelled before its rollback.
get() { curl -s --retry 2 --retry-delay 3 --retry-max-time 30 --max-time 30 "${@:2}" "$BASE$1"; }
bad() { echo "FAIL $*"; fail=1; }

# A page for a browser: 200, text/html, a full document with a stylesheet.
html() {
  local headers code ct css start
  headers="$(get "$1" -H "Accept: $BROWSER" -D - -o "$TMP/page" -w '\n%{http_code}')"
  code="$(printf '%s' "$headers" | tail -n 1)"
  ct="$(printf '%s' "$headers" | grep -i '^content-type:' | head -n 1 | tr -d '\r')"
  css="$(grep -c 'rel="stylesheet"' "$TMP/page")"
  start="$(head -c 15 "$TMP/page")"
  if [ "$code" = 200 ] && printf '%s' "$ct" | grep -qi 'text/html' && [ "$css" -ge 1 ] && [ "$start" = '<!DOCTYPE html>' ]; then
    echo "ok   $1"
  else
    bad "$1 (browser) status=$code [$ct] stylesheets=$css starts=[$start]"
  fi
}

# An address with no page: the 404 page, with status 404, as a document.
missing() {
  local code
  code="$(get "$1" -H "Accept: $BROWSER" -o "$TMP/page" -w '%{http_code}')"
  if [ "$code" = 404 ] && grep -q 'rel="stylesheet"' "$TMP/page"; then echo "ok   $1 (404)"; else bad "$1 status=$code, expected the 404 page"; fi
}

# A file: 200 and, when given, a media type.
file() {
  local out code ct
  out="$(get "$1" -o /dev/null -w '%{http_code} %{content_type}')"
  code="${out%% *}"
  ct="${out#* }"
  if [ "$code" = 200 ] && { [ -z "${2:-}" ] || printf '%s' "$ct" | grep -qi "$2"; }; then
    echo "ok   $1"
  else
    bad "$1 status=$code [$ct] expected ${2:-200}"
  fi
}

# A page asked for as Markdown (content negotiation): text/markdown with Vary: Accept.
markdown() {
  local headers
  headers="$(get "$1" -H 'Accept: text/markdown' -D - -o /dev/null)"
  if printf '%s' "$headers" | grep -qi '^content-type: text/markdown' && printf '%s' "$headers" | grep -qi '^vary:.*accept'; then
    echo "ok   $1 (markdown)"
  else
    bad "$1 (markdown) $(printf '%s' "$headers" | grep -iE '^(http|content-type|vary)' | tr -d '\r' | tr '\n' ' ')"
  fi
}

if part site || part hi; then
# Ask for Markdown first, twice, so that a cache keyed without Accept would hold the Markdown when the browser asks.
for p in / /hi /archive/person/ashoka /hi/archive/person/ashoka /history/maurya-empire /kaalchakra; do
  get "$p" -H 'Accept: text/markdown' -o /dev/null
  get "$p" -H 'Accept: text/markdown' -o /dev/null
done
fi

if part hi; then
for p in /hi '/hi?from=check' /hi/kaalchakra /hi/archive /hi/archive/person/ashoka /hi/history /hi/science/plastic-surgery /hi/search; do
  html "$p"
done
missing /hi/no-such-page
file /hi/pagefind/pagefind.js javascript
fi

if part site; then
for p in / /kaalchakra '/kaalchakra?view=map' /archive /archive/person/ashoka /archive/polity/maurya-empire /history \
  /history/maurya-empire /science /philosophy /literature /art-and-culture /music /language /search \
  '/search?q=ashoka' /sources /sources/thapar-2012-asoka-decline-mauryas /data /learn \
  /learn/how-we-date-ashoka /debates /debates/date-of-the-buddha /methodology /corrections; do
  html "$p"
done
missing /no-such-page

for p in / /archive/person/ashoka /history/maurya-empire; do markdown "$p"; done

file /data/manifest.json json
file /data/archive.json json
file /data/translations/hi/event.json json
file /data/kaalchakra.json json
for wheel in kaalchakra hi/kaalchakra-names hi/kaalchakra-search; do
  get "/data/$wheel.json" -f -o "$TMP/${wheel##*/}.json" || bad "$wheel unavailable"
done
node -e '
  const versions = process.argv.slice(1).map(file => require(file).version);
  if (!versions[0] || new Set(versions).size !== 1) process.exit(1);
' "$TMP"/kaalchakra*.json || bad "Kaalchakra core, names and filter versions must agree"
file /pagefind/pagefind.js javascript
file /robots.txt text/plain
file /sitemap.xml xml
file /sitemaps/archive-en.xml xml
file /sitemaps/archive-hi.xml xml
file /sitemaps/articles-en.xml xml
file /sitemaps/articles-hi.xml xml
file /sitemaps/sources-en.xml xml
file /llms.txt text
file /home.md text/markdown
file /archive/person/ashoka.md text/markdown
file /auth.md text/markdown
file /favicon.ico
file /.well-known/api-catalog application/linkset+json
file /.well-known/ai-catalog.json json
file /.well-known/mcp/server-card.json application/mcp-server-card+json
file /mcp/server-card application/mcp-server-card+json
file /.well-known/agent-skills/index.json json
file /.well-known/agent-card.json json
fi

if part agents; then
file /.well-known/oauth-authorization-server json
file /.well-known/oauth-protected-resource json
file /.well-known/jwks.json json
file '/.well-known/search?q=ashoka' text/markdown

# The MCP server answers a JSON-RPC initialize.
mcp="$(get /mcp -X POST -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"verify-production","version":"1"}}}')"
if printf '%s' "$mcp" | grep -q '"serverInfo"'; then echo "ok   /mcp initialize"; else bad "/mcp initialize: $(printf '%s' "$mcp" | head -c 200)"; fi
fi

if part site; then
# The home page advertises the discovery files.
link="$(get / -H "Accept: $BROWSER" -D - -o /dev/null | grep -i '^link:')"
for rel in 'rel="alternate"' 'rel="api-catalog"' 'rel="describedby"' 'rel="service-desc"'; do
  printf '%s' "$link" | grep -q "$rel" || bad "home Link header lacks $rel"
done

entities="$(get /data/manifest.json | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{try{console.log(JSON.parse(s).counts.entities)}catch{console.log(0)}})')"
echo "entities=$entities"
[ "${entities:-0}" -ge 2000 ] || bad "only ${entities:-0} entities in /data/manifest.json"
fi

if [ "$fail" = 0 ]; then echo "RESULT PASS"; else echo "RESULT FAIL"; fi
exit "$fail"
