# Data report and architecture recommendation

Written 18 November 2026, before any code. Every figure below was read from the live services that day.

## 1. What the tracker is

The brief left two blanks. The app fills them in:

- **What it tracks:** data centers in the United States: proposed, approved, operating, expanding, suspended and cancelled. The app's title is "U.S. Data Centers Tracker (2026)".
- **Publisher:** FracTracker Alliance. The About tab calls it "FracTracker's U.S. Data Centers Tracker". The ArcGIS organisation is `ft.maps.arcgis.com`.

So this is the same subject as Datawriter, from a second publisher. It is not a new topic.

### How the app is put together

| Item | Value |
|---|---|
| App item | `5a4d072ad01449bba5698a80103fb909`, Web Experience, Experience Builder 1.21.0, public |
| Config | `https://www.arcgis.com/sharing/rest/content/items/5a4d072ad01449bba5698a80103fb909/data?f=json` (633 KB). The path `experience.arcgis.com/experience/<id>/config.json` returns 404. |
| Pages | Map, Demographics, Power Grid, Environment, Resistance, About |
| `dataSource_11` | Web map "DC_Main", item `abd7c231595e491c9d63513a195e21fc` |
| `layer-35` | The "Data Centers" group layer in DC_Main (`19c90dd3a92-layer-35`) |
| `layer-32` | "Approved, permitted, or under construction" (`19c90dccfa5-layer-32`) |
| Feature `3994823` | An OBJECTID in that layer: DataOne/Nebius Data Center, Vineland, NJ, 300 to 2,000 MW |
| Service host | `https://services.arcgis.com/jDGuO8tYggdCCnUJ/arcgis/rest/services/` |

The other four web maps (Community, Grid, Resistance, Environment) show the same data center layers over reference layers from the Census Bureau, CDC, EPA, EIA and others.

## 2. The feature services

All are hosted feature layers, query-only, spatial reference Web Mercator (102100). `outSR=4326` returns latitude and longitude.

| Layer | Service path (`…/FeatureServer/0` unless noted) | Geometry | Records |
|---|---|---|---|
| **All data centers** | `data_centers_v4_agol_all` | Point | **1,733** |
| Proposed (includes 14 "Pre-proposal") | `data_centers_v4_agol_proposed` | Point | 793 |
| Approved, permitted or under construction | `data_centers_v4_agol_approved` | Point | 182 |
| Expanding | `data_centers_v4_agol_expanding` | Point | 70 |
| Operating | `data_centers_v4_agol_operating` | Point | 536 |
| Suspended | `data_centers_v4_agol_suspended` | Point | 72 |
| Cancelled | `data_centers_v4_agol_cancelled` | Point | 80 |
| Site fights (pushback = yes) | `data_centers_v4_agol_sitefights` | Point | 337 |
| Petitions (has a petition link) | `data_centers_v4_agol_petitions` | Point | 125 |
| Victories | `data_centers_wins_v2` | Point | 54 |
| Restrictions: tribal / state / municipal / county | `DataCenterMoratoriums/FeatureServer/0`, `/1`, `/2`, `/3` | Polygon | 4 / 18 / 479 / 290 |

The six status layers are views of the combined layer and add up to it exactly (793 + 182 + 70 + 536 + 72 + 80 = 1,733). One query source is enough: `data_centers_v4_agol_all`.

Facts that shape the code:

- **Open to any origin.** Responses carry `access-control-allow-origin: *`. No token, no referrer check. The data does not need the site.
- **Two pages.** `maxRecordCount` is 1,000, so a full read is two requests with `resultOffset`. With `outFields=*` the two pages total 2.7 MB of JSON.
- **Points only.** No site outlines. The `lat` and `long` attributes equal the geometry on every record, so `returnGeometry=false` loses nothing.
- **OBJECTIDs are not stable.** They run 3,994,167 to 3,995,899 with no gaps, and the layer description says "auto-generated". The layer is reloaded whole, and every reload issues new OBJECTIDs. `facility_id` is the stable key (1,733 unique). A link such as `…:3994823` will stop pointing at the Vineland site after the next reload.
- **Freshness.** Last data edit 16 November 2026. Newest `date_updated` on a record is 27 October 2026. 186 records carry an update date in the 90 days before that. `cache-control` is 30 seconds.

