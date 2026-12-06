# Hosting the website

The website is the same panel the extension runs, built as static files. There is no server, no database
and no account system. Any host that serves files will do.

```
sh tools/build-web.sh        # writes dist/web/ (about 120 files, 13 MB)
node tools/harness/web.mjs   # builds it, serves it locally and drives it as a visitor would
```

To look at it on your own computer:

```
sh tools/build-web.sh
python3 -m http.server 8080 --directory dist/web
```

Then open `http://localhost:8080`. Opening `index.html` straight from the folder does not work: browsers
refuse to load the data files that way.

To look at it inside Claude instead, `node tools/build-preview.mjs` builds a self-contained preview in
`dist/preview/`: the same site with the tracker's data saved inside it and map pictures saved for one
example, because a Claude artifact may not reach FracTracker's service or Esri's tiles. Published as an
artifact it is private to its owner.

**Nothing has been published.** A public website is a release. FracTracker's terms ask for their consent
first (README, "FracTracker's terms").

## What a visit costs the host

| | |
| --- | --- |
| Front page, before any search | 0.16 MB compressed |
| Front page plus one search | about 1 MB compressed (the ZIP table is 0.6 MB of it) |
| Largest single file | 2.5 MB (`data/zips.js`) |
| Project data, map tiles | not from the host: they come from FracTracker's service and Esri's |

So 100 GB of traffic is roughly 100,000 visits.

## The four hosts compared (checked 4 December 2026)

| | GitHub Pages | Cloudflare Pages | Netlify (free) | Vercel (Hobby) |
| --- | --- | --- | --- | --- |
| Price | free | free | free | free |
| Traffic limit | 100 GB a month, soft | none on static files | 300 credits a month, hard: about 15 GB | about 100 GB (not confirmed on Vercel's own pages) |
| What happens at the limit | GitHub may slow the site or write to you | not applicable | the site stops until next month | the feature is paused for 30 days |
| Site size limits | 1 GB | 20,000 files, 25 MiB a file | well above ours | well above ours |
| Own domain with HTTPS | yes | yes | yes | yes |
| Can set response headers | no | yes (`_headers`, up to 100 rules) | yes (`_headers`) | yes |
| Needs | this repository, which is public | a Cloudflare account | a Netlify account | a Vercel account |
| Terms | fine for a project site | fine | fine | **non-commercial, personal use only** |
| Builds from this repository | with a workflow file | yes, on every push | yes | yes |

Sources: [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
[Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/),
[Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/),
[Cloudflare Pages pricing](https://developers.cloudflare.com/pages/functions/pricing/),
[Netlify credit-based plans](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/),
[Vercel Hobby plan](https://vercel.com/docs/plans/hobby).

## Recommendation: Cloudflare Pages

- **No traffic limit.** A campaign link that spreads is the case this tool exists for. Netlify's free plan
  would switch the site off after about 15,000 visits in a month. GitHub's limit is seven times higher but
  still a limit, and what happens past it is GitHub's choice.
- **It can send headers.** The site's content policy (only its own scripts; only FracTracker, the ZIP
  lookup and Esri's tiles) is then enforced by the host, with a rule against framing the site, which a
  tag inside the page cannot express. The file is already written: `web/_headers`.
- **A preview for every branch.** A change can be looked at on its own address before it goes live.

Vercel's free plan is ruled out by its terms: a chapter's public tool is not personal use. Netlify is ruled
out by its hard limit.

**GitHub Pages is the fallback,** and a reasonable one: nothing new to sign up for, and the repository is
already public. The site works there as it is. It was tested under a sub-path, as GitHub serves a project
site, and the content policy still applies through the tag in `index.html`.

### Whoever hosts it sees visitors' IP addresses

Every website's host does. The extension has no host, so this is new, and `PRIVACY.md` says so. Neither
recommended host needs analytics switched on. Leave Cloudflare's Web Analytics off.

### Use an account the chapter owns

Not a personal one. The site should outlast whoever sets it up. The same goes for the domain name.

## Setting it up on Cloudflare Pages

1. Create a Cloudflare account for the chapter.
2. Workers & Pages → Create → Pages → Connect to Git. Choose this repository.
3. Build command: `sh tools/build-web.sh`. Build output directory: `dist/web`. No framework preset.
4. Deploy. The site appears at `<project>.pages.dev`.
5. Custom domains → add the chapter's domain, if it has one.
6. Check it: open `/?zip=47240`, press "Write to the 5 people who decide", confirm your own email opens.

## Setting it up on GitHub Pages

1. Repository → Settings → Pages → Source: GitHub Actions.
2. Add this file as `.github/workflows/pages.yml`:

```yaml
name: Website
on:
  workflow_dispatch:
  push:
    branches: [main]
    paths: ['extension/**', 'web/**', 'tools/build-web.sh']
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - run: sh tools/build-web.sh
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist/web
      - id: deploy
        uses: actions/deploy-pages@v4
```

3. The site appears at `https://<owner>.github.io/datawriter-c01/`.

The workflow file is not in the repository. Adding it publishes the site on the next push.

## What the website does differently from the extension

- **Your details** are kept in the browser's storage for the site, not the extension's. Clearing the
  site's data removes them.
- **The address follows the screen.** `?zip=47240` opens on a ZIP's nearest project, `?project=<id>` on
  one project, `?q=Leesburg, VA` on a town. "Copy a link to this project" gives the address. Nothing in
  it is personal.
- **A ZIP missing from the table** is looked up by the page itself, where the extension asks its
  background worker. The lookup service receives the five digits and nothing else.
- **No drawer on the tracker's page.** That needs the extension.
- **On a phone** the bar stacks, the columns become one, and the composer takes the whole screen.
