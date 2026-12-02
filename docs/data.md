# Data: the tracker's records, the officials files, and the gaps

Datawriter c.01 reads two kinds of data. Projects come live from FracTracker Alliance. Officials ship with the extension.

## Projects: FracTracker's layers

`extension/tracker.js` is the only file that knows the tracker's field names. It reads three public layers on `services.arcgis.com/jDGuO8tYggdCCnUJ`:

| Layer | Read when | Used for |
|---|---|---|
| `data_centers_v4_agol_all/FeatureServer/0` | once per search, cached 30 minutes | every project |
| `data_centers_wins_v2/FeatureServer/0` | with the projects | victories |
| `DataCenterMoratoriums/FeatureServer` (layers 0 to 3) | once per project shown | moratoriums, bans and zoning restrictions over the site |

The full description of these layers is in [data-report.md](data-report.md). Three facts matter to the code:

- The layer answers 1,000 rows at a time, so a full read is two requests.
- The tracker reissues its record numbers (`OBJECTID`) whenever it reloads the layer. The stable key is `facility_id`. The link to the tracker's map asks for a fresh record number each time a project is shown.
- Many columns are free text. `tracker.js` parses them and leaves out what it cannot read. `tools/test/tracker.test.mjs` checks the parsers against a saved copy of all the rows.

### The record the panel reads

`DCF_TRACKER.normalise(row)` returns:

| Field | From | Notes |
|---|---|---|
| `id` | `facility_id` | stable |
| `objectId` | `OBJECTID` | changes when the tracker reloads |
| `name`, `address`, `zip`, `lat`, `lon` | same | |
| `state`, `stateCode` | `state` | full name and postal code |
| `municipality.towns`, `.counties` | `city`, `county` | the county is given its full name: "Loudoun County", "Caddo Parish", "City of Petersburg" |
| `phase` | `status` | see below |
| `locationConfidence` | `location_confidence` | High, Medium, Low become exact, approximate, uncertain |
| `capacityMw`, `capacityMaxMw` | `mw_low`, `mw_high` | |
| `sizeAcres`, `facilitySizeSqft` | `property_size_acres`, `facility_size_sqft` | |
| `numberOfBuildings`, `numberOfGenerators` (+`Max`) | free text | "8-16", "5+"; anything with words stays in `buildingsText`, `generatorsText` |
| `projectCost`, `projectCostMax` | `project_cost` | "$14.5 billion", "$8-12M"; unreadable text stays in `costText` |
| `dateOnline`, `dateOnlineMax` | `expected_date_online` | a year, or year and month |
| `powerSource[]`, `btmPower`, `btmPowerName[]` | `power_source`, `dedicated_power_plant` | |
| `coolingSource`, `coolingType`, `nda`, `purpose`, `niche[]`, `sizeRank` | same names | |
| `stakeholders.D`, `.T` | `operator_name`, `tenant` | developer or owner, tenant |
| `notes[]`, `sources[]` | `other_info`, `info_source_1` to `_8` | only web addresses are kept as sources |
| `dateAdded`, `dateUpdated` | `date_created`, `date_updated` | |
| `community` | `community_pushback`, `resistance_status`, `advocacy_information`, `community_group_website_1`, `_2`, `petition_url` | `{ pushback, resistance, advocacy, groups[], petition }`, or null |
| `victory` | the victories layer | `{ kind, narrative, links[] }` when a victory matches the project |
| `rules` | the restrictions layers | filled after the project is shown: `[{ level, name, status, category, from, to, notes, sources[] }]` |

The tracker has no jobs, announcement dates, water use, dated approvals or site outlines. The panel leaves those cards out.

The panel lists every rule over the site. The letter cites only a local moratorium or ban (municipal, county or tribal) that is in effect or pending, and never one the tracker's note calls unenforceable. State entries are often narrower than their label, so the letter leaves them out.

### Stages

