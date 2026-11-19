// The data source: FracTracker Alliance's U.S. Data Centers Tracker, a public ArcGIS feature service.
// This file is the only one that knows the tracker's field names. It reads the layers, cleans the
// free-text columns and returns the plain record the rest of the panel reads (see docs/data.md).
// No DOM access here, so the same file loads in the panel, the popup and Node tests.
const DCF_TRACKER = (() => {
  const NAME = 'U.S. Data Centers Tracker';
  const PUBLISHER = 'FracTracker Alliance';
  const HOME = 'https://www.fractracker.org/';
  const EXPERIENCE = 'https://experience.arcgis.com/experience/5a4d072ad01449bba5698a80103fb909';
  const SERVICE = 'https://services.arcgis.com/jDGuO8tYggdCCnUJ/arcgis/rest/services';
  const LAYER = `${SERVICE}/data_centers_v4_agol_all/FeatureServer/0`;
  const WINS = `${SERVICE}/data_centers_wins_v2/FeatureServer/0`;
  const RULES = `${SERVICE}/DataCenterMoratoriums/FeatureServer`;
  // Layer order in the restrictions service.
  const RULE_LEVELS = ['tribal', 'state', 'municipality', 'county'];

  const FIELDS = ['OBJECTID', 'facility_id', 'facility_name', 'address', 'city', 'state', 'zip', 'county', 'lat', 'long', 'status',
    'location_confidence', 'purpose', 'operator_name', 'tenant', 'mw_low', 'mw_high', 'sizerank', 'power_source', 'dedicated_power_plant',
    'number_of_generators', 'number_of_buildings', 'cooling_source', 'cooling_type', 'facility_size_sqft', 'property_size_acres',
    'project_cost', 'expected_date_online', 'community_pushback', 'advocacy_information', 'resistance_status', 'nda',
    'community_group_website_1', 'community_group_website_2', 'petition_url', 'other_info', 'information_source',
    'info_source_1', 'info_source_2', 'info_source_3', 'info_source_4', 'info_source_5', 'info_source_6', 'info_source_7', 'info_source_8',
    'date_created', 'date_updated'];

  // The tracker's seven statuses, as the stage keys the panel and the letter use.
  const PHASE = {
    'pre-proposal': 'preliminary',
    proposed: 'proposed',
    'approved/permitted/under construction': 'approved',
    expanding: 'expansion',
    operating: 'operational',
    suspended: 'suspended',
    cancelled: 'cancelled',
  };
  // The web map behind the tracker's Map page draws each status as its own layer. A link that selects
  // a project names that layer and the record's OBJECTID.
  const MAP_SOURCE = 'dataSource_11-19c90dd3a92-layer-35';
  const MAP_LAYER = {
    preliminary: '19c90dcda87-layer-33', proposed: '19c90dcda87-layer-33', approved: '19c90dccfa5-layer-32',
    expansion: '19c90dcbdf2-layer-29', operational: '19c90dce0ba-layer-34', suspended: '19c90dcc94a-layer-31', cancelled: '19c90dcc627-layer-30',
  };

  const US = {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
    DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
    IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
    MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
    NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
    NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
    RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
    VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  };

  // ---------- cleaning ----------

  const text = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };

  // "8-16", "4 - 20", "5+", "12" -> { min, max }. Anything with words ("Multiple", "3 large, 1 small") is left out.
  function countRange(v) {
    const s = text(v).replace(/,/g, '');
    const m = s.match(/^(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?))?\+?$/);
    if (!m) return { min: null, max: null };
    const min = parseFloat(m[1]);
    const max = m[2] ? parseFloat(m[2]) : null;
    return { min: min > 0 ? min : null, max: max != null && max > min ? max : null };
  }

  // "$14.5 billion", "$8-12M", "$26-$44 billion", "192,000,000", "$1 billion +" -> dollars.
  // A bare figure under a million with no unit ("150") is ambiguous and is left out.
  const UNIT = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, mil: 1e6, million: 1e6, miillion: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };
  function moneyRange(v) {
    const s = text(v).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/,/g, '');
    const m = s.match(/\$?\s*(\d+(?:\.\d+)?)\s*([a-z]+)?\s*(?:(?:-|–|to)\s*\$?\s*(\d+(?:\.\d+)?)\s*([a-z]+)?)?/);
    if (!m) return { min: null, max: null };
    const unitHi = m[4] && UNIT[m[4]];
    const unitLo = (m[2] && UNIT[m[2]]) || unitHi || 1;
    const min = parseFloat(m[1]) * unitLo;
    const max = m[3] ? parseFloat(m[3]) * (unitHi || unitLo) : null;
    if (!(min >= 1e5)) return { min: null, max: null };
    return { min, max: max != null && max > min ? max : null };
  }

  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  // "2028", "January 2027", "2027-28", "Late 2026-2028", "Full buildout by 2037" -> "2028", "2027-1", and a later year when a range is given.
  function onlineDate(v) {
    const s = text(v).toLowerCase();
    const years = (s.match(/\b20\d{2}\b/g) || []).map(Number);
    const short = s.match(/\b(20\d{2})\s*[-–]\s*(\d{2})\b/);
    if (short && years.length === 1) years.push(Math.floor(years[0] / 100) * 100 + Number(short[2]));
    if (!years.length) return { date: '', max: '' };
    const mi = MONTHS.findIndex((mth) => s.includes(mth));
    const first = Math.min(...years);
    const last = Math.max(...years);
    return { date: mi >= 0 && years.length === 1 ? `${first}-${mi + 1}` : String(first), max: last > first ? String(last) : '' };
  }

  // The tracker's power list ("Natural gas, Grid (unspecified mix)") as the keys finder.js labels.
  const POWER_KEYS = [
    [/natural gas|fracked gas|\bgas\b/, 'gas'], [/coal/, 'coal'], [/nuclear/, 'nuclear'], [/oil|diesel/, 'diesel'], [/hydro/, 'hydro'],
    [/wind/, 'wind'], [/solar/, 'solar'], [/geothermal/, 'geothermal'], [/biomass/, 'biomass'], [/fuel cell/, 'fuel_cell'],
    [/batter/, 'battery'], [/hybrid/, 'hybrid'], [/grid/, 'grid'], [/renewable/, 'renewable'],
  ];
  function powerList(v) {
    const out = [];
    for (const part of text(v).toLowerCase().split(/,|;/)) {
      const hit = POWER_KEYS.find(([re]) => re.test(part));
      if (hit && !out.includes(hit[1])) out.push(hit[1]);
    }
    return out;
  }

  const NICHE_KEYS = [[/\bai\b|\bia\b|artificial intelligence/, 'ai'], [/cloud/, 'cloud'], [/coloc/, 'colocation'], [/hpc|high.performance/, 'hpc'], [/crypto|bitcoin/, 'crypto'], [/telecom/, 'telecom']];
  function nicheList(v) {
    const s = text(v).toLowerCase();
    return NICHE_KEYS.filter(([re]) => re.test(s)).map(([, key]) => key);
  }

  // A web address, or '' for the stray notes and dates that sit in the tracker's link columns.
  function link(v) {
    let s = text(v);
    const wrapped = s.match(/^chrome-extension:\/\/[a-z]+\/(https?:\/\/.+)$/i);
    if (wrapped) s = wrapped[1];
    if (/^tps:\/\//i.test(s)) s = `ht${s}`;
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(s)) return '';
    return s.split(/\s/)[0];
  }
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

  const day = (ms) => { if (!isNum(ms)) return ''; const d = new Date(ms); return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`; };

  // The tracker writes "Jefferson"; officials are filed under "Jefferson County". Louisiana has parishes,
  // Alaska boroughs, and Virginia cities that belong to no county.
  const VA_CITIES = new Set(['alexandria', 'bristol', 'buena vista', 'charlottesville', 'chesapeake', 'colonial heights', 'covington', 'danville',
    'emporia', 'fairfax', 'falls church', 'franklin', 'fredericksburg', 'galax', 'hampton', 'harrisonburg', 'hopewell', 'lexington', 'lynchburg',
    'manassas', 'manassas park', 'martinsville', 'newport news', 'norfolk', 'norton', 'petersburg', 'poquoson', 'portsmouth', 'radford', 'richmond',
    'roanoke', 'salem', 'staunton', 'suffolk', 'virginia beach', 'waynesboro', 'williamsburg', 'winchester']);
  // Names shared by a Virginia county and a Virginia city: the city only when the place says so.
  const VA_BOTH = new Set(['fairfax', 'franklin', 'richmond', 'roanoke']);
  const COUNTY_FIXES = { 'AL|shleby': 'Shelby' };
  function countyLabel(county, code, city) {
    let c = text(county);
    if (!c) return '';
    c = COUNTY_FIXES[`${code}|${c.toLowerCase()}`] || c;
    if (/\b(county|parish|borough|municipality|census area)$/i.test(c) || /^city of /i.test(c)) return c;
    if (code === 'DC') return 'District of Columbia';
    if (code === 'LA') return `${c} Parish`;
    if (code === 'AK') return `${c} Borough`;
    if (code === 'VA') {
      const k = c.toLowerCase();
      if (VA_CITIES.has(k) && (!VA_BOTH.has(k) || text(city).toLowerCase() === k)) return `City of ${c}`;
    }
    return `${c} County`;
  }

  const CONFIDENCE = { high: 'exact', medium: 'approximate', low: 'uncertain' };
  const RESISTANCE = { 'organized advocacy': 'organized', 'emerging concern': 'emerging', 'institutional support': 'institutional' };

  // One tracker row -> the record the panel reads. Fields the tracker does not record are simply absent.
  function normalise(a) {
    const code = text(a.state).toUpperCase();
    const state = US[code] || '';
    const lat = Number(a.lat);
    const lon = Number(a.long);
    if (!state || !Number.isFinite(lat) || !Number.isFinite(lon) || !text(a.facility_id)) return null;
    const city = text(a.city);
    const county = countyLabel(a.county, code, city);
    const mwLow = num(a.mw_low);
    const mwHigh = num(a.mw_high);
    const cost = moneyRange(a.project_cost);
    const buildings = countRange(a.number_of_buildings);
    const gens = countRange(a.number_of_generators);
    const online = onlineDate(a.expected_date_online);
    const plant = text(a.dedicated_power_plant);
    const plantYes = /^(yes|behind the meter)/i.test(plant);
    const plantName = plant.replace(/^yes\s*[-–(]?\s*/i, '').replace(/\)$/, '').trim();
    const operator = text(a.operator_name);
    const tenant = text(a.tenant);
    const sources = [];
    for (let i = 1; i <= 8; i++) {
      const u = link(a[`info_source_${i}`]);
      if (u && !sources.some((s) => s.id === u)) sources.push({ id: u, text: hostOf(u) });
    }
    const groups = [link(a.community_group_website_1), link(a.community_group_website_2)].filter(Boolean);
    const petition = link(a.petition_url);
    const resistance = RESISTANCE[text(a.resistance_status).toLowerCase()] || '';
    const pushback = /^yes$/i.test(text(a.community_pushback));
    const rec = {
      id: text(a.facility_id),
      objectId: isNum(a.OBJECTID) ? a.OBJECTID : null,
      name: text(a.facility_name) || text(a.address) || city,
      state,
      stateCode: code,
      phase: PHASE[text(a.status).toLowerCase()] || text(a.status).toLowerCase(),
      type: 'Data Center',
      niche: nicheList(a.purpose),
      purpose: text(a.purpose),
      lat,
      lon,
      address: text(a.address),
      zip: text(a.zip),
      locationConfidence: CONFIDENCE[text(a.location_confidence).toLowerCase()] || '',
      municipality: { towns: city ? [city] : [], counties: county ? [county] : [] },
      capacityMw: mwLow || mwHigh,
      capacityMaxMw: mwLow && mwHigh && mwHigh > mwLow ? mwHigh : null,
      sizeRank: /unknown/i.test(text(a.sizerank)) ? '' : text(a.sizerank),
      sizeAcres: num(a.property_size_acres),
      facilitySizeSqft: num(a.facility_size_sqft),
      numberOfBuildings: buildings.min,
      numberOfBuildingsMax: buildings.max,
      buildingsText: buildings.min ? '' : text(a.number_of_buildings),
      numberOfGenerators: gens.min,
      numberOfGeneratorsMax: gens.max,
      generatorsText: gens.min ? '' : text(a.number_of_generators),
      projectCost: cost.min,
      projectCostMax: cost.max,
      costText: cost.min ? '' : text(a.project_cost),
      dateOnline: online.date,
      dateOnlineMax: online.max,
      onlineText: text(a.expected_date_online),
      powerSource: powerList(a.power_source),
      btmPower: plantYes ? 'true' : /^no$/i.test(plant) ? 'false' : '',
      btmPowerName: plantName && !/^(yes|no|possibly|behind the meter)$/i.test(plantName) ? [plantName] : [],
      coolingSource: ({ water: 'water', air: 'air', 'hybrid air/water': 'hybrid' })[text(a.cooling_source).toLowerCase()] || '',
      coolingType: ({ 'closed loop': 'closed', 'open loop': 'open', fans: 'fans' })[text(a.cooling_type).toLowerCase()] || '',
      nda: /^no$/i.test(text(a.nda)) ? '' : text(a.nda),
      stakeholders: { ...(operator ? { D: [operator] } : {}), ...(tenant ? { T: [tenant] } : {}) },
      notes: text(a.other_info) ? [text(a.other_info)] : [],
      sources,
      sourceKind: text(a.information_source),
      dateAdded: day(a.date_created),
      dateUpdated: day(a.date_updated),
      community: pushback || resistance || petition || groups.length || text(a.advocacy_information)
        ? { pushback, resistance, advocacy: text(a.advocacy_information), groups, petition }
        : null,
    };
    return rec;
  }

  function normaliseWin(a) {
    const lat = Number(a.lat);
    const lon = Number(a.long);
    const code = text(a.state).toUpperCase();
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !US[code]) return null;
    return {
      id: text(a.win_id) || `win-${a.OBJECTID}`,
      name: text(a.project),
      lat, lon,
      city: text(a.city),
      county: countyLabel(a.county, code, a.city),
      state: US[code],
      status: PHASE[text(a.status).toLowerCase()] || '',
      mw: num(a.mw),
      narrative: text(a.narrative),
      kind: text(a.type_of_success),
      notes: text(a.notes),
      links: [link(a.link1), link(a.link2), link(a.link3)].filter(Boolean),
    };
  }

  const key = (s) => text(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const rad = (d) => (d * Math.PI) / 180;
  function miles(lat1, lon1, lat2, lon2) {
    const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
    return 2 * 3958.8 * Math.asin(Math.sqrt(a));
  }
  // The victories layer has no key into the main layer. A victory belongs to the record with the same
  // name in the same state, else to the nearest record within half a mile.
  function attachWins(recs, wins) {
    for (const r of recs) delete r.victory;
    for (const w of wins) {
      w.recId = '';
      const inState = recs.filter((r) => r.state === w.state);
      let hit = inState.find((r) => key(r.name) === key(w.name));
      if (!hit) {
        let best = 0.5;
        for (const r of inState) { const d = miles(w.lat, w.lon, r.lat, r.lon); if (d < best) { best = d; hit = r; } }
      }
      if (hit) { hit.victory = { kind: w.kind, narrative: w.narrative, links: w.links }; w.recId = hit.id; }
    }
    return recs;
  }

  // ---------- reading the service ----------

  async function getJson(url) {
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (body && body.error) throw new Error(body.error.message || `error ${body.error.code}`);
    return body;
  }

  // The layer answers 1,000 rows at a time and says when more remain.
  async function readLayer(layer, fields) {
    const rows = [];
    for (let page = 0; page < 20; page++) {
      const q = new URLSearchParams({ where: '1=1', outFields: fields, returnGeometry: 'false', orderByFields: 'OBJECTID', resultOffset: String(rows.length), resultRecordCount: '1000', f: 'json' });
      const body = await getJson(`${layer}/query?${q}`);
      const batch = Array.isArray(body.features) ? body.features : [];
      for (const f of batch) if (f && f.attributes) rows.push(f.attributes);
      if (!body.exceededTransferLimit || !batch.length) break;
    }
    return rows;
  }

  // Everything the panel needs for a search: the records, with victories attached, and the victories list.
  async function load() {
    const [rows, winRows] = await Promise.all([
      readLayer(LAYER, FIELDS.join(',')),
      readLayer(WINS, '*').catch(() => []), // the victories layer is an extra: the panel works without it
    ]);
    const recs = rows.map(normalise).filter(Boolean);
    const wins = winRows.map(normaliseWin).filter(Boolean);
    attachWins(recs, wins);
    return { rows: recs, wins };
  }

  // Moratoriums, bans and zoning restrictions whose area contains a point, nearest government first.
  const RULE_ORDER = { municipality: 0, county: 1, tribal: 2, state: 3 };
  function normaliseRule(a, level) {
    const urls = text(a.source_urls).split(/;\s*/).map(link).filter(Boolean);
    return {
      level,
      name: text(a.entry_name) || text(a.NAME),
      status: text(a.status).toLowerCase(),
      category: text(a.category).toLowerCase(),
      from: /^\d{4}-\d{2}-\d{2}$/.test(text(a.effective_date)) ? text(a.effective_date) : '',
      to: /^\d{4}-\d{2}-\d{2}$/.test(text(a.end_date)) ? text(a.end_date) : '',
      notes: text(a.notes),
      sources: urls.map((u) => ({ id: u, text: hostOf(u) })),
    };
  }
  async function rulesAt(lat, lon) {
    const q = new URLSearchParams({
      layerDefs: JSON.stringify({ 0: '1=1', 1: '1=1', 2: '1=1', 3: '1=1' }),
      geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
      outFields: 'NAME,entry_name,level_,status,category,effective_date,end_date,source_urls,notes', returnGeometry: 'false', f: 'json',
    });
    const body = await getJson(`${RULES}/query?${q}`);
    const out = [];
    for (const layer of Array.isArray(body.layers) ? body.layers : []) {
      const level = RULE_LEVELS[layer.id] || '';
      for (const f of layer.features || []) if (f && f.attributes) out.push(normaliseRule(f.attributes, level));
    }
    return out.sort((x, y) => (RULE_ORDER[x.level] ?? 9) - (RULE_ORDER[y.level] ?? 9) || String(y.from).localeCompare(String(x.from)));
  }

  // The tracker reissues OBJECTIDs whenever it reloads the layer, so a link is built from a fresh one.
  async function objectId(id) {
    const q = new URLSearchParams({ where: `facility_id='${String(id).replace(/'/g, "''")}'`, outFields: 'OBJECTID', returnGeometry: 'false', f: 'json' });
    const body = await getJson(`${LAYER}/query?${q}`);
    const a = body.features && body.features[0] && body.features[0].attributes;
    return a && isNum(a.OBJECTID) ? a.OBJECTID : null;
  }
  // The tracker's own page with this project selected on its map; the plain page when the id is unknown.
  function mapLink(rec, oid = rec && rec.objectId) {
    const layer = rec && MAP_LAYER[rec.phase];
    if (!layer || !isNum(oid)) return EXPERIENCE;
    return `${EXPERIENCE}#data_s=${encodeURIComponent(`id:${MAP_SOURCE}-${layer}:${oid}`)}`;
  }

  return {
    NAME, PUBLISHER, HOME, EXPERIENCE, LAYER, WINS, RULES, FIELDS, PHASE, US,
    load, rulesAt, objectId, mapLink,
    normalise, normaliseWin, normaliseRule, attachWins, countyLabel, moneyRange, countRange, onlineDate, powerList, nicheList, link,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = DCF_TRACKER;
