# Officials research: rules, file shapes and how to add a state

The panel's "Who decides" section is built from the files in this folder. `tools/build-leaders.mjs` merges
them into `extension/data/leaders/<xx>.js`. This page is the brief every researcher follows, human or not.

## The rules

1. **Government websites only.** A name, title, email, phone or address goes in only if you read it on the
   official website of that government body (the county's, city's or state agency's own site), or on the
   official site of the election authority (state board of elections, secretary of state, county clerk or
   registrar). Not news sites, not Wikipedia, not Ballotpedia, not a search-result snippet, not memory.
   Search engines are for finding the official page. The page itself must be opened and read.
2. **Never guess.** If the official page cannot be read (blocked, down, a scanned PDF), leave the names out,
   keep whatever contact details were read, set `confidence` to `"low"` and say why in `note`.
3. **Record where it came from.** Every person or board carries a `url`: the page that was read.
   Every record carries `sources`: all pages read for it.
4. **Emails only from the official page.** Where a person has no published address, give the board's or
   office's own mailbox, or its contact form. Never build an address from a pattern.
5. **Party labels only where the official source states them.**
6. **Every board needs at least a phone number and a mailing address**, in the board's or the record's `contact`.
7. **Portraits are not typed in.** Leave `photo` out. `tools/build-photos.py` collects them afterwards, and
   only from the page a person's record cites: it takes the image that page ties to the person's name
   (alt text, file name, or the block the image sits in), requires that it show exactly one face, and drops
   any image two names share. `research/photos/<xx>.json` records the page and image address of each one.

## Who holds the seat, and when (the November 3, 2026 election)

The roster must be right on the day a letter is written, so people carry dates.

- Someone in office today whose term ends: add `"until": "YYYY-MM-DD"` (the day their successor is sworn in).
- Someone elected or appointed who has not started: add `"from": "YYYY-MM-DD"` and the same `title`.
  Give the election authority's results page as `url`. Use certified or official results only.
  If the result is uncertified, in a recount or headed to a runoff, leave the winner out and say so in `note`.
- The start date comes from the state constitution, statute or the body's own site. Put the citation in `note`.
  Where a city publishes only the month, use the body's first regular meeting after the term expires and
  say in `note` that the day is an estimate.
- Give full names. A surname read from minutes is not a name: leave the person out and say so in `note`.
- If the incoming person's title differs from the outgoing holder's (a vice chair's seat passes to a plain
  commissioner), add `"succeeds": "<outgoing holder's name>"` to the incoming person.
- A re-elected incumbent needs no dates. If the seat was on the ballot and the official result could not be
  read, give the holder `until` and say so in `note`: the panel then says the term on file has ended, which is
  true whoever won.
- No date fields means "in office with no known end".

The panel shows a person only between `from` and `until`. So both the outgoing and the incoming holder are
kept, and the roster changes by itself on the right day.

## File shapes

One JSON file per batch. A later file for the same key replaces the earlier record.

### `research/state/<xx>.json`: state officials and the state's registry row

```json
{
  "state": "VA",
  "checked": "2026-11-18",
  "STATE": {
    "leaders": [
      { "name": "", "title": "Governor", "party": "D", "url": "https://…", "email": "", "role": "one short line: what this office decides about data centers", "from": "", "until": "" }
    ],
    "note": "",
    "contact": { "email": "", "form": "", "phone": "", "address": "", "label": "the office" },
    "contactNote": ""
  },
  "registry": {
    "tip": "In Virginia most zoning decisions are made by the county board of supervisors, or by the city or town council inside a city or town{here}. …",
    "countyLevel": true,
    "planningDecides": false,
    "directory": ["https://…", "Find county officials (name of the directory)"],
    "election": "",
    "tipSource": "https://… (statute or state planning office page)"
  },
  "sources": ["https://…"]
}
```

State leaders, in this order where the office exists: governor; lieutenant governor (or senate president);
each member of the utility regulator (public service or utility commission); head of the environment
agency; head of the economic development agency; chair of the siting board or council.

`registry.tip` is one or two plain sentences on who decides land use for a data center in this state.
`{here}` marks where the panel inserts the project's town. `countyLevel` is false only where counties have
no government (Connecticut, Rhode Island). `planningDecides` is true only where the planning and zoning
commission itself casts the binding vote. `election` is one sentence on when local boards next change.

### `research/local/<xx>-<batch>.json`: counties and municipalities

```json
{
  "state": "VA",
  "checked": "2026-11-18",
  "counties": {
    "Loudoun County": {
      "seat": "Leesburg",
      "website": "https://…",
      "leadershipPage": "https://…",
      "governmentType": "Board of Supervisors (9)",
      "leaders": [ { "name": "", "title": "Chair At-Large", "party": "", "email": "", "url": "https://…" } ],
      "bodies": [
        { "name": "Loudoun County Planning Commission", "role": "planning", "url": "https://…", "email": "", "form": "", "phone": "", "address": "",
          "members": [ { "name": "", "title": "Chair" } ] }
      ],
      "staff": [ { "name": "", "title": "Director of Planning and Zoning", "email": "", "url": "" } ],
      "contact": { "email": "", "form": "", "phone": "", "address": "", "label": "the Board of Supervisors office" },
      "confidence": "high",
      "note": "",
      "sources": ["https://…"]
    }
  },
  "munis": {
    "Loudoun County|Leesburg": {
      "municipality": "Town of Leesburg",
      "type": "town",
      "website": "https://…",
      "bodies": [
        { "name": "Leesburg Town Council", "role": "governing", "url": "", "email": "", "phone": "", "address": "", "members": [] },
        { "name": "Leesburg Planning Commission", "role": "planning", "members": [] },
        { "name": "Board of Zoning Appeals", "role": "zoning", "members": [] }
      ],
      "staff": [],
      "contact": {},
      "confidence": "high",
      "note": "",
      "sources": []
    }
  }
}
```

Keys:

- County key: the county's full official name, such as `"Loudoun County"`, `"Caddo Parish"`,
  `"North Slope Borough"`. A Virginia independent city is `"City of Petersburg"`.
- Municipality key: `"<county key>|<place>"`, where `<place>` is the tracker's place name exactly as the
  worklist spells it, so the panel can find it.
- `role` on a board is one of `governing`, `planning`, `zoning`, `staff`.
- `confidence` is `"high"` only when the roster was read on the official page this session.

The tracker's "place" is often a postal name, not a government. If the place is an unincorporated
community inside the county, write a municipality record with `"type": "unincorporated community"`, no
bodies, and a `note` saying the county decides. If the tracker's county is wrong for the address, say so in `note`.

## Worklists

`research/worklists/<xx>.json` lists each state's counties and places with tracker records, most undecided
projects first, with an example address and coordinates for each place. `bundledAs` names the county
record already shipped. Rebuild them with `node tools/make-worklists.mjs <snapshot.json>`.

## After research

```
node tools/build-leaders.mjs      # validates every file here, then rewrites extension/data/leaders/*.js
```

The build refuses a record with no `url` or `sources`, an email that is not a plain address, a date that
is not `YYYY-MM-DD`, or a key that does not match the shapes above.