### Fields (53)

| Group | Fields | Filled (of 1,733) |
|---|---|---|
| Identity | `OBJECTID`, `GlobalID`, `facility_id`, `facility_name` | 100% |
| Place | `address` 97%, `city`, `county`, `state`, `zip` 99%, `lat`, `long` | 99 to 100% |
| Status | `status` (7 values) | 100% |
| Location quality | `location_confidence` (High 1,349, Medium 332, Low 49), `location_determination` | 99.8% |
| Power | `mw` (text, ranges such as "300-2,000"), `mw_low`, `mw_high` (numbers), `sizerank`, `sizerank_numeric` | 40% (size rank 100%, half "Unknown") |
| Size | `facility_size_sqft` (number) 61%, `property_size_acres` (text, always a number) 60%, `number_of_buildings` (text) 16% | |
| Money and dates | `project_cost` (text: "$14.5 billion", "$8-12M") 19%, `expected_date_online` (text, mostly a year) 12% | |
| Who | `operator_name` 60%, `tenant` 1%, `purpose` 6% | |
| Energy and cooling | `power_source` 10%, `dedicated_power_plant` 3%, `number_of_generators` 1%, `cooling_source` 4%, `cooling_type` 6% | |
| Community | `community_pushback` (Yes 337), `resistance_status` 10%, `advocacy_information` 6%, `community_group_website_1` 8%, `community_group_website_2` 2%, `petition_url` 7%, `nda` 1% | |
| Notes and sources | `other_info` 39%, `information_source` 100%, `info_source_1` 93% … `info_source_8` 2% | |
| Housekeeping | `editor`, `date_created`, `date_updated`, `delete_dup` | |

Status values: Proposed 779, Operating 536, Approved/Permitted/Under construction 182, Cancelled 80, Suspended 72, Expanding 70, Pre-proposal 14.

Not in this tracker at all: jobs, announcement date, water use, dated approvals, companies by role, site outlines, multi-site campuses, photos, a profile page per project.

Untidy values an adapter must clean: `state` with a trailing space ("CO ", "PA "), mixed case ("yes", "high", "Closed Loop"), misspelt counties ("Shleby"), a stray date in a source column.

### States covered

48 states. Missing: Rhode Island, Vermont and the District of Columbia. Total records, with still-undecided ones (pre-proposal, proposed, approved, expanding) in brackets:

VA 466 (270) · TX 230 (159) · GA 187 (93) · PA 112 (60) · OH 67 (40) · CA 47 (33) · IN 44 (26) · IL 41 (30) · NY 36 (16) · MO 35 (25) · NC 32 (17) · AZ 31 (20) · MI 26 (18) · IA 24 (19) · OR 22 (10) · WA 22 (5) · KY 20 (15) · WI 20 (10) · NV 18 (13) · MD 15 (10) · MN 15 (8) · NJ 15 (6) · AL 14 (9) · LA 14 (12) · OK 14 (8) · UT 14 (13) · CO 12 (8) · TN 12 (8) · WV 12 (12) · FL 11 (6) · KS 11 (9) · SC 11 (7) · MS 10 (9) · NM 10 (3) · NE 9 (3) · AR 8 (6) · ND 7 (4) · WY 6 (5) · MA 5 (2) · MT 5 (3) · CT 4 (3) · ID 4 (3) · ME 4 (3) · DE 3 (2) · SD 3 (2) · AK 2 (1) · NH 2 (0) · HI 1 (1)

1,045 records are still undecided. They sit in 463 counties.

### Terms of use

The About tab says the data "can be downloaded, shared, and used by anyone (with credit to FracTracker)". The terms beside it add three conditions:

1. Public-facing use must cite FracTracker Alliance as the source.
2. Use must be "consistent with and supportive of" FracTracker's mission. FracTracker decides that "in our sole discretion".
3. FracTracker keeps all rights in the data compilation.

Reading the layer live and crediting it fits condition 1. Condition 2 is theirs to judge, so the chapter should write to FracTracker before release. The contact addresses are on the About tab.

## 3. How the data meets Datawriter

