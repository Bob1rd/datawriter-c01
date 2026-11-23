# Brief for one batch of local research

You are researching local officials for a browser extension that helps residents write to the officials
who decide on data center projects. Accuracy matters more than coverage: a wrong name ends up on a real
letter.

A general election was held on 3 November 2026. What you remember about who holds office predates it.
Treat every name as unverified until you read it on an official page.

## Read first

1. `research/README.md`: the binding rules (government websites only, never guess, record the page read,
   the `from`/`until` date rules) and the JSON shape for `research/local/<xx>-<batch>.json`.
2. `research/worklists/<xx>.json`: each county with its tracker places, counts, and an example address
   with coordinates.
3. `research/state/<xx>.json`: the state's who-decides note (`registry.tip`), which says whether the
   county or the city zones.
4. `research/local/va-1.json` and `research/local/tx-1.json`: finished examples.

## Write

One file, `research/local/<xx>-<batch>.json`. A batch that spans two states writes one file per state.
Save as you go: after each county, rewrite the file as valid JSON holding everything done so far.

For each county in your batch, a `counties` record keyed by its official name ("Cook County",
"Caddo Parish"): seat, website, leadershipPage, governmentType, every member of the governing board with
title and district, published email, and `url` (the page read); the planning commission (role
"planning") and the zoning appeals board (role "zoning") where a roster is published; key staff (the
administrator or manager, the planning director); `contact` with the board's or clerk's email or form,
phone and mailing address; `confidence`; `sources`; and a short `note` on what the board can decide for
a data center in this state.

For each tracker place in those counties with at least one undecided project (`undecided` in the
worklist), a `munis` record keyed `"<county key>|<place exactly as the worklist spells it>"`:

- An incorporated city, town or village with its own zoning: the mayor and council (role "governing"),
  the planning commission and the zoning appeals board, with members, emails, contact and sources. For
  the largest cities the mayor and council plus the planning commission are enough.
- The tracker's place is often only a postal name. Use the example address and coordinates to decide
  which government the site is really in, and say what you decided in `note`. If the site is in a
  different city from the one named, record that city's officials and name it in `municipality`.
- An unincorporated community: `"type": "unincorporated community"`, no bodies, and a `note` saying
  which body decides.

## The election

For each seat that was on the 3 November 2026 ballot, read the official results (the state or county
election authority). Apply the `from`/`until` rules. If the result is unofficial, unreadable or headed
to a runoff, add no winner and say so in `note`.

## Method

- Use web search only to find official pages. Then open each page and read it.
- If the fetch tool is refused, read pages with `curl -sSL -A "Mozilla/5.0"` through the shell and strip
  the HTML. Roster PDFs can be read with `pdftotext`.
- If an official page cannot be read, leave the names out, keep the contact details you could read, set
  `confidence` to `"low"` and say why.
- Never use news sites, Wikipedia or Ballotpedia as the source of a name.
- Never build an email address from a pattern.
- Leave out a field you have no value for. Do not write empty strings.

## Before you report

From the repository root:

```
node tools/build-leaders.mjs --check
node tools/verify-sources.mjs research/local/<your file>.json
```

Fix what they report about your file. Write only your own file or files. Edit nothing else.

Report in under 200 words: per county, how many officials and bodies; which places are unincorporated;
seats that change hands; and what you could not verify.