| Tracker status | `phase` | In a search | Letter |
|---|---|---|---|
| Pre-proposal | `preliminary` | yes | asks for a no vote |
| Proposed | `proposed` | yes | asks for a no vote |
| Approved/Permitted/Under construction | `approved` | yes | objects, asks for enforceable conditions |
| Expanding | `expansion` | yes | objects, asks for enforceable conditions |
| Operating | `operational` | yes | objects, asks for enforceable conditions |
| Suspended | `suspended` | only when included | welcomes the pause, asks that it not return on the same terms |
| Cancelled | `cancelled` | only when included | spoken of in the past, opposes any revival |

### Victories

The victories layer has no key into the project layer. A victory is attached to the project with the same name in the same state, else to the nearest project within half a mile. On 18 November 2026, 31 of 54 victories matched a project. All 54 appear in "Victories near you".

## Officials

The "Who decides" section comes from `extension/data/leaders/xx.js` (officials), `extension/data/photos/xx.js` (portraits) and `extension/states.js` (the registry).

Two origins:

- **Inherited from Datawriter**: 31 states, compiled in October 2026. Datawriter's notes say they came from official websites, meeting minutes and news coverage.
- **Researched for this fork**: November 2026, under the rules in [research/README.md](../research/README.md): government websites only, the page read is recorded, nothing is guessed. The raw results are in `research/state/` and `research/local/`.

Coverage by state is in [coverage.md](coverage.md), generated by `tools/coverage.mjs`.

### Dates on people

A person may carry `from` and `until` (YYYY-MM-DD). The panel shows someone only between those dates. An official elected on 3 November 2026 who has not taken office is listed under the roster as "Taking office …" and joins the roster on that day. The outgoing holder shows "in office until …".

### Shapes

`leaders/xx.js` exports `AS_OF`, `STATE`, `COUNTIES` and `MUNIS`.

- `STATE`: `{ leaders: [person], note, contact, contactNote, checked }`.
- `COUNTIES["Name County"]`: `{ seat, website, leadershipPage, governmentType, leaders: [person], bodies: [board], staff: [person], contact, confidence, note, sources, checked }`.
- `MUNIS["County|Town"]`: `{ municipality, type, website, bodies: [board], staff: [person], contact, confidence, note, sources, checked }`. `Town` is the tracker's place name. A place with no government of its own has `type: "unincorporated community"` and no bodies; the county decides.
- `person`: `{ name, title, party?, email?, url?, photo?, role?, from?, until?, succeeds? }`. `succeeds` names the outgoing holder when the two titles differ.
- `board`: `{ name, role: 'governing'|'planning'|'zoning'|'staff', url?, email?, form?, phone?, address?, members: [person] }`.
- `contact`: `{ email?, form?, phone?, address?, label? }`.
- `confidence`: anything but `"high"` makes the panel show "check the official website".

`states.js` has one record per state: name, postal code, demonym, whether counties have a zoning role, which city's electricity to compare against, population, teacher salary, pupils per teacher, spending per pupil, average farm size, grid CO₂ rate and year, the "who decides" tip, the directory link, the election note, and whether an officials file ships.

### Refreshing

```
node tools/make-worklists.mjs research/snapshot/<file>.json   # what the tracker holds, per state
# research: write research/state/<xx>.json and research/local/<xx>-<n>.json (see research/README.md)
node tools/build-leaders.mjs --check                          # validate
node tools/build-leaders.mjs                                  # merge into extension/data/leaders/
node tools/build-states.mjs                                   # registry, with each state's who-decides text
node tools/coverage.mjs research/snapshot/<file>.json         # docs/coverage.md
```

`build-leaders.mjs` prints a "to review by hand" list: sources and emails that are not on a `.gov` or `.us` address or the record's own site. Many towns publish on `.org` and `.com`, so these are checked, not refused.

### Portraits

`tools/build-photos.py` collects portraits after research. It reads the page a person's record cites and takes the image that page ties to the person's name: by alt text, by file name, or by the short block the image sits in. The image must show exactly one face. An image two names share is a placeholder and is dropped. The portrait is cropped to the face and shrunk to 80 px, as WebP.

It looks nowhere else. A page that draws its images with scripts, refuses scripted reading or is a PDF yields no portrait, and the person shows their initials. `research/photos/<xx>.json` records the page and the image address of every portrait collected this way, and how it matched (`alt`, `file`, `card` or `last`), so a wrong face can be traced and removed.

