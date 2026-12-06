# Changelog

Datawriter c.01 is a fork of Datawriter. Its own history starts at c.01; Datawriter's follows below.

## c.01 (build 0.1.0) · November 19, 2026 · not released

- Project data now comes from FracTracker Alliance's U.S. Data Centers Tracker, a public ArcGIS feature service, read by `extension/tracker.js`. 1,733 projects in 48 states on November 18, 2026.
- The panel runs as its own page (`app.html`), and as a drawer on FracTracker's tracker page, where it follows the project selected on the map.
- New in the panel: the petition and community groups for a project; the moratoriums, bans and zoning restrictions that cover its site; victories, on the project and in a "Victories near you" list. FracTracker is credited beside each.
- Stages follow the tracker's seven statuses. Suspended and cancelled projects are left out of a search unless asked for.
- Letters: an approved, operating or expanding project gets an objection that asks for enforceable conditions. A suspended project gets a letter that welcomes the pause and asks that it not return on the same terms. A moratorium or ban over the site is cited in the letter, and so is a petition or public opposition.
- Officials carry `from` and `until` dates, so a roster changes on the day a seat does. Seats that changed hands on November 3, 2026 show the incoming official with the date they take office.
- The state registry and the ZIP table now cover all 50 states. Comparison figures were read again from their sources. Two were out of date and are corrected: Illinois pupils per teacher (14.6 to 13.5) and Kentucky teacher salary ($58,325 to $60,594).
- The research rules, worklists and results are in `research/`; `tools/build-leaders.mjs` validates and merges them.
- Removed: steering the tracker's map through the page, the per-state tracker pages, the jobs and approvals blocks (FracTracker records neither), and Datawriter's user guide, which described the other tracker. A new, shorter guide is in `docs/instructions/` in all three languages.
- Fixes carried from the fork point: the "as your constituent" check failed in Spanish because the county name arrived translated; Louisiana ZIPs were labelled "County"; the company role chip showed its catalog key.

### c.01 demo · December 1, 2026

- **A website.** `sh tools/build-web.sh` builds the panel as static files in `dist/web/`: no install, no server. Details are kept in the browser's storage for the site. The address follows the screen (`?zip=`, `?project=`, `?q=`), and "Copy a link to this project" gives an address that opens on that project. A start screen says what the tool is for, offers places to try, and says what it never does. On a phone the bar stacks and the composer takes the whole screen. The page carries a content policy: only its own scripts run, and it may reach only FracTracker's service, the ZIP lookup and Esri's tiles. `node tools/harness/web.mjs` drives the built site on a desktop and a phone, and under a sub-path. Not published: `docs/hosting.md` compares four hosts and recommends Cloudflare Pages, with GitHub Pages as the fallback.
- **A preview for places with no network.** `node tools/build-preview.mjs` builds the website with the tracker's data and one example's map tiles saved inside it, and checks it with the network shut. It is what a private Claude artifact shows. The site view can now take its tiles from a saved set.
- Fix: the full-width panel was sized by the window's width, so inside a frame with a scrollbar gutter it ran off the left edge. It is now pinned left and right.
- Fix: the about page's script was written inside the page, where an extension page may not run it, so the page was never translated and showed a stale version. It is now `about.js`.
- **New look.** The panel takes the tracker's palette: its navy and amber, and the marker colour of its map for each stage. Square corners, ruled panels with labelled header bars, tabular figures. On a wide page the results sit in three columns (site, impacts, who decides); the layout follows the width the panel has, so the drawer stays one column.
- **Site view.** A map that starts wide enough to hold the searched ZIP and the project, then zooms in on the project: the tracker's topographic map first, satellite imagery close in. Stops for Your ZIP, Region, Area and Site, a replay button, drag to move, plus and minus. The reported acreage is drawn as a circle to scale, and the final zoom fits it. The tracker's other projects show as dots in their stage colours; pressing one opens it. It never zooms closer than the tracker's confidence in the location supports. No map library: `extension/sitemap.js` draws Esri's public tiles itself.
- **Impact at a glance.** A row of headline figures under the title: power, carbon, land, floor space and cost, each with one comparison.
- **Letter composer.** On a wide page it docks at the right and the results reflow beside it, so the figures stay in view while writing. Amber is kept for the act of writing: the bar under the title, "Write to everyone", the envelope buttons and Send.
- Removed: the three still pictures (Satellite, Wider view, From your ZIP). The site view replaces them.
- **Comparisons audited.** They now count people and are left out below a floor (100 people for most, 10 teachers, 40 homes), so a small project no longer reads as "feeds 4 families". The order is fixed, strongest first: homes, water, schools and health, and the project's own state before the nation. Nothing is shuffled. A new line sets one hour of the project's electricity beside the time an average home takes to use as much. Removed: lives saved by bed nets abroad, opioid treatment, electric cars charged, trees planted, gallons of floodwater, Central Park and the Pentagon. The money heading now reads "For scale, the same sum would…", since most of that money is private. The rules are in `docs/sources.md`.
- **"Did you know?" rebuilt.** First what the tracker records about this project (a non-disclosure agreement, its own power plant, generators), then what residents have already won (victories, cancelled and suspended projects, counted live), then two new sourced facts: household bills (JLARC, Virginia, December 2024) and water use on site (Lawrence Berkeley National Laboratory, 2024), then the national figures. The jobs fact is gone: FracTracker records no job counts, so it never showed.
- **Local action and victories stand out.** Gold on the tracker's deepest navy is kept for them alone. A project recorded as a victory opens with a banner and a medal. "Victories near you" leads with the count of all recorded victories, then a medal card for each of the three nearest, with what was won. Where residents are organizing, "Local action" says so first and puts the petition up front as the largest button in the block. A moratorium or ban in effect carries a shield.
- **Leaner export.** The zip went from 10.4 MB to 6.0, and the unpacked folder from 21 MB to 13. Portraits were two thirds of it; they are now 80 px WebP, 6.0 MB where they were 13.9, and five that no record used are gone. `python3 tools/build-photos.py --repack` re-encodes what is on file without reading any website. The site view reuses its overlay shapes: a redraw with every project loaded takes 1.3 ms where it took 5.1. Code for things FracTracker does not record (jobs, approvals, media, announcement dates, multiple sites) is removed, with 40 strings and their styles. The `unlimitedStorage` permission is dropped: the cached tracker data is 2.3 MB. `minimum_chrome_version` is 111. `sh tools/build-zip.sh` prints what the package is made of.
- **Your details while searching.** Name, address, email, phone and home ZIP can be entered in the popup or beside the search box. It is the record the composer already kept, so letters open signed.
- The tracker's deep link opens a project's popup but does not zoom its map, and its page ignores a later change of selection. So the zoom lives in the panel, and "Show on FracTracker's map" still opens the tracker in a new tab.
- **Portraits.** `tools/build-photos.py` reads the page each official's record cites, takes the image that page ties to their name, requires that it show exactly one face, and shrinks it to 96 px. 2,173 portraits were collected this way; 4,344 of 14,799 people now have one. `research/photos/` records where each one came from.
- **Demo package.** `sh tools/build-zip.sh --demo` writes `dist/datawriter-c01-demo.zip`: one folder to unzip and choose with "Load unpacked", with a `START-HERE.txt` in three languages and the guide. Its version reads "c.01 demo".
- **Examples in the popup.** Before the first search, the popup offers four places to try.
- Seats awaiting certified results: a first pass on December 1 filled what official sources showed. 209 seats remain; see `research/STATUS.md`.