### Field mapping onto the record Datawriter's code expects

| Datawriter record | FracTracker field | Work needed |
|---|---|---|
| `id` | `facility_id` | Use this, never `OBJECTID` |
| `name` | `facility_name` | None |
| `state` (full name) | `state` (postal code) | Trim, expand |
| `municipality.counties` | `county` ("Jefferson") | Add "County", "Parish" or "Borough"; alias table for misspellings and Virginia's independent cities |
| `municipality.towns` | `city` | None |
| `lat`, `lon`, `address` | `lat`, `long`, `address` | None |
| `phase` | `status` | Map 7 values to Datawriter's stages. "Approved/Permitted/Under construction" and "Suspended" need a decision each |
| `locationConfidence` | `location_confidence` | High, Medium, Low to exact, approximate, uncertain |
| `capacityMw`, `capacityMaxMw` | `mw_low`, `mw_high` | None |
| `sizeAcres` | `property_size_acres` | Parse number |
| `facilitySizeSqft` | `facility_size_sqft` | None |
| `numberOfBuildings` | `number_of_buildings` | Parse "8-16", "5+", "Multiple" |
| `projectCost` | `project_cost` | Parse "$14.5 billion", "$8-12M" |
| `dateOnline` | `expected_date_online` | Parse a year out of free text |
| `powerSource[]`, `btmPower` | `power_source`, `dedicated_power_plant` | Split and match free text |
| `coolingSource`, `coolingType` | same names | Lower-case |
| `nda` | `nda` | None |
| `companies[]` | `operator_name`, `tenant` | None |
| `sources[]` | `info_source_1` … `info_source_8` | Keep only web addresses |
| `notes[]` | `other_info` | None |
| `dateUpdated` | `date_updated` | Epoch to date |

New to Datawriter, with nowhere to go yet: pushback, resistance status, advocacy notes, community group links, petition link, and the Victories and Restrictions layers.

### Which comparisons apply

Share of the 1,045 undecided records that carry each figure:

| Card | Needs | Available |
|---|---|---|
| Power, and "could instead" for electricity | MW | 41% |
| Carbon | MW and the state's grid rate | 41%, once the registry has the state |
| Land, and "could instead" for land | Acres | 70% |
| Building size, and "could instead" for floor area | Square feet | 59% |
| Cost, and "could instead" for money | Reported cost, else Datawriter's estimate from MW | 26% reported. The rest are estimated from MW where MW is known. |
| Jobs | Job counts | Never. The card does not apply. |
| Timeline | Announcement date | Never. The card does not apply. |

Every figure behind these cards is already sourced in Datawriter's `docs/sources.md`. The per-state figures (population, teacher pay, farm size, grid rate) exist for 32 registry rows and are missing for the 18 states Datawriter does not cover.

### Officials: what carries over

This is the real size of the job. The code is small beside it.

| Undecided FracTracker projects | Count | Share |
|---|---|---|
| In a state with a Datawriter officials file | 450 | 43% |
| … whose county is already in that file | 287 | 27% |
| … whose municipality is already in that file | 177 | 17% |
| In Virginia | 270 | 26% |
| In 18 states Datawriter has never registered (TX 159, CA 33, AZ 20, …) | 325 | 31% |

Notes:

- **Virginia has no officials file.** `states.js` has a Virginia row, but there is no `data/leaders/va.js` on `unpack-source`. `docs/data.md` says Virginia's state officials are in place. One of the two is out of date.
- Georgia, Illinois, South Carolina and Florida have state officials only: no counties, no towns. FracTracker has 136 undecided projects there.
- Counts are from a simple name match. An alias table will lift them a little.
- The ZIP table holds 27,473 ZIPs in 34 states. Texas, California and 15 other states are absent, so a national tracker needs the full GeoNames file.
- Of the counties that hold an undecided project, 183 are already in Datawriter and 280 are not: Texas 68, Georgia 39, Virginia 34, and 139 across 33 other states.

## 4. Fork or shared codebase

**Recommendation: (b), a shared core with one small adapter per tracker.**

### Why

