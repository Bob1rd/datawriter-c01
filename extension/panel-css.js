// Styles for the panel. They live inside a shadow root, so they never touch the host page's own styles.
//
// The palette is the tracker's: its navy (#025687), its link blue and its amber accent (#ffc857), and the
// stage colours are the marker colours of its map. The look is a workbench: square corners, ruled panels
// with labelled header bars, tabular figures. The body is a container, so the layout follows the width it
// actually has: one column in the drawer, two or three on a wide page, fewer again when the letter composer
// docks beside the results.
const DCF_CSS = `
:host {
  --brand: #025687;
  --brand-deep: #013f63;
  --brand-ink: #012b45;
  --link: #0270b0;
  --accent: #ffc857;
  --accent-deep: #e8a31a;
  --accent-ink: #3a2800;
  --ink: #191c1b;
  --muted: #55606b;
  --line: #c9d1d8;
  --line-strong: #8f9ba6;
  --card: #ffffff;
  --soft: #f1f4f6;
  --page: #e6ebef;
  --ok: #176b12;
  --ok-bg: #e2f8e0;
  --note-bg: #fdf2d3;
  --note-line: #e8a31a;
  --note-ink: #5c3f00;
  --bad: #b3261e;
  --focus: #e8a31a;
  --shadow: -1px 0 0 var(--line-strong), 0 8px 24px rgba(1, 43, 69, .18);
  --mono: ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace;
  all: initial;
  font-family: "Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif;
  color: var(--ink);
}
:host(.dark) {
  --brand: #025687;
  --brand-deep: #013f63;
  --brand-ink: #cfe6f5;
  --link: #7cc4f2;
  --ink: #e8eef2;
  --muted: #a3b4c0;
  --line: #2b4354;
  --line-strong: #4a6577;
  --card: #0f1c26;
  --soft: #152a38;
  --page: #0a151d;
  --ok: #8fe08a;
  --ok-bg: #12301a;
  --note-bg: #33290f;
  --note-line: #a8861f;
  --note-ink: #ffe39a;
  --bad: #ff8a80;
  --shadow: -1px 0 0 var(--line-strong), 0 8px 24px rgba(0, 0, 0, .5);
}
*, *::before, *::after { box-sizing: border-box; }
button, input, textarea, select { font: inherit; color: inherit; }
a { color: var(--link); }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
h3 { margin: 0; }

/* ---------- launcher ---------- */
/* Sits just under the tracker's dialogs (z-index 1200) so its help dialog stays clickable. */
.launch {
  position: fixed; right: 18px; bottom: 46px; z-index: 1150;
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 16px 10px 12px; border: 2px solid var(--brand-ink); border-radius: 3px;
  background: var(--accent); color: var(--accent-ink); font-size: 15px; font-weight: 750;
  box-shadow: 0 2px 8px rgba(1, 43, 69, .3); cursor: pointer;
}
.launch:hover { background: var(--accent-deep); }
.launch svg { width: 20px; height: 20px; flex: none; }
.launch[hidden] { display: none; }

/* ---------- drawer ---------- */
.drawer {
  position: fixed; top: 0; right: 0; z-index: 2147483001; overflow: hidden;
  width: min(500px, 100vw); height: 100vh; height: 100dvh;
  display: flex; flex-direction: column;
  background: var(--page); box-shadow: var(--shadow);
  transform: translateX(105%); transition: transform .22s ease;
  font-size: 14.5px; line-height: 1.45;
}
.drawer.open { transform: none; }
/* Full width: the title and the search share one bar, and the results spread into columns. */
/* Edge to edge by left and right, not by 100vw: a frame with a scrollbar gutter is narrower than 100vw,
   and the panel would run off its left side. */
.drawer.full {
  left: 0; width: auto; display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr);
}
.drawer.full .top { grid-area: 1 / 1; }
.drawer.full .search { grid-area: 1 / 2; }
.drawer.full .body { grid-area: 2 / 1 / 3 / 3; }
.top {
  display: flex; align-items: center; gap: 12px; padding: 12px 16px;
  background: var(--brand); color: #fff; flex: none;
}
.top svg { width: 28px; height: 28px; flex: none; }
.top .t { font-size: 17px; font-weight: 750; line-height: 1.15; }
.top .s { font-size: 12px; opacity: .85; }
.top .lang { margin-left: auto; padding: 4px 6px; border: 1px solid rgba(255, 255, 255, .5); border-radius: 3px; background: var(--brand-deep); color: #fff; font-size: 12.5px; }
.top .x, .ctop .x, .top .full-btn {
  width: 34px; height: 34px; border: 1px solid rgba(255, 255, 255, .45); border-radius: 3px;
  background: var(--brand-deep); color: #fff; font-size: 20px; line-height: 1; cursor: pointer;
}
.top .x, .ctop .x { margin-left: auto; }
.top .lang + .full-btn, .top .full-btn + .x, .top .lang + .x { margin-left: 0; }
.top .full-btn { font-size: 17px; }
.top .x:hover, .ctop .x:hover, .top .full-btn:hover { background: var(--brand-ink); }
.toast {
  position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 7; padding: 9px 12px; border-radius: 3px;
  background: var(--brand-ink); color: #fff; font-size: 13px; line-height: 1.35;
  opacity: 0; transform: translateY(8px); transition: opacity .18s ease, transform .18s ease; pointer-events: none;
}
:host(.dark) .toast { background: #000; }
.toast.show { opacity: 1; transform: none; }
.toast.err { background: #8c2b2b; }

.search { padding: 12px 16px 10px; border-bottom: 1px solid var(--line-strong); background: var(--soft); flex: none; }
.search label.lbl { display: block; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin-bottom: 5px; }
.search .row { display: flex; position: relative; }
.search input[type=text] {
  flex: 1; min-width: 0; padding: 9px 12px; font-size: 17px; font-weight: 650; line-height: 1.3;
  color: var(--ink); border: 1px solid var(--line-strong); border-right: 0; border-radius: 3px 0 0 3px; background: var(--card);
}
.search input[type=text]::placeholder { font-weight: 400; color: var(--muted); }
.search input[type=text]:focus { border-color: var(--brand); outline: none; box-shadow: inset 0 0 0 1px var(--brand); }
.btn-go {
  padding: 0 20px; border: 1px solid var(--accent-deep); border-radius: 0 3px 3px 0; background: var(--accent); color: var(--accent-ink);
  font-size: 15px; font-weight: 750; cursor: pointer;
}
.btn-go:hover { background: var(--accent-deep); }
.btn-go:disabled { opacity: .6; cursor: progress; }
.hint { min-height: 20px; margin-top: 6px; font-size: 13px; color: var(--muted); }
.hint.err { color: var(--bad); font-weight: 650; }
.toggle { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 13px; color: var(--muted); cursor: pointer; }
.toggle input { width: 16px; height: 16px; accent-color: var(--brand); }
.drawer.full .search {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px 16px; padding: 10px 16px;
  background: var(--brand); border-bottom: 0; color: #fff;
}
.drawer.full .top { padding-right: 8px; }
.drawer.full .top .lang { margin-left: 8px; }
.drawer.full .search label.lbl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.drawer.full .search .row { flex: 0 1 440px; min-width: 240px; }
.drawer.full .search input[type=text] { border-color: #fff; }
.drawer.full .search .hint { min-height: 0; margin: 0; color: #d5e8f4; }
.drawer.full .search .hint.err { color: #ffd0cc; }
.drawer.full .search .toggle { margin: 0 0 0 auto; color: #d5e8f4; order: 3; }
.drawer.full .search .me { order: 1; }
.drawer.full .search .hint { order: 2; }
.drawer.full .search .toggle input { accent-color: var(--accent); }
/* "Your details" beside the search: one record for every letter */
.me { margin-top: 8px; border: 1px solid var(--line-strong); border-radius: 3px; background: var(--card); color: var(--ink); }
.me summary { display: flex; align-items: center; gap: 7px; padding: 6px 10px; cursor: pointer; font-size: 13px; font-weight: 700; list-style: none; }
.me summary::-webkit-details-marker { display: none; }
.me summary svg { width: 16px; height: 16px; flex: none; }
.me summary::after { content: '▾'; margin-left: auto; font-size: 11px; opacity: .8; }
.me .me-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.me-form { display: grid; gap: 6px; padding: 8px 10px 10px; border-top: 1px solid var(--line); }
.me-h { font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.me-form input { width: 100%; padding: 7px 9px; border: 1px solid var(--line-strong); border-radius: 2px; background: var(--card); color: var(--ink); font-size: 14px; }
.me-form input:focus { outline: none; border-color: var(--brand); box-shadow: inset 0 0 0 1px var(--brand); }
.me-note, .me-homenote { font-size: 12px; line-height: 1.4; color: var(--muted); }
.me-homenote:empty { display: none; }
.drawer.full .search .me { position: relative; margin: 0; background: var(--brand-deep); border-color: rgba(255, 255, 255, .5); color: #fff; max-width: 260px; }
.drawer.full .search .me[open] { background: var(--brand-ink); }
.drawer.full .search .me-form {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 6; width: 320px;
  background: var(--card); color: var(--ink); border: 1px solid var(--line-strong); border-top: 3px solid var(--accent); border-radius: 3px;
  box-shadow: 0 8px 22px rgba(1, 43, 69, .28);
}
.sug {
  position: absolute; left: 0; right: 0; top: calc(100% + 2px); z-index: 6; margin: 0; padding: 2px; list-style: none;
  background: var(--card); color: var(--ink); border: 1px solid var(--line-strong); border-radius: 3px; box-shadow: 0 6px 16px rgba(1, 43, 69, .2);
  max-height: 260px; overflow-y: auto;
}
.sug li { display: flex; justify-content: space-between; gap: 10px; padding: 7px 10px; cursor: pointer; font-size: 14px; }
.sug li.on, .sug li:hover { background: var(--soft); box-shadow: inset 3px 0 0 var(--brand); }
.sug .nm { font-weight: 650; }
.sug .st { color: var(--muted); font-size: 12px; white-space: nowrap; }

.body {
  flex: 1; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 0 0 24px;
  background: var(--page); container: body / inline-size;
}

/* ---------- states ---------- */
/* the start of the panel's own page */
.state.start { max-width: 640px; margin: 6vh auto 0; padding: 28px 24px 26px; background: var(--card); border: 1px solid var(--line); border-top: 5px solid var(--brand); border-radius: 3px; color: var(--ink); }
.state.start h2 { margin: 0 0 10px; font-size: 30px; line-height: 1.12; letter-spacing: -.4px; }
.state.start p { margin: 0; font-size: 15.5px; line-height: 1.5; color: var(--muted); }
.state.start .promise { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13.5px; font-weight: 650; color: var(--ink); }
.examples { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 18px; }
.examples .ex-l { flex: 1 1 100%; font-size: 11.5px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.examples button { padding: 8px 14px; border: 1px solid var(--line-strong); border-radius: 3px; background: var(--card); color: var(--ink); font-size: 14px; font-weight: 700; cursor: pointer; }
.examples button:hover { border-color: var(--brand); box-shadow: inset 0 -3px 0 var(--accent); }
.state { padding: 36px 24px; text-align: center; color: var(--muted); }
.state.error { color: var(--ink); }
.state p { margin: 8px 0 0; }
.spinner {
  width: 34px; height: 34px; margin: 0 auto 12px; border-radius: 50%;
  border: 3px solid var(--line); border-top-color: var(--brand); animation: spin .8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.retry { margin-top: 12px; padding: 8px 16px; border-radius: 3px; border: 1px solid var(--brand); background: var(--card); color: var(--link); font-weight: 700; cursor: pointer; }

/* ---------- the project's header ---------- */
.hero {
  display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px 24px;
  padding: 12px 16px 12px 14px; background: var(--card);
  border-bottom: 1px solid var(--line); border-left: 6px solid var(--stage, var(--line-strong));
}
.hmain { min-width: 0; flex: 1 1 320px; }
h2 { margin: 6px 0 2px; font-size: 25px; line-height: 1.12; font-weight: 750; letter-spacing: -.3px; overflow-wrap: anywhere; }
.where { font-size: 14px; color: var(--muted); }
.dist { display: flex; align-items: baseline; gap: 8px; font-size: 13px; color: var(--muted); }
.dist .dnum { font-size: 24px; font-weight: 750; letter-spacing: -.3px; font-variant-numeric: tabular-nums; color: var(--brand); white-space: nowrap; }
:host(.dark) .dist .dnum { color: var(--link); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
.chip {
  display: inline-block; padding: 1px 8px; border-radius: 2px; font-size: 12px; font-weight: 700;
  background: var(--soft); border: 1px solid var(--line-strong); color: var(--ink);
}
/* Stage colours: the marker colours of the tracker's map, the same in chips, the header, the dots and the map. */
.ph-proposed { background: #fdf2d3; border-color: #eba519; color: #6b4700; }
.ph-preliminary { background: #fdf7e0; border-color: #d9b03a; color: #6b5300; }
.ph-approved { background: #e2f8e0; border-color: #21a81a; color: #176b12; }
.ph-expansion { background: #fbe9e1; border-color: #db8869; color: #7c3a20; }
.ph-operational { background: #e4ecfa; border-color: #6993db; color: #264a8c; }
.ph-suspended { background: #ececee; border-color: #77777a; color: #3b3b3e; }
.ph-cancelled { background: #fbe3e1; border-color: #d0342c; color: #8a1c16; }
:host(.dark) .chip[class*="ph-"] { filter: brightness(.92); }
.dot {
  display: inline-block; width: 11px; height: 11px; border-radius: 50%; margin-right: 6px; vertical-align: middle;
  background: var(--stage, #9e9e9e); border: 1.5px solid #111a28; flex: none;
}
:host(.dark) .dot { border-color: #dfe8ee; }

/* the bar that opens the letters: the people whose decision matters most */
.cta {
  position: sticky; top: 0; z-index: 3; margin: 0; padding: 8px 16px;
  background: var(--card); border-bottom: 2px solid var(--brand);
}
.cta[hidden] { display: none; }
.cta .row { display: flex; align-items: center; gap: 10px; }
.cta .faces { display: flex; flex: none; }
.cta .faces .av {
  width: 34px; height: 34px; border-radius: 3px; display: grid; place-items: center; overflow: hidden;
  background: var(--brand); color: #fff; font-weight: 750; font-size: 12px; border: 1px solid var(--card); margin-left: -6px;
}
.cta .faces .av:first-child { margin-left: 0; }
.cta .faces .av img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cta .faces .av.has-photo { background: var(--line); }
.cta .btn { flex: 1; padding: 9px 12px; font-size: 15px; }
.cta .sub { margin-top: 4px; font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cta .prog, .composer .prog { color: var(--ok); font-weight: 750; }

/* ---------- panels: every block is a ruled box with a labelled header bar ---------- */
.pic, section.numbers, section.dyk, section.blk, .stage, .victory, .gap, .kpis, .actions.maplinks {
  margin: 12px 12px 0; background: var(--card); border: 1px solid var(--line); border-radius: 3px;
}
section.numbers, section.dyk, section.blk { padding: 0 12px 12px; }
section.numbers h3, section.dyk h3, section.blk h3, .pic-h {
  margin: 0 -12px 10px; padding: 7px 12px 6px; background: var(--soft); border-bottom: 1px solid var(--line);
  box-shadow: inset 3px 0 0 var(--brand);
  font-size: 11.5px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--brand-ink);
}

/* the headline figures */
.kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; background: var(--line); overflow: hidden; }
.kpi:last-child:nth-child(odd) { grid-column: 1 / -1; }
.kpi { padding: 9px 12px 10px; background: var(--card); border-top: 3px solid var(--kc, var(--brand)); min-width: 0; }
.kpi.power { --kc: #eba519; }
.kpi.carbon { --kc: #5a6772; }
.kpi.land { --kc: #21a81a; }
.kpi.cost { --kc: #d0342c; }
.kpi.building { --kc: #6993db; }
.kk { font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.kv { margin: 2px 0 3px; font-size: 23px; font-weight: 750; line-height: 1.1; letter-spacing: -.3px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.kv .unit { margin-left: 5px; font-size: 12.5px; font-weight: 650; letter-spacing: 0; color: var(--muted); }
.ks { font-size: 12.5px; line-height: 1.35; color: var(--muted); }

/* ---------- the workbench: columns when there is room ---------- */
.bench { display: flex; flex-direction: column; }
.col { display: contents; }
.bench .pic { order: 1; }
.bench .stage { order: 2; }
.bench section.numbers { order: 3; }
.bench section.dyk { order: 4; }
.bench section.action { order: 5; }
.bench section.rules-blk { order: 6; }
.bench section.who { order: 7; }
.bench section.blk, .bench .actions.maplinks { order: 8; }
.bench section.near-blk { order: 9; }
.bench section.wins { order: 10; }
@container body (min-width: 900px) {
  .bench { display: grid; align-items: start; gap: 0 12px; padding: 0 12px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-areas: "site act" "impact act"; }
  .col { display: block; min-width: 0; }
  .col-site { grid-area: site; }
  .col-impact { grid-area: impact; }
  .col-act { grid-area: act; }
  .col > * { margin-left: 0; margin-right: 0; }
  .hero, .cta { padding-left: 24px; padding-right: 24px; }
  .hero { padding-left: 18px; }
  .kpis, .victory, .gap { margin-left: 12px; margin-right: 12px; }
  .kpis { grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); }
  .kpi:last-child:nth-child(odd) { grid-column: auto; }
  h2 { font-size: 30px; }
  .dist { flex-direction: column; align-items: flex-end; gap: 0; text-align: right; }
  .dist .dnum { font-size: 30px; }
  .foot { margin-left: 24px; margin-right: 24px; }
}
@container body (min-width: 1320px) {
  .bench { grid-template-columns: minmax(0, .95fr) minmax(0, 1.1fr) minmax(0, 1fr); grid-template-areas: "site impact act"; }
}

/* ---------- stage ---------- */
.stage { padding: 10px 12px; border-left: 6px solid var(--stage); background: var(--stage-bg); color: var(--stage-ink); }
:host(.dark) .stage { background: color-mix(in srgb, var(--stage) 16%, var(--card)); color: var(--ink); }
.stage .st-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14.5px; }
.stage .win { margin-left: auto; padding: 1px 8px; border-radius: 2px; font-size: 11.5px; font-weight: 750; background: #111a28; color: #fff; }
.stage .st-short { margin-top: 4px; font-weight: 700; }
.stage .st-note { margin-top: 3px; font-size: 13px; line-height: 1.4; }
.stage .legend { margin-top: 8px; font-size: 13px; }
.stage .legend summary { cursor: pointer; font-weight: 700; }
.stage .legend ul { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 2px; }
.stage .legend li { display: flex; align-items: center; gap: 6px; padding: 2px 6px; border-radius: 2px; }
.stage .legend li.cur { background: rgba(255, 255, 255, .6); }
:host(.dark) .stage .legend li.cur { background: rgba(255, 255, 255, .12); }
.stage .legend .lw { margin-left: auto; font-size: 12px; font-weight: 650; opacity: .85; }
.stage .legend .fine { color: inherit; opacity: .9; }
.gap { padding: 10px 12px; background: var(--note-bg); border-color: var(--note-line); color: var(--note-ink); font-size: 13.5px; line-height: 1.45; }

/* ---------- the site view: a map that zooms in on the project ---------- */
.pic { overflow: hidden; }
.pic-h { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0; }
.pic-h h3 { font: inherit; letter-spacing: inherit; }
.coords { font-family: var(--mono); font-size: 11.5px; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--muted); }
.frame { position: relative; min-height: 120px; background: #d9e2e6; }
.frame .loading { position: absolute; inset: 0; display: grid; place-items: center; color: #3d4b56; font-size: 13px; }
/* Height follows the width (16:11) up to 440px. Padding does it, so a capped height never narrows the map. */
.zm-view { position: relative; width: 100%; height: 0; padding-bottom: min(68.75%, 440px); overflow: hidden; background: #d9e2e6; cursor: grab; touch-action: none; user-select: none; }
.zm-view.dragging { cursor: grabbing; }
.zm-tiles { position: absolute; inset: 0; }
.zm-l { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
.zm-l img { position: absolute; width: 256px; height: 256px; max-width: none; opacity: 0; transition: opacity .18s linear; }
.zm-l img.in { opacity: 1; }
.zm-over { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: hidden; }
.zm-dot { pointer-events: auto; cursor: pointer; }
.zm-dot:hover, .zm-dot:focus-visible { stroke: #fff; stroke-width: 2.5; outline: none; }
.zm-site { stroke: #111a28; stroke-width: 3; filter: drop-shadow(0 0 2px rgba(255, 255, 255, .9)); }
.zm-cross { stroke: #111a28; stroke-width: 2.5; stroke-linecap: square; filter: drop-shadow(0 0 1.5px #fff); }
.zm-area { fill: rgba(255, 200, 87, .16); stroke: #ffc857; stroke-width: 2.5; stroke-dasharray: 9 5; filter: drop-shadow(0 0 1px #111a28); }
.zm-alabel { font-size: 12px; font-weight: 750; fill: #fff; paint-order: stroke; stroke: #111a28; stroke-width: 3.5px; stroke-linejoin: round; }
.zm-trip { stroke: #025687; stroke-width: 2.5; stroke-dasharray: 8 6; stroke-linecap: round; filter: drop-shadow(0 0 1px #fff); }
.zm-origin { fill: #025687; stroke: #fff; stroke-width: 2; }
.zm-olabel { font-size: 12px; font-weight: 750; fill: #012b45; paint-order: stroke; stroke: #fff; stroke-width: 3.5px; stroke-linejoin: round; }
.zm-ctl { position: absolute; right: 8px; top: 8px; display: grid; gap: 1px; background: #111a28; border: 1px solid #111a28; border-radius: 3px; overflow: hidden; }
.zm-ctl button { width: 30px; height: 30px; border: 0; background: #fff; color: #111a28; font-size: 19px; font-weight: 700; line-height: 1; cursor: pointer; }
.zm-ctl button:hover { background: var(--accent); }
.zm-layer { position: absolute; left: 8px; top: 8px; display: flex; border: 1px solid #111a28; border-radius: 3px; overflow: hidden; }
.zm-layer button { padding: 4px 9px; border: 0; background: #fff; color: #111a28; font-size: 12px; font-weight: 700; cursor: pointer; }
.zm-layer button + button { border-left: 1px solid #111a28; }
.zm-layer button[aria-pressed=true] { background: #025687; color: #fff; }
.zm-scale {
  position: absolute; left: 8px; bottom: 8px; min-width: 24px; height: 16px; padding: 0 4px; overflow: hidden;
  border: 2px solid #111a28; border-top: 0; background: rgba(255, 255, 255, .78); color: #111a28;
  font-family: var(--mono); font-size: 10.5px; font-weight: 700; line-height: 14px; white-space: nowrap;
}
.zm-ladder { display: flex; border-top: 1px solid var(--line-strong); background: var(--soft); }
.zm-ladder button {
  flex: 1 1 0; min-width: 0; padding: 7px 6px; border: 0; border-right: 1px solid var(--line); background: none;
  font-size: 12.5px; font-weight: 700; color: var(--muted); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.zm-ladder button:hover { background: var(--card); color: var(--ink); }
.zm-ladder button[aria-pressed=true] { background: var(--brand); color: #fff; }
.zm-ladder .zm-replay { flex: 0 0 auto; padding: 7px 12px; border-right: 0; color: var(--link); }
.zm-ladder .zm-replay::before { content: '▶ '; font-size: 10px; }
.cap { display: flex; flex-wrap: wrap; gap: 3px 14px; margin: 0; padding: 7px 12px 8px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted); }
.cap .key { display: inline-flex; align-items: center; gap: 5px; }
.cap .key i { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid #111a28; flex: none; }
.cap .k-other { background: #6993db; }
.cap .k-area { background: rgba(255, 200, 87, .3); border: 2px dashed #e8a31a; }
.cap .k-zip { border-radius: 0; background: #025687; border-color: #fff; outline: 1px solid #025687; }
.cap .cap-line { flex: 1 1 100%; }

/* ---------- by the numbers ---------- */
.fig {
  --fc: #8a5a00;
  display: flex; gap: 12px; margin-top: 10px; padding: 10px 12px 12px;
  border-radius: 2px; background: var(--card); border: 1px solid var(--line); border-left: 4px solid var(--fc);
}
section.numbers h3 + .fig { margin-top: 0; }
.fig.land { --fc: #176b12; }
.fig.building { --fc: #264a8c; }
.fig.cost { --fc: #a3271f; }
.fig.carbon { --fc: #4e5d6c; }
:host(.dark) .fig { --fc: #ffc857; }
:host(.dark) .fig.land { --fc: #8fe08a; }
:host(.dark) .fig.building { --fc: #8fb3ee; }
:host(.dark) .fig.cost { --fc: #ff9b8f; }
:host(.dark) .fig.carbon { --fc: #aab8c6; }
.fig .ico { width: 22px; height: 22px; flex: none; margin-top: 2px; display: grid; place-items: center; color: var(--fc); }
.fig .ico svg { width: 22px; height: 22px; }
.fbody { flex: 1; min-width: 0; }
.fk { font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.big {
  margin: 2px 0 6px; color: var(--fc); font-size: 29px; font-weight: 750; line-height: 1.05;
  letter-spacing: -.5px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
}
.big .unit { margin-left: 6px; font-size: 14px; font-weight: 650; letter-spacing: 0; opacity: .85; }
ul.ana { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
ul.ana li { font-size: 14px; line-height: 1.4; }
ul.ana b { color: var(--fc); font-weight: 750; }
.meter { position: relative; height: 14px; margin-top: 10px; overflow: hidden; border: 1px solid var(--fc); background: color-mix(in srgb, var(--fc) 10%, transparent); }
.meter span { display: block; width: 0; height: 100%; background: var(--fc); transition: width 1.1s cubic-bezier(.2, .8, .2, 1); }
.meter em { position: absolute; right: 6px; top: 0; font-size: 10px; line-height: 12px; font-weight: 750; font-style: normal; color: var(--card); }
.mcap { margin-top: 4px; font-size: 12px; font-weight: 700; color: var(--fc); }
.fnote { margin-top: 8px; font-size: 12px; color: var(--muted); }
/* "could instead…" comparisons inside a figure card */
.alt { margin-top: 10px; padding: 8px 10px 9px; background: var(--soft); border-top: 1px dashed var(--line-strong); }
.alt-h { margin-bottom: 5px; font-size: 12px; font-weight: 750; color: var(--fc); }
.alt ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.alt li { font-size: 13.5px; line-height: 1.4; }
.alt li b { color: var(--fc); font-weight: 750; }
.alt.fresh li { animation: pop .35s ease both; }
.alt.fresh li + li { animation-delay: .06s; }
@keyframes pop { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
.shuffle { margin-top: 7px; padding: 0; cursor: pointer; border: 0; background: none; color: var(--fc); font-size: 12.5px; font-weight: 700; text-decoration: underline; }
.missing { margin-top: 10px; font-size: 12.5px; color: var(--muted); }
section.dyk p { margin: 0; font-size: 14px; line-height: 1.45; }
section.dyk .shuffle { color: var(--link); }
.tag { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 2px; font-size: 10.5px; font-weight: 750; vertical-align: middle; letter-spacing: .04em; border: 1px solid currentColor; }
.ks .tag { margin-left: 0; }
.tag.rep { background: var(--ok-bg); color: var(--ok); }
.tag.est { background: var(--note-bg); color: var(--note-ink); }

.summary { margin: 10px 0 0; font-size: 14.5px; }
dl.facts { display: grid; grid-template-columns: minmax(110px, 38%) 1fr; margin: 0; font-size: 13.5px; }
dl.facts dt, dl.facts dd { margin: 0; padding: 5px 0; border-top: 1px solid var(--line); }
dl.facts dt:first-of-type, dl.facts dt:first-of-type + dd { border-top: 0; padding-top: 0; }
dl.facts dt { color: var(--muted); padding-right: 12px; }
dl.facts dd { font-weight: 600; overflow-wrap: anywhere; }

/* ---------- who decides ---------- */
.gov { font-size: 13.5px; color: var(--muted); margin-bottom: 8px; }
.leaders { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.leaders li { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 2px; background: var(--card); border: 1px solid var(--line); }
.leaders .av {
  width: 40px; height: 40px; border-radius: 3px; flex: none; display: grid; place-items: center; overflow: hidden;
  background: var(--brand); color: #fff; font-weight: 750; font-size: 13px;
}
.leaders .av img { width: 100%; height: 100%; object-fit: cover; display: block; }
.leaders .av.has-photo { background: var(--line); }
.leaders li.sm { padding: 5px 8px; }
.leaders li.sm .av { width: 32px; height: 32px; font-size: 11.5px; }
.leaders .who { min-width: 0; flex: 1; }
.leaders .nm { font-weight: 700; }
.leaders .nm a { color: inherit; text-decoration: none; border-bottom: 1px dotted var(--muted); }
.leaders .ti { font-size: 12.5px; color: var(--muted); }
.leaders .ti i { font-style: italic; }
.leaders.staff { margin-top: 6px; }
.bcontact, .altc { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12.5px; color: var(--muted); padding: 2px 10px 6px; }
.altc { padding: 6px 0 0; }
.altc .lbl { font-weight: 700; }
.bcontact a, .altc a { color: var(--link); text-decoration: none; font-weight: 650; }
.write.alt { opacity: .85; }

/* the people whose vote matters most */
.leaders li.star { border-color: var(--brand); box-shadow: inset 3px 0 0 var(--accent-deep); }
.leaders li .why { display: block; margin-top: 2px; font-size: 12px; font-weight: 700; color: var(--link); }
.starbox { margin: 8px 0 4px; padding: 8px 10px 10px; border-radius: 2px; border: 1px solid var(--brand); border-top: 3px solid var(--accent-deep); background: var(--soft); }
.starbox .sh { font-size: 13.5px; font-weight: 750; margin-bottom: 6px; }
.starbox ol.start { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.starbox ol.start li { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 2px; background: var(--card); border: 1px solid var(--line); }
.starbox ol.start li .why { display: none; }

/* write buttons */
.leaders li .write {
  flex: none; width: 32px; height: 32px; border-radius: 3px; border: 1px solid var(--accent-deep); background: var(--accent);
  color: var(--accent-ink); cursor: pointer; margin: 0 0 0 4px; align-self: center;
  display: inline-flex; align-items: center; justify-content: center; padding: 0; line-height: 1;
}
.leaders li .write svg { width: 17px; height: 17px; }
.leaders li .party { align-self: center; margin-top: 0; margin-bottom: 0; }
.leaders li .write:hover { background: var(--accent-deep); }
.writeall { margin: 8px 0 4px; }
.writeall .btn { width: 100%; }
.leaders li.sent { opacity: .78; }
.leaders li .sentmark, .composer .sentmark { flex: none; color: var(--ok); font-weight: 800; font-size: 13px; }

.tier { margin-top: 12px; padding: 10px 0 0; border-top: 2px solid var(--line-strong); }
.tier .th { margin-bottom: 6px; }
.tier .tk { font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.tier .tt { font-size: 15px; font-weight: 750; }
.tier .ts { font-size: 12.5px; color: var(--muted); }
details.board { margin-top: 6px; border-radius: 2px; border: 1px solid var(--line); background: var(--soft); }
details.board summary { display: flex; align-items: center; gap: 8px; padding: 7px 10px; cursor: pointer; font-size: 13.5px; font-weight: 650; list-style: none; }
details.board summary::-webkit-details-marker { display: none; }
details.board summary::after { content: '▸'; margin-left: auto; color: var(--muted); transition: transform .15s; }
details.board[open] summary::after { transform: rotate(90deg); }
details.board .cnt { padding: 0 6px; border-radius: 2px; background: var(--line); font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
details.board .blink { font-size: 12px; }
details.board > ul { padding: 0 6px 6px; }
.party { margin-left: auto; padding: 1px 7px; border-radius: 2px; font-size: 12px; font-weight: 750; border: 1px solid currentColor; }
.party.D { background: #dbe7fb; color: #0d47a1; }
.party.R { background: #fbdcdc; color: #b71c1c; }
.party.I { background: #e8e8e8; color: #444; }
.links { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 8px; font-size: 13.5px; }
.fine { margin-top: 8px; font-size: 12.5px; color: var(--muted); }
.warn, .need { margin-top: 8px; padding: 7px 10px; border-radius: 2px; border-left: 4px solid var(--note-line); background: var(--note-bg); color: var(--note-ink); font-size: 12.5px; }
.need { font-size: 13px; font-weight: 650; }
.need.long { margin-bottom: 8px; }
.incoming { margin: 6px 0 0 4px; }
.rnote { margin-top: 8px; font-size: 12.5px; color: var(--muted); }
.rnote summary { cursor: pointer; font-weight: 700; }
.until { font-size: 12px; color: var(--muted); white-space: nowrap; }

ul.plain { margin: 0; padding-left: 18px; font-size: 13.5px; }
ul.plain li { margin-bottom: 5px; }
.co { display: flex; flex-wrap: wrap; gap: 6px; }
.co .chip { font-weight: 550; }
.co .chip b { font-weight: 750; }
.src { font-size: 13px; overflow-wrap: anywhere; }
.src .d { color: var(--muted); font-size: 12px; }
.more { margin-top: 6px; border: 0; background: none; color: var(--link); font-weight: 700; cursor: pointer; padding: 0; }

/* ---------- buttons ---------- */
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 12px 0; }
.actions.maplinks { padding: 10px 12px; }
.btn {
  flex: 1 1 auto; display: inline-flex; justify-content: center; align-items: center; gap: 6px;
  padding: 8px 14px; border-radius: 3px; border: 1px solid var(--brand);
  color: var(--link); text-decoration: none; font-weight: 700; font-size: 14px; background: var(--card); cursor: pointer;
}
.btn:hover { background: var(--soft); }
.btn.primary { background: var(--brand); border-color: var(--brand-deep); color: #fff; }
.btn.primary:hover { background: var(--brand-deep); }
/* Amber is kept for the act of writing: the bar under the title, "write to all", and the send buttons. */
.cta .btn.primary, .writeall .btn, .composer .send .btn.primary, .action .btn.primary {
  background: var(--accent); border-color: var(--accent-deep); color: var(--accent-ink); font-weight: 750;
}
.cta .btn.primary:hover, .writeall .btn:hover, .composer .send .btn.primary:hover, .action .btn.primary:hover { background: var(--accent-deep); }

ol.near { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
ol.near li { min-width: 0; }
ol.near button {
  width: 100%; display: flex; align-items: center; gap: 10px; text-align: left;
  padding: 7px 10px; border-radius: 2px; border: 1px solid var(--line); background: var(--card); cursor: pointer;
}
ol.near button:hover { border-color: var(--brand); }
ol.near button[aria-current=true] { border-color: var(--brand); background: var(--soft); box-shadow: inset 3px 0 0 var(--brand); }
ol.near .mi { flex: none; width: 62px; font-weight: 750; font-variant-numeric: tabular-nums; }
ol.near .nn { flex: 1; min-width: 0; }
ol.near .nn div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
ol.near .sub { font-size: 12.5px; color: var(--muted); }

.foot { margin: 18px 16px 0; padding-top: 10px; border-top: 1px solid var(--line-strong); font-size: 12px; color: var(--muted); line-height: 1.5; }
.foot button { border: 0; background: none; padding: 0; color: var(--link); font-size: 12px; font-weight: 700; cursor: pointer; }

/* While a decision is still ahead, the Start-here box and its people carry the amber of a proposed project. */
.body[data-win=high] .starbox { border-color: #eba519; border-top-color: #eba519; background: #fdf2d3; color: #3a2800; }
.body[data-win=high] .leaders li.star { border-color: #eba519; }
:host(.dark) .body[data-win=high] .starbox { background: #33290f; color: var(--ink); }

/* ---------- local action, local rules, victories: the parts worth celebrating ---------- */
/* Gold on the tracker's deepest navy is kept for these three blocks and nothing else, so a win reads as a
   win at a glance: a medal, a count, a banner. */
section.action h3, section.wins h3 { display: flex; align-items: center; gap: 7px; }
section.action h3 svg, section.wins h3 svg { width: 15px; height: 15px; flex: none; }
section.action.live { border: 2px solid var(--accent-deep); }
section.action.live h3 { margin: 0 -12px 12px; background: var(--accent); border-bottom-color: var(--accent-deep); box-shadow: none; color: var(--accent-ink); }
.a-lead { margin-bottom: 8px; font-size: 18px; font-weight: 800; line-height: 1.2; letter-spacing: -.2px; }
.action .chips { margin-bottom: 2px; }
.action .summary { margin: 8px 0 0; }
.action .actions { margin: 12px 0 0; gap: 8px; }
.action .btn svg { width: 18px; height: 18px; flex: none; }
.action .btn.petition { flex: 1 1 100%; padding: 12px 14px; border: 2px solid var(--accent-ink); font-size: 16.5px; box-shadow: 0 3px 0 var(--accent-ink); }
.action .btn.petition:active { transform: translateY(2px); box-shadow: 0 1px 0 var(--accent-ink); }
.action .btn.group { justify-content: flex-start; border-color: var(--line-strong); color: var(--ink); }
.action .btn.group svg { color: var(--brand); }
:host(.dark) .action .btn.group svg { color: var(--link); }
.chip.act { background: var(--note-bg); border-color: var(--note-line); color: var(--note-ink); font-size: 12.5px; padding: 2px 9px; }
.chip.won, .wonmark { color: var(--accent-deep); }
.chip.won { background: #012b45; border-color: #012b45; color: var(--accent); }

/* a victory on this project: the banner */
.victory {
  position: relative; display: flex; align-items: flex-start; gap: 16px; overflow: hidden;
  padding: 16px 18px; border: 0; border-top: 5px solid var(--accent); background: #012b45; color: #fff;
}
.victory::before {
  content: ''; position: absolute; left: -76px; top: -76px; width: 240px; height: 240px; border-radius: 50%; pointer-events: none;
  background: repeating-conic-gradient(from 0deg, rgba(255, 200, 87, .17) 0 9deg, transparent 9deg 18deg);
}
.v-badge {
  position: relative; flex: none; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center;
  background: var(--accent); color: #012b45; box-shadow: 0 0 0 3px #012b45, 0 0 0 6px var(--accent);
  animation: v-pop .55s cubic-bezier(.2, 1.5, .4, 1) both;
}
.v-badge svg { width: 32px; height: 32px; }
@keyframes v-pop { from { transform: scale(.3) rotate(-30deg); opacity: 0; } to { transform: none; opacity: 1; } }
.v-body { position: relative; flex: 1; min-width: 0; }
.v-eyebrow { font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .1em; color: var(--accent); }
.victory .vh { margin-top: 2px; font-size: 26px; font-weight: 800; line-height: 1.1; letter-spacing: -.3px; }
.victory .vk { display: inline-block; margin-top: 7px; padding: 2px 9px; border: 1px solid var(--accent); border-radius: 2px; color: var(--accent); font-size: 13px; font-weight: 700; }
.victory p { margin: 9px 0 0; font-size: 14.5px; line-height: 1.45; }
.victory .links a { color: #a9d8f8; font-weight: 650; }
.victory .fine { color: #b9cfde; }

/* victories near you: a count, then a medal for each */
section.wins { border: 2px solid #012b45; }
section.wins h3 { margin-bottom: 0; background: #012b45; border-bottom: 0; box-shadow: none; color: var(--accent); }
.w-score { display: flex; align-items: center; gap: 12px; margin: 0 -12px 10px; padding: 4px 12px 12px; background: #012b45; color: #fff; }
.w-n { font-size: 46px; font-weight: 800; line-height: 1; letter-spacing: -1px; color: var(--accent); font-variant-numeric: tabular-nums; }
.w-l { font-size: 14.5px; font-weight: 650; line-height: 1.3; }
ol.winlist { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.wins .win { display: flex; align-items: flex-start; gap: 10px; padding: 9px 10px; border: 1px solid var(--line); border-left: 4px solid var(--accent-deep); border-radius: 2px; background: var(--card); }
.medal { flex: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #012b45; border: 2px solid #012b45; }
.medal svg { width: 16px; height: 16px; }
.wins .nn { flex: 1; min-width: 0; }
.w-name { font-size: 15px; font-weight: 750; line-height: 1.25; }
.wins .win .mi { font-weight: 750; font-variant-numeric: tabular-nums; color: var(--ink); }
.wins .win .sub { margin-top: 2px; font-size: 13px; color: var(--muted); }
.w-kind { display: inline-block; margin-top: 5px; padding: 1px 8px; border-radius: 2px; background: #012b45; color: var(--accent); font-size: 12px; font-weight: 700; }
.wins .win .links { margin-top: 5px; align-items: center; }
.wins .win .more { margin-top: 0; }

/* local rules: a moratorium or ban in effect carries a shield */
ul.rules { list-style: none; margin: 0; padding: 0; }
.rule { padding: 8px 0; border-top: 1px solid var(--line); font-size: 14px; }
.rule:first-child { border-top: 0; padding-top: 0; }
.rule.rule-active { margin: 0 0 6px; padding: 9px 10px; border: 1px solid var(--line); border-left: 4px solid var(--accent-deep); border-radius: 2px; background: var(--soft); }
.rule.rule-active + .rule { border-top: 0; }
.rule .shield { display: inline-grid; place-items: center; width: 22px; height: 22px; margin-right: 6px; vertical-align: -5px; border-radius: 50%; background: #012b45; color: var(--accent); }
.rule .shield svg { width: 14px; height: 14px; }
.rule .lvl { font-size: 12.5px; color: var(--muted); }
.rule .sub { font-size: 13px; color: var(--muted); margin-top: 2px; }
.rule .links { margin-top: 4px; }
.chip.rs-active { background: #012b45; border-color: #012b45; color: var(--accent); }
.chip.rs-pending { background: var(--note-bg); border-color: var(--note-line); color: var(--note-ink); }

/* ---------- the letter composer ---------- */
.composer { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; background: var(--soft); }
.composer[hidden] { display: none; }
/* On a wide page the composer docks at the right and the results stay beside it, figures in view. */
.drawer.full .composer { left: auto; width: min(660px, 48vw); border-left: 2px solid var(--brand-ink); box-shadow: -10px 0 28px rgba(1, 43, 69, .22); }
.drawer.full.composing .body { margin-right: min(660px, 48vw); }
.composer .ctop { display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: var(--brand); color: #fff; flex: none; }
.composer .ctop .t { font-size: 17px; font-weight: 750; }
.composer .ctop .s { font-size: 12.5px; opacity: .85; }
.composer .cbody { flex: 1; overflow-y: auto; padding: 12px 16px 24px; }
details.you { border: 1px solid var(--line-strong); border-radius: 2px; background: var(--card); padding: 8px 12px; margin-bottom: 10px; }
details.you summary { cursor: pointer; font-weight: 700; font-size: 13.5px; }
details.you .yn { font-weight: 500; color: var(--muted); }
details.you .yf { display: grid; gap: 6px; margin-top: 8px; }
details.you .yf .lbl { font-size: 11.5px; line-height: 1.4; color: var(--muted); }
details.you input, input.personal { padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: 2px; background: var(--card); font-size: 14px; }
input.personal { width: 100%; margin-bottom: 8px; font-size: 13.5px; }
input.personal::placeholder { color: var(--muted); }
.sliders { display: grid; gap: 12px; margin-bottom: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 2px; background: var(--card); }
.drawer.full .sliders { grid-template-columns: 1fr 1fr; column-gap: 28px; }
.slide .sl { display: block; font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.slide input[type=range] { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 24px; margin: 2px 0 0; padding: 0; background: none; cursor: pointer; }
.slide input[type=range]::-webkit-slider-runnable-track { height: 4px; background: var(--line-strong); }
.slide input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 20px; margin-top: -8px; border: 1px solid var(--brand-ink); border-radius: 2px; background: var(--accent); }
.slide input[type=range]:focus-visible { outline: none; }
.slide input[type=range]:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px var(--focus); }
.slide .stops { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
.slide .stop { padding: 2px 0; border: 0; background: none; font-size: 12.5px; font-weight: 600; color: var(--muted); text-align: center; cursor: pointer; }
.slide .stop:first-child { text-align: left; }
.slide .stop:last-child { text-align: right; }
.slide .stop.on { color: var(--ink); font-weight: 750; }
.slide .sv { min-height: 18px; font-size: 12.5px; line-height: 1.4; color: var(--muted); }
.modes { display: flex; margin-bottom: 10px; border: 1px solid var(--line-strong); border-radius: 3px; overflow: hidden; }
.modes button { flex: 1; padding: 7px; border: 0; background: var(--card); font-size: 13px; font-weight: 700; color: var(--muted); cursor: pointer; }
.modes button + button { border-left: 1px solid var(--line-strong); }
.modes button[aria-pressed=true] { background: var(--brand); color: #fff; }
.composer .to { font-size: 14px; margin-bottom: 8px; }
.composer .to .fine { margin-top: 2px; overflow-wrap: anywhere; }
textarea.letter {
  width: 100%; min-height: 380px; padding: 16px 18px; border: 1px solid var(--line-strong); border-radius: 2px; resize: vertical;
  font: 14.5px/1.55 Georgia, "Times New Roman", serif; color: var(--ink); background: var(--card);
  box-shadow: 0 1px 0 var(--line-strong);
}
.composer .send { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.composer .send .btn { flex: 1 1 45%; }
.composer .send .btn.off { opacity: .45; cursor: not-allowed; }
.composer .send2 { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.composer .send2 .btn { flex: 1 1 30%; padding: 7px 10px; font-size: 13px; }
.composer .steps { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; font-size: 13.5px; font-weight: 700; color: var(--muted); }
.composer .steps .btn { flex: 0 0 auto; }
.composer .steps .btn[disabled] { opacity: .4; cursor: default; }
.handoff { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; padding: 8px 10px; border-radius: 2px; border-left: 4px solid var(--ok); background: var(--ok-bg); color: var(--ok); font-size: 13px; font-weight: 650; }
.handoff.err { border-left-color: var(--note-line); background: var(--note-bg); color: var(--note-ink); }
.handoff span { flex: 1 1 100%; }
.handoff .btn { flex: 0 0 auto; padding: 6px 10px; font-size: 13px; }
.script { margin-top: 10px; padding: 10px 12px; border-radius: 2px; background: var(--card); border: 1px solid var(--line); font-size: 13.5px; }
.script h4 { margin: 0 0 4px; font-size: 11.5px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.script p { margin: 0 0 8px; }
.script .send2 { margin-top: 2px; }
.done { margin-bottom: 10px; padding: 10px 12px; border-radius: 2px; border-left: 4px solid var(--ok); background: var(--ok-bg); color: var(--ok); font-size: 13.5px; }
.done .fine { margin-top: 4px; color: inherit; opacity: .92; }
.done a { color: inherit; }

/* first-open tutorial: one card over the drawer */
.tour { position: absolute; inset: 0; z-index: 8; display: grid; place-items: center; padding: 20px; background: rgba(1, 43, 69, .62); }
.tour .tcard { width: min(380px, 100%); padding: 16px 18px 14px; border-radius: 3px; border-top: 4px solid var(--accent); background: var(--card); }
.tour .tt { font-size: 18px; font-weight: 750; margin-bottom: 10px; }
.tour ol { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 10px; }
.tour li { display: flex; gap: 10px; align-items: flex-start; font-size: 14px; line-height: 1.4; }
.tour .ti { flex: none; width: 24px; height: 24px; border-radius: 2px; display: grid; place-items: center; background: var(--brand); color: #fff; font-size: 12.5px; font-weight: 750; margin-top: 1px; font-style: normal; }
.tour .btn { width: 100%; }
.tour .tf { margin-top: 8px; text-align: center; font-size: 12px; color: var(--muted); }

/* ---------- a narrow window or a phone: the bar stacks, the composer takes the whole width ---------- */
@media (max-width: 760px) {
  .drawer.full { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr); }
  .drawer.full .top { grid-area: 1 / 1; padding: 10px 12px; }
  .drawer.full .search { grid-area: 2 / 1; padding: 0 12px 10px; }
  .drawer.full .body { grid-area: 3 / 1; }
  .drawer.full .top .lang { margin-left: auto; }
  .drawer.full .search .row { flex: 1 1 100%; min-width: 0; }
  .drawer.full .search .me { max-width: none; flex: 1 1 100%; }
  .drawer.full .search .me-form { left: 0; right: 0; width: auto; }
  .drawer.full .search .toggle { margin: 0; }
  .drawer.full .search .hint:empty { display: none; }
  .drawer.full .sliders { grid-template-columns: minmax(0, 1fr); }
  .state.start { margin: 12px 12px 0; padding: 22px 18px; }
  .state.start h2 { font-size: 25px; }
}
@media (max-width: 900px) {
  .drawer.full .composer { left: 0; width: auto; border-left: 0; }
  .drawer.full.composing .body { margin-right: 0; }
}

/* ---------- the extension's own page: the panel fills the tab ---------- */
.drawer.solo { transform: none; transition: none; box-shadow: none; }
.drawer.solo .top .x, .drawer.solo .top .full-btn { display: none; }

@media (prefers-reduced-motion: reduce) { .drawer, .launch, .meter span, .zm-l img { transition: none; } .spinner { animation-duration: 2s; } .alt.fresh li, .v-badge { animation: none; } }
`;