---

Datawriter's history, up to the fork point:

The public label (`version_name`) stays "Beta 0.5" across the 0.5.x builds. Wording, data refreshes and fixes bump the last number; a new state or panel feature bumps the middle one; the first non-beta release will be 1.0.

## 0.5.1 · November 17, 2026

- Repository reorganised: the extension lives in `extension/`, the user guide and technical notes in `docs/`, build scripts in `tools/`, packaged zips in `dist/`.
- String catalogs (`tools/i18n/`) and a cross-platform build (`tools/build-i18n.mjs`) that regenerates `i18n.js` and refuses a build when a translation is missing or drops a placeholder.
- Writing pass over the interface in all three languages: shorter notes under the comparisons, the composer and the coverage banners; the "Versions" section of the instructions sheet rebuilt after a find-and-replace had relabelled every release "Beta 0.5".
- Fix: the sticky "Write to the people who decide" bar compared an official's honorific against the English string "Mr./Ms.", so in Spanish and Chinese staff were addressed with a title they do not carry.
- The letter builder and the reminder now share one lookup for the next pending approval on the tracker's record.
- The medians behind the "Did you know?" jobs fact are computed once per download instead of on every render; the send links are rebuilt once per pause while typing in the letter rather than on every keystroke.
- Headless harness (`tools/harness/`) that renders the panel against a stub tracker API.

## 0.5.0 · November 3, 2026

- Three more figures: carbon at full load (the state's grid rate from the registry, or the gas rate for an on-site gas plant), permanent jobs per acre and investment per job, and years from announcement to planned opening.
- "Did you know?" box under the figures with one sourced fact at a time: server depreciation, the tracker's own median job counts, the DOE/LBNL 2024 share of U.S. electricity.
- Water is mentioned in letters only where the tracker records a figure; the water question moved down the questions list.

## 0.4.1 · November 3, 2026

- Red accents for urgency: while a project's stage still allows a decision, the distance figure, the "Start here" box and the starred rows turn red.

## 0.4.0 · November 2, 2026

- Spanish and Simplified Chinese. Every interface string goes through `i18n.js`; the language follows the browser, with a menu in the panel header and the popup to override it.
- Letters to officials stay in English, with a translated copy shown under the letter. The instructions sheet ships in all three languages.

## 0.3.0 · November 2, 2026

- Tone and Detail sliders in the composer, with a Standard stop between Brief and Full.
- Confirmed sends with undo; copy-first for letters too long for a mail link.
- Home ZIP, project-name search, a longer "closest" list, stage-based reminders, and an Attention line for letters routed through a shared mailbox.

## 0.2.3 · November 1, 2026

- Letters returned to the chapter's template: formal address block, stage-aware wording for projects already under construction or running, hedged facts, the next hearing date in the ask.
- Wording and grammar pass over the panel, popup and documents.

## 0.2.2 · October 30, 2026

- About page naming CU Amnesty International as the creator, linked from the popup and the panel footer.
- Plainer interface: text labels and line icons in place of emoji, flat cards, no tinted figure cards; the popup reads its version from the manifest.

## 0.2.1 · October 28, 2026

- Three-step tutorial card on the panel's first open.

## 0.2.0 · October 27, 2026

- Letter flow simplified: sticky "write to the people who decide" bar, tones and lengths, constituency wording, personal line, name guard.
- Outlook and Yahoo send options, copy package, call script and print for phone-only officials, sent tracking with a calendar nudge, plain-comma mailto fix.

## 0.1.1 · October 24, 2026

- Code review: officials and portraits bundled per state, popup loads lazily, accessibility and letter fixes.

## 0.1.0 · October 23, 2026

- First beta.
