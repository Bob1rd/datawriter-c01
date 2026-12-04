# Research status and how to pick it up

Read this first in a new session.

## Where it stands

Updated 1 December 2026.

Of 1,045 undecided projects on the tracker: 100% have state officials, 93% county officials, 78% a
municipal record. The numbers by state are in `docs/coverage.md`. Every state on the tracker has been
researched or re-checked at state level since the 3 November 2026 election, and every county that holds
an undecided project has had a research pass (703 county and municipal records in `research/local/`).

## What is left

### 1. Records with no names

74 of the 703 local records are marked `"confidence": "low"`: the government's site refused scripted
reading, so the record holds contact details at most. They account for most of the gap between 93% and
100%. A person opening the page in a browser can finish each one in minutes. See section 3.

To research anything new: give a researcher `research/BATCH-BRIEF.md`, the state, an output file name
(`research/local/<xx>-<n>.json`, not one already used) and the county list. Then `sh tools/rebuild.sh`.

### 2. Seats awaiting certified results

`research/follow-up.md` lists every seat whose holder has an end date and no successor on file, soonest
first. A first pass on 1 December 2026 filled what could be read; `research/FOLLOW-UP-BRIEF.md` is the
brief it followed. What that pass could not settle, and why:

- **Not official yet on 1 December.** California local seats (counties certify by 3 December;
  statewide 11 December), Oregon (10 December), Illinois lieutenant governor (4 December), Kansas
  (canvassed 1 December, not yet posted), Utah counties, DuPage and Logan counties (Illinois), Texas
  counties that have posted only unofficial totals. Run the brief again on these after their dates.
- **Sites that refuse scripted reading. These need a person with a browser.**
  - State level: Michigan, New York, Ohio, Oklahoma, Tennessee, Wisconsin, Arizona, Nevada.
  - Cook County Clerk (11 seats), the Virginia Department of Elections (28 town and city seats),
    the Oklahoma State Election Board (18 seats), Los Angeles County (2), Brazoria, Reeves and Lubbock
    counties in Texas, and four Ohio counties.
- **No date exists yet.** Georgia's incoming governor: no official page gives an inauguration date, and
  it may be set by resolution in January. Connecticut's governor's vote is reported to the General
  Assembly in January. Tennessee's lieutenant governor and South Dakota's speaker are chosen in January.
- **Runoffs and recounts.** El Paso (12 December), Shreveport (12 December), Bryan (12 December),
  Phoenix (9 March 2027), Colleton County (recount).

Dates when the panel stops listing names for a board until its result is added:

- **7 December 2026**: Cook County (11 seats), DuPage (13), Logan (7), six Tulsa councilors, and ten
  seats in Santa Clara, San Mateo and Los Angeles counties.
- **1 to 12 January 2027**: most of the rest.

Cook County's settled seats rest on Chicago's canvass, which covers the city only: a district was
settled only where that canvass shows a single candidate. Check them against the county clerk's canvass.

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

- Write to FracTracker Alliance for consent (README, "FracTracker's terms"). This covers the website too: it is built and tested, not published (`docs/hosting.md`).
- Portraits: 2,173 were collected on 1 December 2026 by `tools/build-photos.py` (4,344 of 14,799 people now
  have one). They were matched by name, not compared by eye. Read through `research/photos/` for the `card`
  and `last` matches, or spot-check faces against the cited pages. Run the collector again after new research.
- Run `node tools/verify-sources.mjs` and read its "not found" list.

## Rules that were enforced at merge

- A name read by surname only was removed (Kern County).
- A date given from memory was removed (San Francisco).
- A name that differed from its cited page was corrected to the page (Harlingen).
- Winners were added only from official or certified results. Where a city's own page still said
  "unofficial" but the state's certified file agreed, the record is kept at medium confidence and says so
  (Cannon Falls).
