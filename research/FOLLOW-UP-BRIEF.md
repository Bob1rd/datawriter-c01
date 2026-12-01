# Brief for filling seats that await certified results

A general election was held on 3 November 2026. When the research files were written, many results were
not yet official, so the outgoing holder carries an `until` date and the winner was left out. Your job is
to add the winners, from official sources only. Accuracy matters more than coverage: a wrong name ends
up on a real letter.

## Read first

1. `research/README.md`: the binding rules (government websites only, never guess, record the page read,
   the `from`/`until` rules, `succeeds`).
2. `research/follow-up.md`: the first table lists every seat with no successor on file, by date.

## What to do, for each seat in your batch

Edit the existing research file in place. Change nothing else in it.

1. Read the official result: the county clerk, registrar or election board, or the state election
   authority. Use it only if it is certified, canvassed or marked official. Say in the record's `note`
   what you read and its date.
2. **The seat changes hands and the result is official:** add the winner right after the outgoing
   holder, with the same `title`, `from` set to the date the outgoing holder's `until` carries (or the
   correct date if you can cite the law or the body's own site for a different one, fixing both), and
   `url` set to the official results page. If the titles differ, add `"succeeds": "<outgoing name>"`.
3. **The holder was re-elected:** remove their `until`.
4. **The result is still unofficial, in a recount or runoff, or cannot be read:** change nothing for that
   seat and say so in `note`.
5. Update `checked` to today's date only on records you changed.

## Reading results

- Use web search only to find official pages. Then open and read them.
- If the fetch tool is refused, read pages with `curl -sSL --compressed -A "Mozilla/5.0"` through the
  shell. PDFs: `pdftotext`. Scanned PDFs: render the page to an image and read it.
- Results sites built by script usually load a data file. Clarity sites: `<base>/current_ver.txt`, then
  `<base>/<version>/json/en/summary.json`. Otherwise look in the page source for the JSON it requests.
- A page that needs a browser to draw itself can be opened with the pre-installed Playwright Chromium
  (`require('playwright')` works from any directory). Use it to read the page as a visitor would.
- **Do not try to get past a captcha, a bot check or a sign-in.** If a site refuses, look for the same
  result elsewhere on an official site: the canvass document, the board's own "newly elected" page, the
  agenda or minutes of the meeting where members are sworn in. If none can be read, leave the seat and
  list it in your report as needing a person with a browser.
- Never use news sites, Wikipedia or Ballotpedia as the source of a name. Never give a date from memory.
  Give full names only.

## Before you report

From the repository root:

```
node tools/build-leaders.mjs --check
node tools/verify-sources.mjs <the files you changed>
```

Fix what they report about your files. Edit only the files named in your task.

Report in under 250 words: seats filled (who replaces whom, and when), `until` dates removed for
re-elected holders, and seats still open with the reason for each.
