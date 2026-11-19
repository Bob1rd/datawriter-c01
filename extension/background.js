// Service worker: opens the panel page for a toolbar search and looks up ZIPs missing from the bundled table.
const APP = 'app.html';

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'dcf-open') {
    openWithZip(msg.zip, msg.label).then(() => sendResponse({ ok: true }), (err) => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) }));
    return true;
  }
  if (msg && msg.type === 'dcf-zip-lookup') {
    lookupZip(msg.zip).then(sendResponse, () => sendResponse(null));
    return true;
  }
  return false;
});

// The panel is the extension's own page. Leave the search for it in storage, then hand it to a panel
// page that is already open (it answers and brings its own tab forward) or open a new one.
async function openWithZip(zip, label) {
  await chrome.storage.local.set({ dcfPending: { zip, query: label || '', ts: Date.now() } });
  let answered = false;
  try {
    const r = await chrome.runtime.sendMessage({ type: 'dcf-pending' });
    answered = !!(r && r.ok);
  } catch {
    answered = false; // no panel page is open to hear it
  }
  if (answered) return;
  const created = await chrome.tabs.create({ url: chrome.runtime.getURL(APP), active: true });
  // A new tab is active in its window; make sure that window is the one in front.
  if (created && created.windowId != null) await chrome.windows.update(created.windowId, { focused: true });
}

// Fallback for a ZIP code that is not in the bundled table (a new ZIP, or a territory).
async function lookupZip(zip) {
  if (!/^\d{5}$/.test(String(zip))) return null;
  const res = await fetch(`https://api.zippopotam.us/us/${zip}`);
  if (!res.ok) return null;
  const body = await res.json();
  const place = body.places && body.places[0];
  if (!place) return null;
  return {
    lat: parseFloat(place.latitude),
    lon: parseFloat(place.longitude),
    place: place['place name'],
    state: place['state abbreviation'],
  };
}
