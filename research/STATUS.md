# Research status and how to pick it up

Written 30 November 2026. Read this first in a new session.

## Where it stands

Of 1,045 undecided projects on the tracker: 100% have state officials, 89% county officials, 74% a
municipal record. The numbers by state are in `docs/coverage.md`. Every state on the tracker has been
researched or re-checked at state level since the 3 November 2026 election.

## What is left

### 1. Counties not yet researched

Each holds one or two undecided projects. Some of these batches were cut off part-way; their files in
`research/local/` hold what was finished.

- **AK** (1): North Slope
- **AL** (3): Madison, Tuscaloosa, Shleby
- **GA** (8): Candler, Irwin, Effingham, Walton, Upson, McDuffie, Lowndes, Houston
- **IA** (2): Boone, Clinton
- **IL** (6): Effingham, Lake, Logan, Christian, Kane, Sangamon
- **IN** (2): Howard, White
- **KY** (1): Carroll
- **MI** (1): Calhoun
- **MO** (1): Callaway
- **MS** (1): Jefferson Davis
- **NC** (2): Lee, Yadkin
- **NE** (2): Lancaster, Buffalo
- **NJ** (2): Hunterdon, Atlantic
- **NM** (3): Doña Ana, Lea County, Chaves
- **TX** (10): Collin, Harris, Brazos, Hays, Lubbock, Johnson, Victoria, Bosque, Montgomery, Winkler
- **UT** (5): Iron, Tooele, Beaver, Carbon, Salt Lake

To run a batch: give a researcher `research/BATCH-BRIEF.md`, the state, an output file name
(`research/local/<xx>-<n>.json`, not one already used) and the county list. Then `sh tools/rebuild.sh`.

### 2. Seats awaiting certified results

`research/follow-up.md` lists every seat whose holder has an end date and no successor on file, soonest
first. Dates to watch:

- **7 December 2026**: Cook and DuPage county boards (Illinois) and six Tulsa city councilors. Their
  results sites refuse scripted reading. Until someone reads the certified results in a browser, the
  panel lists no names for these from that day.
- **3 December**: California counties certify. **4 December**: Illinois state board. **10 December**:
  Oregon. **11 December**: California statewide. **January**: Texas canvass.
- State seats still open: Michigan, New York, Ohio, Oklahoma, Kansas, Tennessee, California, Illinois
  (lieutenant governor). Georgia's incoming governor needs an inauguration date read on an official site.
  Wisconsin, Arizona, Nevada, Nebraska and Montana need a second look.

### 3. Sites that refuse scripted reading

Many government sites answer a script with HTTP 403. Those records are marked `"confidence": "low"` and
say why in their note. A person opening the page in a browser can finish them quickly. Find them with:

```
grep -l '"confidence": "low"' research/local/*.json
```

### 4. Inherited county and town records

The county and municipal records that came from Datawriter (October 2026, 31 states) have not been
checked against the election. Only their state-level blocks were refreshed.

### 5. Before release

- Write to FracTracker Alliance for consent (README, "FracTracker's terms").
- Portraits for officials researched in November 2026.
- Run `node tools/verify-sources.mjs` and read its "not found" list.

## Rules that were enforced at merge

- A name read by surname only was removed (Kern County).
- A date given from memory was removed (San Francisco).
- A name that differed from its cited page was corrected to the page (Harlingen).
- Winners were added only from official or certified results. Where a city's own page still said
  "unofficial" but the state's certified file agreed, the record is kept at medium confidence and says so
  (Cannon Falls).
