/**
 * Links from before the bibliography and the corrections log had pages. Each was one page with a fragment per item:
 *
 *   /sources#src.<slug>               now the source's own page, /sources/<slug>
 *   /corrections#correction-<date>-…  now the page of that day that holds the correction, same fragment
 *
 * A server never sees a fragment, so no redirect rule can do this: an inline script at the top of the page does, before
 * anything is painted. Without JavaScript the reader stays at the top of the index, with its search box and its lists.
 * (/archive#<kind> needs no script: /archive still has a section per kind with that id.)
 *
 * The scripts run as they are written here, in the browser: no imports, no build step, and no syntax newer than the
 * site's other inline scripts. src/lib/content/fragment-links.test.ts runs them.
 */

/**
 * Asks `target` for the path of the page that holds the fragment, now and whenever the fragment changes here, and goes
 * there when it is another page. `target` takes the fragment and this page's path; `keep` carries the fragment over.
 */
function script(target: string, keep: boolean): string {
  return `(function(){var p=location.pathname;function go(){if(location.pathname!==p)return;var t=(${target})(location.hash.slice(1),p.replace(/\\/$/,''));if(t&&t!==p)location.replace(t+location.search${keep ? '+location.hash' : ''})}go();addEventListener('hashchange',go)})()`;
}

/** For /sources: the fragment of a source goes to the source's page. A renamed source's old slug is redirected there. */
export const SOURCE_FRAGMENT_SCRIPT = script(`function(h,p){var m=/^src\\.([a-z0-9-]+)$/.exec(h);return m&&p+'/'+m[1]}`, false);

/**
 * For /corrections and for each page of a day: the fragment of a correction goes to the page that holds it.
 * `starts` is correctionStarts of the days it may be on, `base` the log's own address in the page's language.
 */
export function correctionFragmentScript(base: string, starts: Record<string, string[]>): string {
  const [log, pages] = [base, starts].map((v) => JSON.stringify(v).replace(/</g, '\\u003c'));
  return script(
    `function(h){var d=${pages},m=/^correction-(\\d{4}-\\d\\d-\\d\\d)-/.exec(h),s=m&&d.hasOwnProperty(m[1])&&d[m[1]],n=1;if(!s)return;while(n<=s.length&&s[n-1]<=h)n++;return ${log}+'/'+m[1]+(n>1?'/page/'+n:'')}`,
    true,
  );
}
