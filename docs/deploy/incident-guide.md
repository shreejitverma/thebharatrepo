# When something is wrong with the live site

One page, to be read on a phone. The reasons behind it are in [`cloudflare.md`](cloudflare.md).

## First five minutes

1. Look at the site on a phone, off Wi-Fi: `/`, `/hi`, `/archive/person/ashoka`, `/search?q=ashoka`.
2. `bash scripts/verify-production.sh https://www.thebharatrepo.com`. The first `FAIL` line names the fault; add `site`, `agents` or `hi` to look at one Worker.
3. Was there a deploy in the last hour? `gh run list --branch main --workflow ci.yml -L 3`. **If so, roll back first and ask why after.**
4. Is it Cloudflare? <https://www.cloudflarestatus.com>.
5. Write down the time and what you saw, and keep adding to it.

## Roll back

```sh
npx wrangler rollback --name thebharatrepo          # the site
npx wrangler rollback --name thebharatrepo-hi       # the Hindi pages, once they are a Worker of their own
npx wrangler rollback --name thebharatrepo-agents   # MCP, A2A, search for agents, OAuth, likewise
```

Or in the dashboard: Workers & Pages, the Worker, Deployments, the version before, Rollback.
Each Worker holds everything it serves, so one can go back without the others.
Pictures have nothing to roll back: what is at a name never changes.

## By symptom

| What is seen | Likely | Do |
|---|---|---|
| Pages as plain text | One address with two bodies in a cache | Zone: no cache rule may cover HTML, Browser Cache TTL is "Respect Existing Headers", the two "Markdown for agents" rules rewrite the **path**. Purge everything. Look in a private window. |
| Error 1101 or 1102 on pages | The site's Worker | Roll back. With `staticPages` on, pages do not run it, and only unknown addresses can show this. |
| Error 1103 | A Workers spending limit | Manage Account, Billing, Spend Management: remove it. There should never be one while pages run the Worker. |
| Pages without styles, 404 on `/_next/static/...` | A page of one version and the files of another | Reload. If it lasts ten minutes, roll back the Worker deployed last. |
| Only `/hi` fails | The Hindi Worker, or one of its three routes | `npx tsx scripts/zone-rules.ts` lists the routes. Without them the site's Worker still passes `/hi` on. Roll back `thebharatrepo-hi`. |
| Only `/mcp`, `/a2a` or agent search fail | The agents' Worker | No reader is affected. 429 is the rate limit and passes. Otherwise roll back `thebharatrepo-agents`. |
| OAuth paths answer 503 | `OAUTH_SIGNING_KEY` is missing from `thebharatrepo` | [Secrets](cloudflare.md#secrets-and-owner-steps). |
| `thebharatrepo.com` without `www` fails | The redirect rule or its DNS record | Rules, Redirect Rules, "Apex to www (308)" on; the apex record proxied. |
| Pictures missing, text whole | The media host | Not urgent. R2, `thebharatrepo-media`, Settings, the custom domain. To go back to Wikimedia's files set `pictures: false` in `src/lib/hosting/switches.ts`. |
| Search finds nothing | A file of `/pagefind/` or `/hi/pagefind/` | Roll back. |
| Requests jump, page views do not | A crawler | Zone, Analytics, by source network. A WAF rule for that one only. Static pages cost nothing, so there is time. |
| A wrong statement on a page | Content | Correct the record, add a line to `content/corrections.yaml`, merge. |

## Never, in the middle of it

- a cache rule for HTML, or an answer that depends on a request header
- a spending limit on Workers
- deleting a picture from the bucket
- moving DNS or a route to Vercel before its project is unpaused and serving the current `main`

## Afterwards

What broke, when it began, who noticed and how, what ended it, and one line added to `scripts/verify-production.sh` or `src/lib/monitor/checks.ts` that would have caught it.
Once a quarter, at a quiet hour: roll the site back by one version, run the check, roll forward, and write down the minutes it took.

## The monitor

With the switch `monitorWorker` on, the Worker `thebharatrepo-monitor` asks nine things of the live site every five minutes, on Cloudflare's clock, and for a picture too once `pictures` is on (`src/lib/monitor/checks.ts`).
A fault that is still there 20 seconds later starts the workflow "Production monitor" on GitHub with what was seen; its failed run is mailed by GitHub, and no second one is started for half an hour.
Confirmed alarms fail even if the separate deep checks pass.
Only a recent confirmed alarm that is pending, running or failed suppresses another notification.
It also starts that workflow every half hour, which GitHub's own schedule does every 6.7 hours.

| Secret | Lets it | How to make it |
|---|---|---|
| `GITHUB_TOKEN` | start the workflow | GitHub, Settings, Developer settings, Fine-grained tokens: this repository only, Actions read and write |
| `ALERT_WEBHOOK` (optional) | send the fault to a phone at once | any address that takes a POST of text, such as a private topic of ntfy.sh |
| `ANALYTICS_TOKEN`, `ACCOUNT_ID` (optional) | see when over 2% of a Worker's requests fail | Cloudflare, My Profile, API Tokens: Account Analytics, Read |

```sh
npx wrangler secret put GITHUB_TOKEN --name thebharatrepo-monitor
```

Without `GITHUB_TOKEN` or `ALERT_WEBHOOK` a run that finds a fault fails, which shows only in the Worker's own error count.
The monitor runs at Cloudflare, so it cannot report that Cloudflare itself is down; an outside uptime service on `/` would.
