# Pictures

Pictures are served from the site's own host, `https://media.thebharatrepo.com`, an R2 bucket (`thebharatrepo-media`), once the switch `pictures` in `src/lib/hosting/switches.ts` is on.
Until then, and for any picture the last sync did not verify, a page shows what it shows today: the Wikimedia Commons file.

## The rules

- **The original stays with the owner**, in a folder on disk and in a second place such as Google Drive. It is never uploaded and never committed.
- **Fixed sizes, made in advance**: 320, 640 and 960 pixels wide, in AVIF and WebP, and 1,600 for a picture that opens larger (`zoom: true`). A narrower original is never enlarged.
- **A name is a hash** of the original, the encoder settings and the credit: `/v1/<16 characters>/<width>.avif`. What is at a name never changes, so it is cached for a year, and nothing is ever overwritten or deleted: an older version of the site, after a rollback, still finds its pictures.
- **The browser chooses** the format and width from `<picture>`. The server never looks at the `Accept` header.
- **The build asks no network.** It reads `content/media.lock.json`, which only `scripts/media-sync.ts` writes, and only for a picture it has read back from the bucket.
- **A page is complete without its pictures**: the alternative text, caption and credit are in the page, and the picture's place is kept.
- The credit and licence are also written into every file (EXIF and XMP), with the IPTC mark for a picture made by a model.

## Which pictures

1. The `image` of an entity, a Wikimedia Commons file. Its author and licence come from `content/verification.json`, its text from the record. Nothing has to be written for these.
2. A record of its own, `content/media/<slug>.yaml`, for anything else. `npm run content:validate` refuses one that lacks any of this:

```yaml
id: media.<slug>
kind: photograph            # or scan, or made (a picture made for this site)
original: { file: <path in the folder of originals>, sha256: <shasum -a 256 of it> }
title: <title>
alt:
  en: <what is to be seen, 20 characters or more>
  hi: <the same in Hindi>
credit:
  creator: <who made it>
  holder: <institution>     # required for a photograph or scan, as is source
  place: <where it is>
  date: <when it was made>
  source: https://<the page it came from>
  license: CC BY 4.0
  licenseUrl: https://creativecommons.org/licenses/by/4.0/
  checked: "<YYYY-MM-DD>"
made:                       # required for kind: made, and only there
  sheet: plate.<slug>       # the description sheet, feature by feature, each with its verse or marked as the artist's choice
  method: hand-drawn        # or ai-generated, ai-assisted
  by: <person, or model and version>
  approvedBy: <who>
  approvedOn: "<YYYY-MM-DD>"
```

On a page, `servedPicture(key)` (`src/lib/content/media.ts`) gives the sizes and `src/components/Picture.tsx` the markup; `sizes` says how wide the page shows it.

## Syncing

```sh
O=~/thebharatrepo-originals
npx tsx scripts/media-sync.ts --originals $O --dry-run                    # what would happen
npx tsx scripts/media-sync.ts --originals $O --store /tmp/bucket --fetch   # a folder in place of the bucket; --fetch downloads missing Commons originals, one a second

export R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=...
npx tsx scripts/media-sync.ts --originals $O --store r2
git diff content/media.lock.json                                          # one line for each new picture; commit it
```

A run uploads only names the bucket does not have, reads every file back, and compares it with what was sent.
It can be stopped and started again at any point.
Directory trials use `trial-media.lock.json` in the trial folder.
Only a sync to the fixed `thebharatrepo-media` bucket updates the production lock.
A missing variant without an original fails the sync and removes the picture from the verified set.
Resumed uploads must decode completely with the expected format, dimensions and embedded credit.

The keys come from R2, Manage API tokens, Create API token: Object Read and Write, this one bucket, no expiry needed on the owner's Mac.
CI needs none: it never uploads.

Quality is 50 for AVIF and 72 for WebP, and is lowered in two steps when the 960-pixel file is over 120 KB or 180 KB; a picture still over that is listed.
Changing a setting in `ENCODERS` gives every picture a new name, so everything is made and uploaded again beside the old.

## Switching it on

1. Connect `media.thebharatrepo.com` to the bucket: R2, `thebharatrepo-media`, Settings, Custom Domains. Leave the `r2.dev` address off.
2. In the zone: Caching, Tiered Cache, Smart Tiered Caching on.
3. Sync, and commit the lock file.
4. Check one address: `curl -sI https://media.thebharatrepo.com/v1/<name>/640.avif` must say `content-type: image/avif`, `cache-control: public, max-age=31536000, immutable`, and `cf-cache-status: HIT` the second time.
5. Set `pictures: true` in `src/lib/hosting/switches.ts`.

To go back, set it to `false`. To serve from another host, change `MEDIA_BASE_URL` in `src/lib/content/media-address.ts`.

## Cost

R2, read 2027-01-01: 10 GB stored and 10 million reads a month are free; then 0.0185 USD a GB-month and 0.36 USD a million reads; no charge for traffic.
4,000 pictures in six files each are about 1.3 GB, inside the free storage, since originals are not there.
At 375 million page views a month with two pictures each and 95% answered from the cache, 37.5 million reads reach R2: about 10 USD a month.