1. **The tracker-specific code is small and already in few places.** About 330 of Datawriter's roughly 4,300 lines know which tracker they are on:
   - `panel.js` 7 and 97 to 112: the data address and the paged fetch.
   - `panel.js` 303 to 307: following the site's dark mode.
   - `panel.js` 377 to 417 and all of `background.js`: steering the site's own map and switching state pages.
   - `panel.js` 1303 to 1340, 1358 to 1359 and 2122 to 2135: coverage notes, the profile link, a search carried between tracker pages.
   - `finder.js` 8 to 43: the stage vocabulary.
   - `manifest.json`: where the script runs and which hosts it may contact.

   Everything else reads a plain record: the ZIP and town search, the officials lookup, the "Start here" scoring, the composer, the send flow, the call script, the comparisons, the i18n build and the harness.

2. **The record shape is already an interface.** The table in section 3 maps 34 of FracTracker's 53 fields onto the record Datawriter's code reads. An adapter that returns that record lets the core run as it is. The timeline and approvals blocks already hide themselves when a field is empty. The jobs card does not: it would list jobs as "not disclosed" on every project, so the adapter must also say which figures its tracker records at all.

3. **The costly asset is the officials data, and a fork copies it.** Officials and portraits are 8.1 MB covering 3,174 people. `docs/data.md` lists a wave of changes from December 2026 to January 2027: governors taking office in 18 states, county boards reorganising in 13. With a fork, every corrected name is corrected twice, in two repositories, and the two extensions drift apart on who holds office.

4. **The two trackers cover the same ground.** Counts per state are close (Pennsylvania 112 against 93, Ohio 67 against 56, Michigan 26 against 26, Alabama 14 against 14). 287 undecided FracTracker projects fall in counties Datawriter already holds. And FracTracker has the states Datawriter registered but could not serve: Virginia 466, Georgia 187, Illinois 41. Officials researched once serve both.

5. **The same holds for words.** Three catalogs of about 60 KB each. A fork means every change to a sentence is made in six files.

### What (b) costs

- One piece of design: write down the record shape and the adapter's small surface (load records, stage vocabulary, where the panel mounts, how to show a project on the tracker's map, credits).
- A build step that assembles each extension from `core/`, `data/` and one adapter. Datawriter has no bundler today. That stays: the step copies files and fills in a manifest.
- Perhaps two days more than a fork before the first demo.

### How to do it without risk to Datawriter

Build in the new repository. Copy Datawriter 0.5.1 in as the core. Cut the seams listed above. Write two adapters: one that reproduces Datawriter on trackdatacenters.com, one for FracTracker. Run the harness against both. The existing Datawriter repository is not touched. Its releases move to the new build only when the chapter chooses, and only if the harness output matches.

### When a fork would be the right call

If the second tracker covered a different subject with different letters, or if Datawriter were frozen. Neither is true here.

## 5. Where the panel runs

**Recommendation: a standalone extension page first. A button on the ArcGIS page second.**

- The data is open to any origin, so the panel needs no host page. A standalone page works when the tracker is slow or down, and the harness can test it as it is.
- Datawriter's most fragile code is the part that reaches into its tracker's map through the page's internals. Experience Builder is a large app whose markup changes with each release. The panel should not depend on it.
- "Show on the tracker's map" becomes a link that opens the Experience with the project selected, using the same fragment the brief quoted. Because OBJECTIDs change on every reload, the link must be built from a fresh query at the moment of the click. The exact fragment format needs checking in a browser during the build.
- A small content script on `experience.arcgis.com` can add the launch button later. It needs nothing from the page but a place to sit.

## 6. Decisions needed before building

1. **Fork or shared core.** Recommended: shared core.
2. **Coverage at launch.** All 48 states, with a plain "we have not researched this county yet" where officials are missing? Or only the states with officials? The rule that officials come only from government websites makes Virginia, Texas and Georgia a research task, not a coding one.
3. **FracTracker's consent.** Write to them before release, or before building?
4. **Stage mapping.** Is "Approved/Permitted/Under construction" still worth a letter about permits and conditions? Does "Suspended" count as active?
5. **The new material.** Petition links, community groups, victories and local moratoriums are FracTracker's alone. In scope for the first version, or later?
6. **Names.** The extension's name and the repository's name. `datawriter-trackers` is a working title.
