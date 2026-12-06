# Datawriter c.01, By CUAI

**Type your ZIP code. See the data center planned near you, what your neighbors and local governments have already done about it, the officials who decide, and a letter ready to send them.**

Datawriter c.01 is a free Chrome and Edge extension from CU Amnesty International (CUAI), the Columbia University chapter of Amnesty International. It reads [FracTracker Alliance's U.S. Data Centers Tracker](https://experience.arcgis.com/experience/5a4d072ad01449bba5698a80103fb909).

It is a fork of [Datawriter](https://github.com/bob1rd/datawriter), which does the same job on trackdatacenters.com. The two share the ZIP and town search, the officials files, the letter composer, the comparisons and the translations. This one changes where the projects come from, and adds what only FracTracker records: petitions, community groups, local moratoriums and victories.

Every community has a right to clean water, breathable air and affordable energy. Data centers are approved by local boards, often with little notice and under code names, and the costs fall on the people who live nearby. Datawriter closes the gap between a resident and the hearing room.

Status: **c.01** (build 0.1.0), not yet released. A demo to load in Chrome or Edge is in [`dist/datawriter-c01-demo.zip`](dist/datawriter-c01-demo.zip). Before release: FracTracker's consent (see below), and the open items in [research/STATUS.md](research/STATUS.md): seats awaiting certified results and records whose sites refused scripted reading.

A plain-language guide for people who will use it is in [docs/instructions/](docs/instructions/), in all three languages.

## What it does

1. **Finds the nearest project.** A ZIP code, a town ("Leesburg, VA") or a project name. Distance, stage, and a site view that starts at your ZIP and zooms in on the project, down to satellite imagery, with the reported acreage drawn to scale. 1,733 projects in 48 states on 18 November 2026.
2. **Puts the numbers in human terms.** A row of headline figures sits under the title; the cards below carry the comparisons. The comparisons count people, lead with what touches homes, water, schools and health, and are left out when the number is too small to mean anything ([how they are chosen](docs/sources.md#how-comparisons-are-chosen)). Megawatts become homes powered. Acres become football fields. Dollars become teachers and school lunches. Every comparison is sourced ([docs/sources.md](docs/sources.md)).
3. **Shows local action.** The petition to sign, the community group to join, and any moratorium, ban or zoning restriction that covers the site. Victories recorded nearby are listed too.
4. **Names who decides.** The municipality's council and boards, the county's, and the state's governor, utility regulators and permitting agencies. A "Start here" box picks the people whose vote matters most.
5. **Writes the letter.** Three tones and three lengths. The voice follows the project's stage:
   - proposed: asks for a no vote;
   - approved, under construction, operating or expanding: objects, and asks for enforceable conditions;
   - suspended: welcomes the pause, and asks that the project not return on the same terms.

   The letter opens in Gmail, Outlook, Yahoo or the desktop mail app. Nothing is sent by the extension. The writer presses Send.
6. **Takes your details once.** Name, address, email and phone can be typed in the popup or beside the search box while you look for a project. Every letter is then signed. They stay in the browser.
7. **Reaches people without email.** A contact form, a 30-second call script, or a print-ready letter.

Interface in English, Spanish and Simplified Chinese. Letters to officials are always English, with a translated copy shown underneath.

## How it looks

The panel uses the tracker's own colours: its navy and amber, and for each stage the marker colour of its map (amber proposed, green approved, clay expanding, blue operating, grey suspended, red cancelled). On a wide page the results sit in three columns: the site, the impacts, and who decides. The letter composer docks at the right, so the figures stay in view while you write. Local action and victories are the one place the panel celebrates: gold on deep navy, a medal for each win, the petition as the largest button in its block. In the drawer on the tracker's page the same blocks stack in one column.

![The panel on a wide page: project header, headline figures, site view, comparisons and who decides](docs/screenshots/panel.png)

![The letter composer docked beside the results](docs/screenshots/composer.png)

![A project recorded as a community victory](docs/screenshots/victory.png)

![The website's start screen](docs/screenshots/web-start.png)

![The website on a phone: a project, and the letter composer](docs/screenshots/web-phone.png)

## Where it runs

- **As a website.** The same panel, built as static files with `sh tools/build-web.sh`. No install. A link such as `?zip=47240` opens on a project, so an organizer can send one address or print it as a QR code. It works on a phone. It is built and tested but **not published**: see [docs/hosting.md](docs/hosting.md) for the hosts compared and the steps.
- **As its own page.** The toolbar button opens the panel in a tab. The tracker's data is a public service, so the panel does not need the tracker's site.
- **On the tracker's page.** A "Nearest data center" button appears on FracTracker's tracker. Select a project on its map and the panel shows the same one.

"Show on FracTracker's map" opens the tracker with the project selected.

## Install

**The demo.** Download [`dist/datawriter-c01-demo.zip`](dist/datawriter-c01-demo.zip) and unzip it. It holds one folder, `datawriter-c01-demo`, with the extension, a `START-HERE.txt` and the guide.

1. Keep the folder somewhere permanent.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `datawriter-c01-demo` folder.
4. Pin the icon. Click it, or press **Alt + Shift + F**. Type a ZIP and press Enter, or click an example.

**From this repository.** Do the same, and choose the `extension` folder.

## The rules it keeps

- The extension never sends anything itself.
- Officials come only from government websites. See [research/README.md](research/README.md).
- Interface in three languages. Letters in English with a translated copy.
- Plain short sentences.
- Every comparison figure sourced.
- FracTracker Alliance is credited wherever its data appears.

## FracTracker's terms

FracTracker's data "can be downloaded, shared, and used by anyone (with credit to FracTracker)". Its terms also require that any use be "consistent with and supportive of" FracTracker's mission, which FracTracker judges. **Write to FracTracker before release.** The contact addresses are on the tracker's About tab. This extension is not affiliated with FracTracker Alliance.

## Repository layout

```
extension/            the unpacked extension (load this folder in the browser)
  manifest.json       Manifest V3
  app.html            the panel as its own page
  popup.*             toolbar popup: ZIP or town entry, home ZIP, language
  background.js       opens the panel page; looks up ZIPs missing from the bundled table
  tracker.js          the data source: reads FracTracker's layers and cleans their fields
  sitemap.js          the site view: a tile map that flies in on the project
  panel.js, panel-css.js   the panel
  finder.js           distance, ranking, stages, comparisons, cost estimate, formatting
  perspectives.js     "could instead" benchmarks
  letter.js           the letter and call-script builder
  states.js           generated registry of the 50 states (figures, who-decides text)
  i18n.js             generated string tables for en, es and zh_CN
  data/zips.js        40,977 ZIP centroids (GeoNames, CC BY 4.0)
  data/leaders/xx.js  one module per state: state, county and municipal officials
  data/photos/xx.js   one module per state: official portraits as 80 px WebP data URLs
web/                  the website's own pages: index.html, 404.html, _headers (the panel itself comes from extension/)
research/
  README.md           the rules and file shapes for officials research
  worklists/          per state: the counties and places that hold tracker records
  state/, local/      research results, one JSON file per batch
  figures.json        per-state comparison figures with their sources
  photos/             where each collected portrait came from: page, image address, how it matched
  follow-up.md        generated: seats awaiting certified results
  verify-report.json  generated: the last source check
  snapshot/           a dated copy of the tracker's rows, for tests and worklists
tools/
  build-leaders.mjs   validates research/ and merges it into extension/data/leaders/
  build-states.mjs    builds extension/states.js from tools/states.json and research/state/
  build-zips.mjs      builds extension/data/zips.js from the GeoNames file
  build-i18n.mjs      builds extension/i18n.js and checks every translation
  check-i18n.mjs      finds strings the code names that the catalog lacks
  coverage.mjs        writes docs/coverage.md
  verify-sources.mjs  re-reads the page each researched official cites and checks the name is on it
  build-photos.py     reads each official's cited page, finds their portrait, checks it shows one face, shrinks it
  dump-people.mjs, photo-id.mjs   helpers for the portrait collector
  follow-up.mjs       writes research/follow-up.md: seats whose successor is not on file yet
  make-worklists.mjs  writes research/worklists/
  build-web.sh        builds the website into dist/web/
  build-preview.mjs   builds a self-contained preview into dist/preview/, with saved data, for a page that may use no network
  build-zip.sh        packages extension/ into dist/; with --demo, the folder to hand out for "Load unpacked"
  harness/run.mjs     renders both modes in headless Chromium against a stand-in for the tracker
  harness/live.mjs    the same page against the tracker's live service
  harness/extension.mjs  loads the unpacked extension itself: popup, background worker, panel page
  harness/web.mjs     builds the website, serves it and drives it as a visitor, on a desktop and a phone
  test/               tests for tracker.js against the snapshot
docs/
  data-report.md      the tracker's layers, fields and coverage, and the fork decision
  data.md             the record the panel reads, the officials files and the known gaps
  coverage.md         generated: officials coverage by state
  sources.md          every comparison figure and where it comes from
  instructions/       the user guide (en, es, zh_CN)
```

## Building

```
node tools/test/tracker.test.mjs     # the tracker adapter, against the snapshot
node tools/test/sitemap.test.mjs     # the site view's projection
python3 tools/test/photos.test.py    # the portrait matching rules
node tools/build-leaders.mjs         # validate research/ and rebuild the officials files
node tools/build-states.mjs          # rebuild extension/states.js
node tools/build-i18n.mjs            # rebuild extension/i18n.js; fails on a missing translation
node tools/check-i18n.mjs            # strings named in code but missing from the catalog
node tools/coverage.mjs research/snapshot/<file>.json
node tools/verify-sources.mjs        # check every researched name against the page it cites
node tools/follow-up.mjs             # list the seats that need a second look after certification
node tools/harness/run.mjs           # render both modes headlessly; screenshots in tools/harness/out/
node tools/harness/live.mjs 20147    # the same, against the tracker's live service
node tools/harness/extension.mjs     # load the real extension and drive popup, worker and panel
python3 tools/build-photos.py        # collect portraits from the cited pages, then run build-leaders
sh tools/build-web.sh                # build the website into dist/web/
node tools/harness/web.mjs           # build, serve and drive the website
sh tools/build-zip.sh                # write dist/datawriter-c01-<version>.zip
sh tools/build-zip.sh --demo         # write dist/datawriter-c01-demo.zip
```

The harness needs Playwright with Chromium. The portrait collector needs Python 3 with Pillow, beautifulsoup4, lxml and opencv-python-headless, and a face model; its header says where to get it.

## Taking fixes from Datawriter

The fork keeps Datawriter's history, with the original repository as the `upstream` remote. Officials corrected there can be merged here:

```
git fetch upstream
git merge upstream/unpack-source
```

`extension/data/leaders/` and `extension/data/photos/` merge cleanly unless both sides changed the same state. `panel.js`, `finder.js` and `letter.js` have diverged and need a hand merge.

## Privacy

Datawriter sends nothing on its own. A writer's name, address, email and phone stay in the browser's local storage and appear only in letters they choose to send. Details in [PRIVACY.md](PRIVACY.md).

## Found a wrong name?

Officials change after every election and appointment. Check the official site linked on the card, then open an issue naming the jurisdiction and the page you checked.

## Credits

Created by student volunteers of CU Amnesty International. Project data, petitions, community groups, victories and local rules: FracTracker Alliance, U.S. Data Centers Tracker, read live. Officials and portraits from government websites. ZIP locations from GeoNames (CC BY 4.0). Imagery © Esri, Maxar, Earthstar Geographics.

Datawriter c.01 is not affiliated with FracTracker Alliance or any government body it lists, and it does not speak for Amnesty International as a whole. A license is still to be chosen by the chapter.