The match is by name, not by eye. Nobody has compared each face with the person. A wrong portrait is possible where a site labels an image wrongly. To remove one, delete its line from `extension/data/photos/<xx>.js` and its entry in `research/photos/<xx>.json`, then run `node tools/build-leaders.mjs`.

### Known gaps in this fork (November 2026)

- **Blocked sites.** Every county with an undecided project has been researched, but about one local record in ten has no names, because the government's site refuses scripted reading. Those are marked low confidence. See [coverage.md](coverage.md) and [research/STATUS.md](../research/STATUS.md).
- **Seats awaiting certified results.** Many winners of the 3 November 2026 election could not be recorded from an official source yet. [research/follow-up.md](../research/follow-up.md) lists each seat and the day it changes.
- **Inherited county and town records.** The county and municipal records that came from Datawriter have not been checked against the election. Only their state-level blocks were refreshed.
- **Officials are filed by place name, not by project.** The tracker's place is often a postal name. Where one name holds projects in different jurisdictions ("Midlothian" covers a site in Midlothian and one in Grand Prairie), the record follows the tracker's example project and its note says so. Read the note before writing.
- **Tips are English only**, as in Datawriter.
- **Portraits.** 4,344 of 14,799 people have one: 2,173 collected on 1 December 2026, the rest carried from Datawriter. At state level, 302 of 458. The rest sit on pages that draw images with scripts, refuse scripted reading, are PDFs, or do not tie an image to the name. Officials who take office in December and January are named on election pages, which carry no portraits.

## Gaps inherited from Datawriter (October 2026)

These notes came with the officials files at the fork point. They describe the states Datawriter had researched.

Research ran against a per-session web-search cap, so some batches worked from official websites only. Where a site blocked automated reading, the record is marked low confidence and the panel says so.

- **Pennsylvania:** the 76 townships and boroughs with projects are not yet researched; county and state officials are.
- **Sites that blocked reading:** Greensboro, Statesville, Matthews, Buffalo and Tonawanda boards; Holyoke's council (taken from search summaries); Nottingham, NH (CivicPlus outage; low confidence); Rhode Island's state sites (no portraits); Dundee Township, Ypsilanti Township and Kent County, MI; Mingo County, WV; Hinds and Madison counties, MS; Stanton, ND; Mount Vernon, AL; Hawesville, KY. Those records hold contact details but no names.
- **Rosters published only in agendas or PDFs:** St. Louis County and Kansas City planning and zoning bodies; Indianapolis, Memphis, Louisville, Nashville, Lexington, Auburn, Montgomery, Southaven, Davenport, Dubuque and others. Those bodies carry the office mailbox and no members.
- **Thin or missing:** Baltimore County, Charles County and Westmoreland County planning bodies; Brookhaven (Upton/Yaphank) boards; Montgomery County, MO (unreachable); Buchanan and Camden counties, MO; Delaware City (site did not resolve); Lewiston, Sanford and Wiscasset boards of appeals; Limestone, ME (bare list of names); Alaska's legislature and Mississippi's Senate leadership (bot checks or PDFs).
- **Contact forms instead of emails:** Franklin County, OH; Lake County, IN; Kalamazoo County; Scott and Pottawattamie counties, IA; Columbiana and Childersburg, AL; Louisville Metro. The panel offers the form, phone and address.
- **No email route at all:** three boards, in Monroe County (PA), Stokes County (NC) and Joplin (MO).
- **Portraits missing:** Stokes County and Mansfield Township (dead links); East Greenwich Township and New Florence (Google Sites refuses direct loads); Clinton County, IN (404); Sheridan, AR; one each for Oakland County, Cleveland County, Nodaway County, Carrollton, KY, and the Alabama, Indiana and West Virginia state pages. Georgia's economic development agency and New Hampshire's business agency sit on non-.gov domains, so those two commissioners have no portrait or email.
- **Comparison figures:** teacher salary and farm size are not filled for Iowa, Tennessee, West Virginia, Mississippi, North Dakota, Arkansas, South Dakota, Alaska and Hawaii, so those comparisons use the U.S. average.

Names that appeared only in search snippets were left out rather than guessed. Party labels appear only where a source states them.
