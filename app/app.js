/* Tarnished Route: a step-by-step 100% route companion. All data is local (built by tools/build-route.mjs). */
(async function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const json = (u, fallback) => fetch(u).then(r => r.ok ? r.json() : Promise.reject()).catch(() => fallback);

  const [ROUTE, MK, TILES, CARDS, EXTRA] = await Promise.all([json('data/route.json'), json('data/markers.json'), json('tiles/meta.json', {}), json('data/cards.json', { by: {}, pages: {} }), json('data/extra.json', { quests: [], achievements: [], ngplus: [], reference: [] })]);
  const FARM = await json('data/farm.json', { enemies: [] }) || { enemies: [] };   // farming assistant: tools/build-farm.mjs
  const PROF = await json('data/profiles.json', {}) || {};   // completion profiles: tools/build-profiles.mjs
  if (!ROUTE || !MK) {
    $('#pane').innerHTML='<p>Route data unavailable. Reconnect and reload.</p>';
    return;
  }
  // The route is put together by tools/build-journey.mjs; the app only shows it.
  MK.hold ||= []; MK.alias ||= {}; MK.key ||= {};
  const radius = MK.radius || 112;
  const MAPNAME = { overland: 'The Lands Between', underground: 'Underground', ashen: 'Leyndell, Ashen Capital', shadow: 'Realm of Shadow' };
  const TABS = [['route', 'Route'], ['bosses', 'Bosses'], ['collection', 'Collection'], ['quests', 'Quests'], ['materials', 'Materials'], ['settings', 'Settings']];
  const M = MK.list.map((a, i) => ({ i, src: a[7], map: MK.hold.includes(i)?null:MK.maps[a[0]], x: a[1], y: a[2], cat: a[3], title: a[4], desc: a[5], f: MK.cats[a[3]].f, label: MK.cats[a[3]].label, kind: MK.cats[a[3]].kind }));
  for (const [alias,canonical] of Object.entries(MK.alias)) M[alias].alias=canonical;
  const BOSSES = M.filter(m => m.cat === 'Bosses');
  // a boss's own drops are not objectives of their own: they are ticked together with the boss
  const DROPS = MK.drops || {}, dropOf = new Map(); for (const b in DROPS) for (const i of DROPS[b]) dropOf.set(i, +b);
  // Resolve a set part to the owning boss even when it has an intermediate parent.
  const owner = i => { while(dropOf.has(i)) i=dropOf.get(i); return i; };
  const syncDrops = () => {
    for (const i of dropOf.keys()) {
      if (S.got[owner(i)]) S.got[i]=1;
      else delete S.got[i];
    }
  };
  function toggle(m) {
    const t=owner(m.i);
    if (S.got[t]) delete S.got[t];
    else { S.got[t]=1; delete S.skip[t]; }
    settle(t); save();
    markerOf.get(t)?.setIcon(symIcon(M[t]));
  }

  // ---------- saved progress ----------
  const KEY = 'tarnished-route-v2';   // v2: steps are saved by their stable id, so rebuilding the route keeps your progress
  const S = Object.assign({ st: {}, got: {}, hist: [], size: 18, extras: false, all: false, tab: 'route' }, JSON.parse(localStorage.getItem(KEY) || '{}'));
  // Ticks are saved under a name that does not move when the marker list is rebuilt: map, position, kind and name.
  // (gotV 3. gotV 2 had map and position only, which two things at one spot shared; without gotV: by number.)
  // a marker the route build moved keeps the name it was saved under (markers.json "key")
  const originalSpot = new Map(MK.list.map((a,i)=>[a,MK.key[i] || a.slice(0,3).join('_')]));
  const spotKey = a=>originalSpot.get(a), tickKey = a=>spotKey(a)+'_'+a[3]+'_'+a[4];
  const giveStart = () => { M.forEach(m => { if (m.src === 'start') S.got[m.i] = 1; }); S.startGiven = 1; };
  S.skip = S.skip || {}; S.chk = S.chk || {};   // chk: ticks of the checklists that are not on the map (questlines, achievements, New Game Plus), by the sheet's own line id
  // notes per step, return visits ("Later"), personal map pins, reading size and background
  S.notes ||= {}; S.later ||= {}; if (!Array.isArray(S.pins)) S.pins = []; if (!['s', 'm', 'l'].includes(S.text)) S.text = 'm';
  const applyLook = () => { const h = document.documentElement; h.dataset.text = S.text; h.classList.toggle('oled', !!S.oled); $('meta[name=theme-color]')?.setAttribute('content', S.oled ? '#000000' : '#16150F'); };
  applyLook();
  if (S.gotV === 3) { const at = new Map(MK.list.map((a, i) => [tickKey(a), i])); for (const f of ['got', 'skip']) { const g = {}; for (const k in S[f]) { const i = at.get(k); if (i != null) g[i] = 1; } S[f] = g; } }
  else if (S.gotV === 2) { const at = new Map(); MK.list.forEach((a, i) => { const k = spotKey(a); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }); const g = {}; for (const k in S.got) for (const i of at.get(k) || []) g[i] = 1; S.got = g; }
  const stored = () => { const g = {}, k = {}; for (const i in S.got) if (S.got[i] && MK.list[i]) g[tickKey(MK.list[i])] = 1; for (const i in S.skip) if (S.skip[i] && MK.list[i]) k[tickKey(MK.list[i])] = 1; return { ...S, got: g, skip: k, gotV: 3, tab: keptTab == null ? S.tab : keptTab }; };
  let keptTab = null;   // the tab to remember while a tab from the address (?tab=) is only being looked at
  const save = () => { syncDrops(); localStorage.setItem(KEY, JSON.stringify(stored())); };
  for (const [old,i] of Object.entries(MK.alias)) if (S.got[old]) { S.got[i]=1; delete S.got[old]; }
  if (!S.startGiven) giveStart();
  syncDrops();
  const q = new URLSearchParams(location.search);
  let peek = q.has('step') ? +q.get('step') : null;          // look at a step without changing progress
  if (q.has('tab')) { keptTab = S.tab; S.tab = q.get('tab'); }
  if (!TABS.some(t => t[0] === S.tab)) S.tab = 'route';

  function currentStep() {
    if (peek != null && ROUTE[peek]) return ROUTE[peek];
    const selected = ROUTE.find(x=>x.id===S.cursor);
    if (selected) return selected;
    let s = ROUTE.find(x => !S.st[x.id] && inP(x));
    if (!s) { // end of the list: bring back "Later" steps first, then skipped ones
      for (const kind of ['l', 's']) { const ids = Object.keys(S.st).filter(k => S.st[k] === kind); if (ids.length) { ids.forEach(k => delete S.st[k]); S.hist = S.hist.filter(id => S.st[id]); S.again = 1; save(); return currentStep(); } }
    }
    return s || null;
  }
  const nextAfter = s => { const at = ROUTE.indexOf(s); return ROUTE.find((x, i) => i > at && !S.st[x.id] && inP(x)) || ROUTE.find(x => x !== s && !S.st[x.id] && inP(x)); };
  const doneCount = () => ROUTE.filter(x => S.st[x.id] === 'd' && inP(x)).length;
  const grabOf = s => [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => m.kind === 'g' && !dropOf.has(m.i));
  const extraOf = s => [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => m.kind === 'x');
  // ---------- completion profiles ----------
  // A profile only decides which stops the route walks and which things hold a stop open. It never touches a tick,
  // a note or the history: step states ('d' done, 'l' left open) are worked out again from the ticks on every switch.
  const STORY = new Set(PROF.story || []), ACH = new Set((PROF.ach || []).filter(i => M[i]).map(i => owner(i)));
  const GCATS = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'g');
  const PROFILES = [['story', 'Story', 'Only the stops the main progression needs.'], ['ach', 'Achievements', 'The story plus every boss and legendary item the achievements ask for.'],
    ['comp', 'Completionist', 'Every stop and every objective. Shops and farm drops are optional.'], ['abs', 'Absolute 100%', 'Everything, and what is sold or farmed at a stop holds it open too.'],
    ['custom', 'Custom', 'Only the kinds of things you pick below.']].filter(p => (p[0] !== 'story' || STORY.size) && (p[0] !== 'ach' || STORY.size && ACH.size));
  if (!PROFILES.some(p => p[0] === S.profile)) S.profile = 'comp';
  if (!Array.isArray(S.pcats)) S.pcats = GCATS.slice(); if (!S.pcur || typeof S.pcur !== 'object') S.pcur = {};
  const profName = () => PROFILES.find(p => p[0] === S.profile)[1];
  const tradeOf = s => [...new Set([...(s.sell || []), ...(s.farm || [])])].map(i => M[i]).filter(m => m.kind === 'g' && !dropOf.has(m.i) && m.alias == null);
  const dueOf = s => { const g = grabOf(s), p = S.profile; if (p === 'comp') return g;
    if (p === 'abs') return [...g, ...tradeOf(s).filter(m => !g.includes(m))];
    if (p === 'ach') return g.filter(m => ACH.has(m.i));
    if (p === 'story') { const own = new Set(s.m); return g.filter(m => own.has(m.i)); }
    return g.filter(m => S.pcats.includes(m.cat)); };
  const pin = new Map();   // step id -> is it part of the profile (cleared on every switch)
  const inP = s => { const p = S.profile; if (p === 'comp' || p === 'abs') return true; let v = pin.get(s.id);
    if (v == null) pin.set(s.id, v = p === 'story' ? STORY.has(s.id) : p === 'ach' ? STORY.has(s.id) || dueOf(s).length > 0 : STORY.has(s.id) || dueOf(s).length > 0); return v; };   /* Custom walks the story stops too: the progression needs them */
  const profTotal = () => ROUTE.filter(inP).length;
  function setProfile(p, cats) {
    if (p !== S.profile) S.pcur[S.profile] = S.cursor || null;
    const was = S.profile; S.profile = p; if (cats) S.pcats = cats; pin.clear();
    for (const s of ROUTE) if (S.st[s.id] === 'd' || S.st[s.id] === 'l') S.st[s.id] = dueOf(s).some(m => !S.got[m.i] && !S.skip[m.i]) ? 'l' : 'd';
    if (p !== was) { const back = ROUTE.find(s => s.id === S.pcur[p]), cur = ROUTE.find(s => s.id === S.cursor);
      S.cursor = back ? back.id : cur && inP(cur) ? cur.id : cur ? (ROUTE.find((x, i) => i > ROUTE.indexOf(cur) && inP(x) && !S.st[x.id]) || {}).id || null : null; }
    peek = null; save();
  }
  // Retiring automatically generated sightings must never infer completion from later ticks.
  const knownIds=new Set(ROUTE.map(s=>s.id));
  const stale=Object.keys(S.st).filter(id=>!knownIds.has(id));
  // a rebuilt stop knows which earlier steps it was made from ("was"): if you had been through all of them, you have been here
  if (stale.length) for(const s of ROUTE) if(!S.st[s.id] && s.was && s.was.every(id=>S.st[id])) S.st[s.id]='d';
  // notes and return visits follow a rebuilt stop the same way
  if (stale.length) for(const s of ROUTE) for(const old of s.was||[]) if(!knownIds.has(old)) {
    if(S.notes[old]) { S.notes[s.id]=[S.notes[s.id],S.notes[old]].filter(Boolean).join('\n'); delete S.notes[old]; }
    if(S.later[old]) { S.later[s.id]=1; delete S.later[old]; }
  }
  for(const id of stale) delete S.st[id];
  S.hist=S.hist.filter(id=>knownIds.has(id));
  if (S.routeV!==ROUTE.length || stale.length) {
    const had=Object.keys(S.st).length+stale.length>0;
    for(const s of ROUTE) if(S.st[s.id]) S.st[s.id]=dueOf(s).some(m=>!S.got[m.i]&&!S.skip[m.i])?'l':'d';
    // The route was rebuilt. Stops that are new but whose things are all ticked are done; and you carry on where
    // you were (the end of the stretch you have walked; a few stops the rebuild moved far ahead do not count),
    // not at the first stop the rebuild added. New stops behind you wait under Jump to > Unfinished.
    if (had) {
      for(const s of ROUTE) if(!S.st[s.id]) { const g=grabOf(s); if(g.length && g.every(m=>S.got[m.i]||S.skip[m.i])) S.st[s.id]='d'; }
      if (!ROUTE.some(s=>s.id===S.cursor)) { let last=-1, seen=0; ROUTE.forEach((s,k)=>{ if(!S.st[s.id]) return; seen++; if(seen>=0.85*(k+1)) last=k; }); const next=ROUTE.find((s,k)=>k>last && !S.st[s.id]); if(next) S.cursor=next.id; }
    }
    S.routeV=ROUTE.length; save();
  }

  // ---------- map ----------
  const SIZE = Math.min(innerWidth, innerHeight) < 600 ? 30 : 40, MAXZOOM = 7, FITZOOM = 5;   // symbols have one fixed size; each step zooms in until its objectives are spread out
  const map = L.map('map', { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: 1,   // whole zoom levels only: tiles scaled by half steps show hairline gaps between them
     minZoom: 1, maxZoom: MAXZOOM, maxBoundsViscosity: 0.8, inertia: true });
  const ll = (x, y) => map.unproject([x * 8192, y * 8192], 5);
  map.setMaxBounds(L.latLngBounds(ll(-0.1, -0.1), ll(1.1, 1.1)));
  const stepLayer = L.layerGroup().addTo(map), allLayer = L.layerGroup().addTo(map), spot = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map), pathLayer = L.layerGroup().addTo(map);
  let tileLayer = null, mapName = null;
  function setMap(name) {
    if (name === mapName) return;
    $('#layer').textContent=MAPNAME[name]+'  ▾';
    mapName = name; if (tileLayer) tileLayer.remove();
    const native = (TILES[name] && TILES[name].maxZoom) || 5, hi = window.devicePixelRatio > 1.4;
    // on dense screens ask for the next sharper level and draw it at half size
    tileLayer = L.tileLayer(`tiles/${name}/{z}/{y}/{x}.jpg`, { tileSize: hi ? 128 : 256, zoomOffset: hi ? 1 : 0, minNativeZoom: 0, maxNativeZoom: hi ? native - 1 : native, minZoom: 0, maxZoom: MAXZOOM, noWrap: true, bounds: L.latLngBounds(ll(0, 0), ll(1, 1)), keepBuffer: 3 }).addTo(map);
    drawPins();
  }
  // ---------- your own pins ----------
  const FLAG = '<svg class="flag" viewBox="0 0 30 40"><path d="M4 3h3.5v35H4z" fill="#F2ECDD" stroke="#0E0D0A" stroke-width="2" stroke-linejoin="round"/><path d="M7.5 5h18l-5.5 6.5 5.5 6.5h-18z" fill="#F2ECDD" stroke="#0E0D0A" stroke-width="2.5" stroke-linejoin="round"/></svg>';
  const flagIcon = L.divIcon({ className: '', iconSize: [30, 40], iconAnchor: [6, 38], html: FLAG });
  function drawPins() {
    pinLayer.clearLayers();
    S.pins.forEach((p, k) => { if (p.map !== mapName) return;
      L.marker(ll(p.x, p.y), { icon: flagIcon, zIndexOffset: 800, title: p.t, pin: k }).addTo(pinLayer)
        .bindTooltip(esc(p.t), { direction: 'top', offset: [8, -36], className: 'tt' })
        .bindPopup(`<b>${esc(p.t)}</b><i>Your pin</i><button class="link unpin" data-unpin="${k}">Remove pin</button>`, { className: 'tip', closeButton: false, offset: [8, -32], maxWidth: 260, autoPanPaddingTopLeft: [12, 60], autoPanPaddingBottomRight: [60, 12] }); });
  }
  map.on('popupopen', e => { const b = e.popup.getElement()?.querySelector('[data-unpin]'); if (b) b.onclick = () => { S.pins.splice(+b.dataset.unpin, 1); save(); map.closePopup(); drawPins(); drawLegend(); }; });
  let adding = false;
  const setAdding = on => { adding = on; $('#addpin').setAttribute('aria-pressed', on); $('#map').classList.toggle('adding', on); $('#maphint').hidden = !on; };
  $('#addpin').onclick = () => setAdding(!adding);
  map.on('click', e => { if (adding) pinForm(e.latlng); });
  map.on('contextmenu', e => { e.originalEvent?.preventDefault(); pinForm(e.latlng); });   // long press on a touch screen, right click with a mouse
  function pinForm(at) {
    setAdding(false);
    const p = map.project(at, 5), x = p.x / 8192, y = p.y / 8192; if (!mapName || x < 0 || x > 1 || y < 0 || y > 1) return;
    map.closePopup(); dialog.className = 'small'; dialog.onclick = null;
    dialog.innerHTML = '<header><h2>New pin</h2><button type="button" id="close" aria-label="Close">×</button></header><form id="pinform"><input id="pinlabel" maxlength="40" autocomplete="off" aria-label="Pin label" placeholder="What is here? e.g. needs a Stonesword Key"><p class="credit">On ' + esc(MAPNAME[mapName]) + '. Tap the pin later to remove it.</p><div class="modes"><button type="button" id="pincancel">Cancel</button><button id="pinsave" aria-pressed="true">Place pin</button></div></form>';
    $('#close').onclick = $('#pincancel').onclick = () => dialog.close();
    $('#pinform').onsubmit = e => { e.preventDefault(); S.pins.push({ map: mapName, x: +x.toFixed(5), y: +y.toFixed(5), t: $('#pinlabel').value.trim() || 'Pin' }); save(); dialog.close(); drawPins(); drawLegend(); };
    if (!dialog.open) dialog.showModal(); $('#pinlabel').focus();
  }
  // ---------- legend: what the symbols on the map mean ----------
  let legendOpen = false;
  function drawLegend() {
    const lg = $('#legend'); lg.hidden = !legendOpen; $('#legendb').setAttribute('aria-pressed', legendOpen); if (!legendOpen) return;
    const cats = new Map(), add = l => l.eachLayer(k => { for (const m of k.options.ms || (k.options.m ? [k.options.m] : [])) cats.set(m.cat, (cats.get(m.cat) || 0) + 1); }); add(stepLayer); add(allLayer); add(spot);
    const mine = S.pins.filter(p => p.map === mapName).length;
    lg.innerHTML = '<h3>On the map now</h3>' + ([...cats].sort((a, b) => a[0].localeCompare(b[0])).map(([c, n]) => `<div><img src="icons/${MK.cats[c].f}.png" alt=""><span>${esc(c)}</span><b>${n}</b></div>`).join('') || '<div><span>No markers in view.</span></div>') +
      '<h3>Symbols</h3><div><svg viewBox="0 0 30 40"><path d="M15 38.5C15 38.5 2 24.6 2 14.6a13 13 0 0 1 26 0c0 10-13 23.9-13 23.9z" fill="#E3C27A" stroke="#0E0D0A" stroke-width="2.5"/><circle cx="15" cy="14.5" r="5.5" fill="#0E0D0A"/></svg><span>This step</span></div>' +
      '<div>' + FLAG + '<span>Your pin</span><b>' + mine + '</b></div><div><img class="sym got" src="icons/' + MK.cats['Weapons'].f + '.png" alt=""><span>Faded: collected</span></div><div><img class="sym far" src="icons/' + MK.cats['Weapons'].f + '.png" alt=""><span>Dimmed: not in this step</span></div>' +
      '<div><span class="lgnum">2</span><span>Number: its row in this step&rsquo;s list</span></div>' +
      '<div>' + stopIcon('prev').options.html + '<span>Previous stop</span></div><div>' + stopIcon('next').options.html + '<span>Next stop</span></div>' +
      '<div><svg viewBox="0 0 24 24"><path d="M2 12h20" stroke="#E3C27A" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 7"/></svg><span>The way on foot. No line: travel</span></div>' +
      '<div>' + WARP + '<span>You travel to this stop</span></div>' +
      '<div><span class="lgnum cl">5</span><span>Several markers: tap or zoom in</span></div>';
  }
  $('#legendb').onclick = () => { legendOpen = !legendOpen; drawLegend(); };
  // ---------- the map on the whole screen ----------
  const FULL = '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>', UNFULL = '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"/></svg>';
  function setFull(on) { const c = map.getCenter(); $('#app').classList.toggle('mapfull', on); const b = $('#full'); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Leave full screen map' : 'Full screen map'); b.innerHTML = on ? UNFULL : FULL; placeMapButton(); map.invalidateSize(); map.setView(c, map.getZoom(), { animate: false }); }
  $('#full').onclick = () => setFull(!$('#app').classList.contains('mapfull'));
  const numOf = new Map();   // the things of the open step's own list -> the number of their row
  const symIcon = (m, far) => !far && numOf.has(m.i) ? numIcon(m, numOf.get(m.i)) : L.icon({ iconUrl: `icons/${m.f}.png`, iconSize: [SIZE, SIZE], className: 'sym' + (S.got[m.i] ? ' got' : '') + (far ? ' far' : '') });
  const pinIcon = L.divIcon({ className: '', iconSize: [30, 40], iconAnchor: [15, 39], html: '<svg class="pin" viewBox="0 0 30 40"><path d="M15 38.5C15 38.5 2 24.6 2 14.6a13 13 0 0 1 26 0c0 10-13 23.9-13 23.9z" fill="#E3C27A" stroke="#0E0D0A" stroke-width="2.5"/><circle cx="15" cy="14.5" r="5.5" fill="#0E0D0A"/></svg>' });
  // a thing of the step's own list carries the number of its row in that list
  const numIcon = (m, n) => L.divIcon({ className: 'numsym', iconSize: [SIZE, SIZE], html: `<img class="sym${S.got[m.i] ? ' got' : ''}" src="icons/${m.f}.png" alt=""><b class="num">${n}</b>` });
  const markerOf = new Map();
  // ---------- the way: previous stop -> this stop -> next stop ----------
  // A line only where the way is plain: same map, no fast travel, not far. Otherwise no line, and a travel symbol at the stop.
  const JUMP = 320, WARP = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="#0E0D0A" stroke="#8FB7E8" stroke-width="1.5"/><path d="M12 6.2a5.8 5.8 0 1 0 5.8 5.8" fill="none" stroke="#8FB7E8" stroke-width="2" stroke-linecap="round"/><path d="M12 3.2l3.4 3-3.4 3z" fill="#8FB7E8"/></svg>';
  const walkable = (a, b) => a && b && a.map === b.map && !b.travel && 8192 * Math.hypot(a.x - b.x, a.y - b.y) <= JUMP;
  const stopIcon = kind => L.divIcon({ className: 'stopmk to' + kind, iconSize: [24, 24], iconAnchor: [12, 12], html: kind === 'next' ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="#E3C27A" stroke="#0E0D0A" stroke-width="2"/><path d="M10 7l5 5-5 5" fill="none" stroke="#0E0D0A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#0E0D0A" stroke="#C9C1AE" stroke-width="2"/><path d="M14 7l-5 5 5 5" fill="none" stroke="#C9C1AE" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  function drawPath(s) {
    pathLayer.clearLayers(); const at = ROUTE.indexOf(s), prev = ROUTE[at - 1], next = ROUTE[at + 1];
    const tip = { className: 'tip', closeButton: false, offset: [0, -8], maxWidth: 260, autoPanPaddingTopLeft: [12, 60], autoPanPaddingBottomRight: [60, 12] };
    const stop = (t, k, kind, label) => L.marker(ll(t.x, t.y), { icon: stopIcon(kind), zIndexOffset: 600, title: label + ': ' + t.title, stop: kind }).addTo(pathLayer)
      .bindPopup(`<b>${esc(t.title)}</b><i>${label} &middot; step ${k + 1}</i><button class="link unpin" data-goto="${k}">Go to this step</button>`, tip);
    const line = (a, b, cls) => L.polyline([ll(a.x, a.y), ll(b.x, b.y)], { className: 'way ' + cls, color: '#E3C27A', weight: 4, opacity: cls === 'to' ? 0.95 : 0.55, dashArray: cls === 'to' ? '2 9' : '1 10', lineCap: 'round', interactive: false }).addTo(pathLayer);
    const apart = (a, b) => 8192 * Math.hypot(a.x - b.x, a.y - b.y) > 14;   // a stop at the same spot needs no marker of its own
    if (prev && prev.map === s.map && apart(prev, s)) { if (walkable(prev, s)) line(prev, s, 'from'); stop(prev, at - 1, 'prev', 'Previous stop'); }
    if (next && next.map === s.map && apart(s, next)) { if (walkable(s, next)) line(s, next, 'to'); stop(next, at + 1, 'next', 'Next stop'); }
    // you do not walk here from the stop before: travel
    if (prev && !walkable(prev, s)) L.marker(ll(s.x, s.y), { icon: L.divIcon({ className: 'warpmk', iconSize: [22, 22], iconAnchor: [-8, 46], html: WARP }), zIndexOffset: 1100, title: 'Travel here', stop: 'warp' }).addTo(pathLayer)
      .bindPopup(`<b>Travel here</b><i>${prev.map !== s.map ? 'Another map than the stop before' : 'Far from the stop before'}</i>${s.travel ? `<span>Nearest grace: ${esc(s.travel)}</span>` : ''}`, { ...tip, offset: [19, -52] });
  }
  map.on('popupopen', e => { const b = e.popup.getElement()?.querySelector('[data-goto]'); if (b) b.onclick = () => { map.closePopup(); go(+b.dataset.goto); }; });
  // hovering shows the name; tapping opens the wiki note that says what to do there
  const tipHTML = m => `<b>${esc(m.title)}</b><i>${esc(m.label)}</i>${m.desc ? `<span>${esc(m.desc)}</span>` : ''}`;
  const explain = mk => mk.bindTooltip(esc(mk.options.title), { direction: 'top', offset: [0, -SIZE / 2], className: 'tt' }).bindPopup(tipHTML(mk.options.m), { className: 'tip', closeButton: false, offset: [0, -SIZE / 2 + 4], maxWidth: 280, autoPanPaddingTopLeft: [12, 60], autoPanPaddingBottomRight: [60, 12] });   // clear of the layer chip and the map buttons
  function drawStep(s, fit) {
    map.closePopup(); setMap(s.map); stepLayer.clearLayers(); markerOf.clear(); spot.clearLayers();
    const show = [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => !dropOf.has(m.i) && (s.m.includes(m.i) ? true : m.kind === 'g' || (m.kind === 'x' && S.extras)));
    const order = grabOf(s).filter(m => s.m.includes(m.i)).map(m => m.i), numbered = order.length > 1; $('#app').classList.toggle('numbered', numbered);
    numOf.clear(); if (numbered) order.forEach((i, k) => numOf.set(i, k + 1));
    for (const m of show) { const mk = L.marker(ll(m.x, m.y), { icon: symIcon(m), zIndexOffset: m.kind === 'g' ? 200 : 0, title: m.title, m }).addTo(stepLayer); explain(mk); mk.on('click', () => focusRow(m.i)); markerOf.set(m.i, mk); }
    for (const m of nearbyLeft(s)) { if (markerOf.has(m.i)) continue; const mk = L.marker(ll(m.x, m.y), { icon: symIcon(m), zIndexOffset: 150, title: m.title, m }).addTo(stepLayer); explain(mk); mk.on('click', () => focusRow(m.i)); markerOf.set(m.i, mk); }
    // The anchor often coincides with the pickup. Keep the icon and its hit area clear.
    if (!show.some(m=>Math.hypot(m.x-s.x,m.y-s.y)<0.0015))
      L.marker(ll(s.x, s.y), { icon: pinIcon, zIndexOffset: 1000, interactive: false }).addTo(stepLayer);
    drawPath(s);
    if (fit) fitStep(s);
    drawAll();
  }
  function fitStep(s) {
    // everything this step shows must be on screen, as large as the pane allows

    const pts = [ll(s.x,s.y), ...Array.from(markerOf.values(),mk=>mk.getLatLng())];   // the step's own objectives; nearby extras show if they fall inside
    map.invalidateSize();
    const sz = map.getSize(), px = Math.round(Math.min(SIZE + 70, sz.x * 0.12)), py = Math.round(Math.min(SIZE + 70, sz.y * 0.14));
    // objectives that sit almost on top of each other need a deeper zoom, as far as the whole step still fits
    const P = pts.map(p => map.project(p, FITZOOM)); let near = Infinity;
    for (let i = 1; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const d = P[i].distanceTo(P[j]); if (d > 2 && d < near) near = d; }
    const want = near < SIZE ? Math.min(MAXZOOM, FITZOOM + Math.ceil(Math.log2(SIZE / near))) : FITZOOM;
    map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [px, py + 20], paddingBottomRight: [px + 40, py], maxZoom: want, animate: false });
  }
  function drawAll() {
    if(mapName) $('#layer').textContent=(S.all?(S.layer||'All markers'):MAPNAME[mapName])+'  ▾';
    allLayer.clearLayers(); if (!S.all || !mapName) return drawLegend();
    const b = map.getBounds().pad(0.1), list = M.filter(m =>
      (!S.layer || m.cat===S.layer) && (!S.hideFound || !S.got[m.i]) && m.alias==null && m.map === mapName && !markerOf.has(m.i) && b.contains(ll(m.x, m.y)));
    list.sort((a, c) => (a.kind === 'g' ? 0 : 1) - (c.kind === 'g' ? 0 : 1));
    // markers that would lie on top of each other at this zoom become one bubble with their number; the step's own never do
    const reach = SIZE, groups = [], grid = new Map(), cell = p => Math.floor(p.x / reach) + ':' + Math.floor(p.y / reach);
    for (const m of list) { const p = map.latLngToContainerPoint(ll(m.x, m.y)), cx = Math.floor(p.x / reach), cy = Math.floor(p.y / reach); let g = null;
      for (let dx = -1; dx <= 1 && !g; dx++) for (let dy = -1; dy <= 1 && !g; dy++) g = (grid.get((cx + dx) + ':' + (cy + dy)) || []).find(c => Math.hypot(c.p.x - p.x, c.p.y - p.y) < reach) || null;
      if (g) g.ms.push(m); else { g = { p, ms: [m] }; groups.push(g); const k = cell(p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(g); } }
    for (const g of groups.slice(0, 350)) { const m = g.ms[0];
      if (g.ms.length === 1) { explain(L.marker(ll(m.x, m.y), { icon: symIcon(m, true), title: m.title, m, zIndexOffset: -500 }).addTo(allLayer)); continue; }
      const at = L.latLngBounds(g.ms.map(m => ll(m.x, m.y))), n = g.ms.length;
      L.marker(map.containerPointToLatLng(g.p), { icon: L.divIcon({ className: 'cluster', iconSize: [SIZE, SIZE], html: `<b>${n}</b>` }), title: n + ' markers', ms: g.ms, zIndexOffset: -400 }).addTo(allLayer)
        .on('click', e => { // zoom in until they come apart; at the deepest zoom, or when they share one spot, list them
          const z = map.getBoundsZoom(at.pad(0.5), false), tight = map.project(at.getNorthEast(), MAXZOOM).distanceTo(map.project(at.getSouthWest(), MAXZOOM)) < reach;
          if (map.getZoom() < MAXZOOM && !tight) return map.setView(at.getCenter(), Math.min(MAXZOOM, Math.max(map.getZoom() + 1, z)), { animate: true });
          L.popup({ className: 'tip', closeButton: false, offset: [0, -SIZE / 2 + 4], maxWidth: 280, autoPanPaddingTopLeft: [12, 60], autoPanPaddingBottomRight: [60, 12] }).setLatLng(e.latlng)
            .setContent(`<b>${n} here</b>` + g.ms.slice(0, 12).map(m => `<span class="cl"><img src="icons/${m.f}.png" alt="">${esc(m.title)}</span>`).join('') + (n > 12 ? `<i>and ${n - 12} more</i>` : '')).openOn(map); }); }
    drawLegend();
  }
  map.on('moveend', drawAll);
  function pulse(mk) { const el = mk && mk.getElement(); if (!el) return; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
  function showSpot(m, pan) { // locate any marker from a list, even when it is not part of the current step
    if (!m.map) return;   // bought, dropped or handed over: it has no place on the map
    if (m.map!==mapName) {
      stepLayer.clearLayers(); pathLayer.clearLayers(); markerOf.clear(); spot.clearLayers(); map.closePopup();
      setMap(m.map); drawAll();
    }
    let mk = markerOf.get(m.i);
    if (!mk) { spot.clearLayers(); mk = explain(L.marker(ll(m.x, m.y), { icon: symIcon(m), zIndexOffset: 900, title: m.title, m }).addTo(spot)); }
    if (pan) map.setView(ll(m.x, m.y), Math.max(map.getZoom(), 5), { animate: true });
    setTimeout(() => pulse(mk), 300); drawLegend();
  }
  $('#layer').onclick=()=>{
    dialog.className='';
    dialog.innerHTML='<header><h2>Map layers</h2><button id="close" aria-label="Close">×</button></header>'+
      '<div id="results"><p>Keep this step on the map and show additional markers nearby.</p>'+
      '<label><input type="checkbox" id="hideFound"> Hide collected extras</label>'+
      [['off','This step only'],['','All nearby markers'],...Object.keys(MK.cats).sort().map(c=>[c,c])].map(([v,label])=>
      '<button class="result" data-layer="'+esc(v)+'"><span>'+esc(label)+'</span><b>'+((S.all?S.layer||'':'off')===v?'✓':'')+'</b></button>').join('')+'</div>';
    dialog.onclick=null;
    $('#close').onclick=()=>dialog.close();
    $('#hideFound').checked=!!S.hideFound;
    $('#hideFound').onchange=e=>{S.hideFound=e.target.checked;save();drawAll();};
    dialog.querySelectorAll('[data-layer]').forEach(b=>b.onclick=()=>{
      S.all=b.dataset.layer!=='off'; S.layer=S.all?b.dataset.layer:'';
      save(); drawAll(); dialog.close();
      if(S.tab==='settings')renderSettings();
    });
    dialog.showModal();
  };
  $('#recentre').onclick = () => { const s = currentStep(); if (s) { if (S.tab !== 'route') { S.tab = 'route'; render(); } else drawStep(s, true); } };
  $('#zin').onclick = () => map.zoomIn(1); $('#zout').onclick = () => map.zoomOut(1);
  function placeMapButton() { const r = $('#map').getBoundingClientRect(); ['#recentre', '#zout', '#zin'].forEach((id, k) => { const b = $(id); b.style.left = (r.right - 48) + 'px'; b.style.top = (r.bottom - 48 - k * 44) + 'px'; });
    ['#full', '#legendb', '#addpin'].forEach((id, k) => { const b = $(id); b.style.left = (r.right - 48 - k * 44) + 'px'; b.style.top = (r.top + 11) + 'px'; });
    $('#layer').style.maxWidth = Math.max(96, r.width - 158) + 'px';
    /* the legend never covers a small map: on a phone it opens below the map, over the step text */
    const lg = $('#legend'), small = r.width < 700 && innerHeight - r.bottom > 200;
    lg.style.left = (r.left + (small ? 8 : 12)) + 'px'; lg.style.top = (small ? r.bottom + 6 : r.top + 56) + 'px'; lg.style.width = small ? (r.width - 16) + 'px' : ''; lg.style.maxHeight = (small ? Math.max(160, innerHeight - r.bottom - 96) : Math.max(80, r.height - 68)) + 'px';
    const h = $('#maphint'); h.style.left = (r.left + 12) + 'px'; h.style.top = (r.bottom - 46) + 'px'; }
  addEventListener('resize', () => { placeMapButton(); map.invalidateSize(); });

  // ---------- rows ----------
  const artOf = m => { const c = CARDS.pages[CARDS.by[m.title]]; return c && c.img; };
  function rowHTML(m, sub, name) {
    const art = artOf(m), reference=m.cat==='NPCs';
    return `<button class="row${!reference && S.got[m.i] ? ' got' : ''}" data-i="${m.i}"><span class="tile" ${reference?'':'data-tick="'+m.i+'"'}><img ${art ? `class="art${/jpg$/.test(art) ? ' ph' : ''}" src="cards/${esc(art)}?v=${CARDS.v || 1}" loading="lazy"` : `src="icons/${m.f}.png"`} alt=""><span class="tick">&#10003;</span></span><span class="txt"><span class="name">${esc(name || m.title)}</span><span class="cat">${esc(sub || m.label)}</span></span></button>`;
  }
  function wireRows(root) {
    root.querySelectorAll('.row').forEach(r => r.onclick = e => {
      const m = M[+r.dataset.i];
      if (e.target.closest('[data-tick]')) { toggle(m); root.querySelectorAll('.row').forEach(x => x.classList.toggle('got', M[+x.dataset.i].cat!=='NPCs' && !!S.got[+x.dataset.i])); const mk = markerOf.get(m.i); if (mk) mk.setIcon(symIcon(m)); refreshCounts(); return; }
      showSpot(m, true); openCard(m);
    });
  }
  let refreshCounts = () => {};

  // ---------- cards: the wiki's picture and notes for a boss or an item ----------
  const cardOf = m => CARDS.pages[CARDS.by[m.title]] || null;
  function openCard(m) {
    const c = cardOf(m) || {intro:[],where:[],boss:m.cat==='Bosses'};
    const sh = $('#sheet'), para = a => a.map(p => p.startsWith('## ') ? `<h4>${esc(p.slice(3))}</h4>` : `<li>${esc(p)}</li>`).join('');
    const sec = (title, a) => a && a.length ? `<h3>${title}</h3><ul>${para(a)}</ul>` : '';
    const drops = DROPS[m.i] ? `<h3>Drops</h3><ul>${DROPS[m.i].map(i => `<li>${esc(M[i].title)}</li>`).join('')}</ul>` : '';
    sh.hidden = false;
    sh.innerHTML = `<div class="panel card"><button class="cx" aria-label="Close">&times;</button>
      ${c.img ? `<div class="cpic${c.boss ? ' boss' : ''}"><img src="cards/${esc(c.img)}?v=${CARDS.v || 1}" alt=""></div>` : ''}
      <h2>${esc(m.title)}</h2><div class="over">${esc(m.label)} &middot; ${esc(MAPNAME[m.map] || (MK.hold.includes(m.i)?'Roundtable Hold':'Starting inventory'))}</div>
      ${m.desc ? `<p class="cnote">${esc(m.desc)}</p>` : ''}
      ${c.intro.length ? c.intro.map(p => `<p>${esc(p)}</p>`).join('') : ''}
      ${c.boss ? sec('Key facts', c.facts) + drops + sec('Strategy', c.strat) : sec('Where to find', c.where)}
      <div class="seg cbtn">${m.map ? '<button class="btn" id="cmap">Show on map</button>' : ''}<button class="btn${S.got[m.i] ? ' on' : ''}" id="ctick">${S.got[m.i] ? '&#10003; ' : ''}${c.boss ? 'Defeated' : 'Collected'}</button></div>
      <p class="credit">Picture and text from the <a href="https://eldenring.wiki.fextralife.com/${encodeURIComponent(c.list || CARDS.by[m.title] || m.title).replace(/%20/g, '+')}" target="_blank" rel="noopener">Fextralife Elden Ring Wiki</a>.</p></div>`;
    const close = () => { sh.hidden = true; sh.innerHTML = ''; sh.onclick = null; };
    sh.onclick = e => { if (e.target === sh) close(); }; $('.cx', sh).onclick = close; if ($('#cmap')) $('#cmap').onclick = () => { close(); showSpot(m, true); };
    const dest=stepOf.get(owner(m.i));
    if (owner(m.i)!==m.i) {
      const hint=document.createElement('p');
      hint.className='credit';
      hint.textContent='Ticking this also marks '+M[owner(m.i)].title+' and its linked rewards.';
      $('.cbtn',sh).before(hint);
    }
    if (dest!=null) {
      const jump=document.createElement('button');
      jump.className='link wide';
      jump.textContent='Go to step '+(dest+1)+' · '+ROUTE[dest].title;
      jump.onclick=()=>{close();go(dest);};
      $('.cbtn',sh).after(jump);
    }
    if (m.cat==='NPCs') { $('#ctick').remove(); return true; }
    $('#ctick').onclick = () => { toggle(m); close(); if (S.tab === 'route') { renderRoute(); const mk = markerOf.get(m.i); if (mk) mk.setIcon(symIcon(m)); } else { document.querySelectorAll('.row').forEach(x => x.classList.toggle('got', M[+x.dataset.i].cat!=='NPCs' && !!S.got[+x.dataset.i])); refreshCounts(); } };
    return true;
  }

  // ---------- Route tab ----------
  // Every objective has its own tick. "Next step" moves on: a step with everything ticked is done; a step with open
  // objectives is remembered and comes back at the end of the route with only what is still open.
  // Rerouting: what you leave open is not parked until the end. It is offered again in every later step that passes
  // close to it ("Left open nearby", also drawn on the map), it is always reachable through the "open" counter in the
  // header, and whatever is still open at the very end comes back as its own steps.
  let noteFor = null, noteTimer = 0;   // the step whose empty note field was unfolded
  let openInfo = null, showOpen = false;   // openInfo: the objective whose wiki note is unfolded
  const NEAR = radius / 8192;                        // about 330 px on the 8192 px map: "you are passing by"
  const isOpen = m => !S.got[m.i] && !S.skip[m.i];
  const leftOpen = () => ROUTE.flatMap(s=>S.st[s.id]==='l'?dueOf(s).filter(isOpen):[]);
  function nearbyLeft(s) {
    const mine = new Set([...s.m, ...s.n]);
    return leftOpen().filter(m => m.map === s.map && !mine.has(m.i) && Math.hypot(s.x-m.x,s.y-m.y) <= NEAR);
  }
  function settle(i) { // a passed step is done exactly when nothing in it is open any more
    const st = stepOf.has(i) ? ROUTE[stepOf.get(i)] : null; if (!st || !S.st[st.id]) return;
    S.st[st.id] = dueOf(st).some(isOpen) ? 'l' : 'd';
  }
  // ---------- the Journey 2 plan: read-only sums over the save (PLAN.md section 03) ----------
  // What a second journey still has to bring, worked out from what is ticked. It never changes a tick.
  // J2ALT: the thing a second-journey stop gives -> the first-journey thing taken instead of it. The pairs are the
  // ones tools/journey.cjs plans (its advice lines and "second" list) and PLAN.md section 03 names.
  let showPlan = false;
  const J2ALT = [['Nepheli Loux Puppet', 'Dung Eater Puppet'], ['Mending Rune of the Fell Curse', 'Omen Set'], ["Millicent's Prosthesis", 'Rotten Winged Sword Insignia'],
    ['Warrior Jar Shard', 'Shard of Alexander'], ['Lacerating Crossed-Tree', 'Ash of War: Swift Slash'], ["Ansbach's Longbow", 'Ash of War: Swift Slash'], ['Retaliatory Crossed-Tree', 'Ash of War: Swift Slash'],
    ["Queelign's Greatsword", 'Fire Knight Queelign', 'Spirit Ashes'], ['Sword of Night', 'Swordhand of Night Jolan', 'Spirit Ashes'], ['Dragonbolt of Florissax', 'Flowerstone Gavel'], ['Ancient Dragon Florissax', 'Flowerstone Gavel'], ["Bayle's Tyranny", "Bayle's Flame Lightning"]];
  const j2alt = m => { const p = J2ALT.find(p => p[0] === m.title); return p ? M.find(x => x && x.title === p[1] && x.kind === 'g' && (!p[2] || x.cat === p[2])) || null : null; };
  function planData() {
    const passed = s => S.st[s.id] === 'd' || S.st[s.id] === 'l';
    // 1. first-journey objectives of the profile that are not ticked; "closed" = their stop closes at a point of no return already passed
    const closedBy = new Map(); for (const p of ROUTE) if (p.closes && passed(p)) for (const id of p.closes) if (!closedBy.has(id)) closedBy.set(id, p);
    const missing = [], chaptersOf = new Map(); let closed = 0, doubt = 0;
    ROUTE.forEach((s, k) => { if (s.journey || !inP(s)) return; const open = dueOf(s).filter(m => !S.got[m.i]); if (!open.length) return;
      const by = closedBy.get(s.id), unsure = !by && s.miss && S.st[s.id] === 'l';
      const c = chapter(s); if (!chaptersOf.has(c)) { chaptersOf.set(c, { name: c, rows: [], closed: 0 }); missing.push(chaptersOf.get(c)); }
      // the stop's warning usually names what is lost: then only those things are closed, the rest of the stop is still there
      const low = (s.miss || '').toLowerCase(), said = open.filter(m => low.includes(baseName(m.title).toLowerCase())), lost = m => by && (!said.length || said.includes(m));
      for (const m of open) { const gone = lost(m); chaptersOf.get(c).rows.push({ m, k, by: gone ? by : null, unsure: unsure && (!said.length || said.includes(m)) }); if (gone) { closed++; chaptersOf.get(c).closed++; } else if (unsure && (!said.length || said.includes(m))) doubt++; } });
    const total = missing.reduce((n, c) => n + c.rows.length, 0);
    // 2. the second-journey stops, made personal
    const alt = [], have = [];
    ROUTE.forEach((s, k) => { if (s.journey !== 2) return; for (const m of grabOf(s)) { const c = j2alt(m);
      if (S.got[m.i]) { if (c && !S.got[c.i]) alt.push({ m: c, k: stepOf.get(c.i) ?? k, s: ROUTE[stepOf.get(c.i) ?? k], swap: m }); else have.push(m); }
      else alt.push({ m, k, s, instead: c && S.got[c.i] ? c : null }); } });
    const seen = new Set(), alts = alt.filter(a => !seen.has(a.m.i) && seen.add(a.m.i));
    // 3. remembrances: one reward per boss and journey; every further one costs a duplication (ten in all, as the Roundtable checklist plans them)
    const ex = new Map(); for (const i of MK.hold) { const m = M[i]; if (!/remembrance/i.test(m.desc)) continue; const key = m.desc.split('Hold. ').at(-1).replace(/^MISSABLE /, '').replace(/:SOTE|\.$/g, ''); if (!ex.has(key)) ex.set(key, []); ex.get(key).push(m); }
    const groups = [...ex].map(([name, items]) => ({ name, items, got: items.filter(m => S.got[m.i]).length, plan: HOLDCOPIES.get(items[0].i) || 0 }));
    const DUPS = [...HOLDCOPIES.values()].reduce((a, b) => a + b, 0), used = groups.reduce((n, g) => n + Math.max(0, g.got - 1), 0); let left = Math.max(0, DUPS - used);
    const dupsLeft = left;
    for (const g of groups) { g.open = g.items.filter(m => !S.got[m.i]); g.now = g.got ? 0 : Math.min(1, g.open.length); g.dup = 0; }
    // the duplications still free go where the checklist planned them first, then to whoever has rewards left
    for (const g of [...groups].sort((a, b) => b.plan - a.plan)) { const want = Math.min(g.open.length - g.now, g.plan ? Math.max(0, g.plan - Math.max(0, g.got - 1)) : 0, left); g.dup = want; left -= want; }
    for (const g of groups) { const want = Math.min(g.open.length - g.now - g.dup, left); if (want > 0) { g.dup += want; left -= want; } }
    for (const g of groups) g.later = g.open.length - g.now - g.dup;
    const rem = { groups, open: groups.reduce((n, g) => n + g.open.length, 0), now: groups.reduce((n, g) => n + g.now + g.dup, 0), later: groups.reduce((n, g) => n + g.later, 0), dupsLeft, DUPS, third: groups.filter(g => g.later > 1).length };
    return { missing, total, closed, doubt, alts, have, rem };
  }
  const planCount = () => { const d = planData(); return d.alts.length + d.rem.later + d.closed; };
  function renderPlan() {
    const d = planData(), cur = currentStep(), at = cur ? ROUTE.indexOf(cur) + 1 : ROUTE.length, another = d.alts.length + d.rem.later + d.closed;
    const row = (m, sub, k, tag) => '<div class="j2row"><button class="j2main" data-j2i="' + m.i + '"><img src="icons/' + m.f + '.png" alt=""><span><b>' + esc(m.title) + '</b>' + (tag ? '<i>' + esc(tag) + '</i>' : '') + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></button>' + (k != null && k >= 0 ? '<button class="j2go" data-j2go="' + k + '" aria-label="Go to step ' + (k + 1) + '">Step ' + (k + 1) + ' &rsaquo;</button>' : '') + '</div>';
    const head = '<div class="j2figs"><div><b>' + at + ' <small>of ' + ROUTE.length + '</small></b><span>Walkthrough &middot; ' + Math.round(doneCount() / (profTotal() || 1) * 100) + '% of ' + esc(profName()) + '</span></div><div><b>' + d.total + '</b><span>Things missing' + (d.closed ? ' &middot; ' + d.closed + ' closed' : '') + '</span></div><div><b>' + another + '</b><span>Need another journey</span></div></div>';
    const sec1 = '<div class="over sec qh"><span>Still missing from Journey 1</span><span>' + d.total + '</span></div>' + (d.total ? '<p class="credit">Of the ' + esc(profName()) + ' profile, in route order. ' + (d.closed ? d.closed + ' can no longer be had this journey: they move to Journey 2. ' : '') + (d.doubt ? d.doubt + ' sit in a stop with a warning that you moved past: check its note. ' : '') + 'Open a chapter to see its things.</p>' +
      d.missing.map((c, n) => '<details class="guide j2ch" data-j2c="' + n + '"><summary>' + esc(c.name) + ' &middot; ' + c.rows.length + (c.closed ? ' &middot; <em>' + c.closed + ' closed</em>' : '') + '</summary><div class="j2list"></div></details>').join('') : '<p class="lead">Nothing is missing. Every objective of the ' + esc(profName()) + ' profile in the first journey is ticked.</p>');
    const sec2 = '<div class="over sec qh"><span>Alternate rewards</span><span>' + d.alts.length + '</span></div>' + (d.alts.length ? '<p class="credit">One choice per journey. These are the ones your first journey leaves' + (d.have.length ? '; ' + d.have.length + ' you already hold' : '') + '.</p>' +
      d.alts.map(a => row(a.m, a.swap ? 'You took ' + a.swap.title + ' this journey, so this is the one left for the next.' : (a.s.text[0] || a.s.miss || '') , a.k, a.swap ? 'Swapped' : a.instead ? 'Instead of ' + a.instead.title : '')).join('') : '<p class="lead">You hold every alternate reward. No second journey is needed for them.</p>');
    const r = d.rem, sec3 = '<div class="over sec qh"><span>Remembrance rewards</span><span>' + r.open + '</span></div>' + (r.open ? '<p class="credit">' + r.open + ' of 51 not taken. A boss gives one reward per journey; every further one costs a duplication. ' + r.dupsLeft + ' of ' + r.DUPS + ' duplications are still free by your ticks, so ' + r.now + ' more fit into this journey and ' + r.later + ' wait for Journey 2.' + (r.third ? ' ' + r.third + (r.third > 1 ? ' bosses keep' : ' boss keeps') + ' more than one reward open: the second journey gives one of them, the other needs a duplication there or a third journey.' : '') + ' The count assumes all ten duplications of the Roundtable checklist can be reached.</p>' +
      r.groups.filter(g => g.open.length).map(g => '<div class="j2grp"><span>' + esc(g.name) + '</span><span>' + (g.later ? 'Journey 2: ' + g.later : 'This journey') + (g.dup ? ' &middot; duplicate ' + (g.dup === 1 ? 'once' : g.dup + ' times') : '') + '</span></div>' + g.open.map((m, n) => row(m, n < g.now + g.dup ? (n < g.now ? 'This journey, with the remembrance' : 'This journey, with a duplication') : 'One reward per journey without a duplication', null, n < g.now + g.dup ? '' : 'Journey 2')).join('')).join('') +
      '<button class="link wide" id="j2hold">Roundtable checklist &rsaquo;</button>' : '<p class="lead">All 51 remembrance rewards are taken.</p>');
    listPage('Journey 2 plan', 'Worked out from your ticks. Nothing here changes them.', '<button class="back">&lsaquo; Back to the route</button>' + head + sec2 + sec3 + sec1);
    const pane = $('#pane'), back = () => { showPlan = false; renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
    $('.back', pane).onclick = back;
    const wire = root => { root.querySelectorAll('[data-j2i]').forEach(b => b.onclick = () => showSpot(M[+b.dataset.j2i], true)); root.querySelectorAll('[data-j2go]').forEach(b => b.onclick = () => go(+b.dataset.j2go)); };
    wire(pane);
    pane.querySelectorAll('.j2ch').forEach(x => x.ontoggle = () => { const box = $('.j2list', x); if (!x.open || box.childElementCount) return; const c = d.missing[+x.dataset.j2c];
      box.innerHTML = c.rows.map(o => row(o.m, ROUTE[o.k].title + (o.by ? ' · closed at ' + o.by.title : o.unsure ? ' · ' + ROUTE[o.k].miss : ''), o.k, o.by ? 'Closed this journey' : o.unsure ? 'Check' : '')).join(''); wire(box); });
    const h = $('#j2hold', pane); if (h) h.onclick = () => { showPlan = false; S.tab = 'collection'; openCat = '@hold'; save(); render(); };
  }
  function renderOpen() {
    const all = leftOpen(), by = new Map(); for (const m of all) { const k = stepOf.get(m.i); if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
    const html = [...by.keys()].sort((a, b) => a - b).map(k => `<div class="over sec qh"><span>${esc(ROUTE[k].title)}</span><span>${by.get(k).length}</span></div>` + by.get(k).map(m => rowHTML(m, m.desc || m.label)).join('')).join('');
    listPage('Left open', all.length + ' objectives from steps you moved past', '<button class="back">&lsaquo; Back to the route</button>' + (html || '<p class="lead">Nothing is open. Everything in the steps behind you is ticked.</p>'));
    $('.back').onclick = () => { showOpen = false; renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
    refreshCounts = () => { all.forEach(m => settle(m.i)); save(); const y = $('.list').scrollTop; renderOpen(); $('.list').scrollTop = y; };
  }
  function checkHTML(m, sub) {
    // the symbol already says what kind of thing it is; the second line is only for what the name cannot say
    const note = [typeof sub === 'string' ? sub : '', DROPS[m.i] ? (m.cat === 'Bosses' ? 'Drops ' : 'Includes ') + DROPS[m.i].map(i => baseName(M[i].title)).join(', ') : ''].filter(Boolean).join(' · ');
    return `<button class="chk${S.got[m.i] ? ' got' : ''}${S.skip[m.i] && !S.got[m.i] ? ' gone' : ''}" data-i="${m.i}"><img class="ci" data-pan="${m.i}" src="icons/${m.f}.png" alt=""><span class="cn">${note ? `<span class="nm">${esc(m.title)}</span><small>${esc(note)}</small>` : esc(m.title)}</span><span class="box" data-tick="1" aria-hidden="true"></span></button>${openInfo === m.i ? `<div class="info">${esc(m.desc || "The wiki map has no extra note for this one.")}${DROPS[m.i] ? `<br><br>${m.cat === 'Bosses' ? 'Drops, ticked together with the boss' : 'Ticked together with it'}: ${esc(DROPS[m.i].map(i => M[i].title).join(', '))}.` : ''}${cardOf(m) ? `<button class="link more" data-card="${m.i}">Picture and details &rsaquo;</button>` : ''}${S.got[m.i] ? '' : `<button class="link more" data-skip="${m.i}">${S.skip[m.i] ? 'Bring it back' : 'Not for me: forget this one'}</button>`}</div>` : ""}`;
  }
  const shot = (f, cls) => f ? `<img class="shot ${cls || ''}" loading="lazy" src="walk/${esc(f)}" alt="">` : '';
  function zoomPicture(src) { const sh = $('#sheet'); sh.hidden = false; sh.innerHTML = `<img class="bigshot" src="${src}" alt="">`; sh.onclick = () => { sh.hidden = true; sh.innerHTML = ''; }; }
  const chapter = s => s.region.split(' · meeting')[0];
  const phase = s => s.journey===2 ? 'Journey 2' : s.game==='dlc' ? 'Shadow of the Erdtree' : 'Lands Between';
  const normalize = t => t.normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').toLowerCase();
  const markers = s => [...s.m,...s.n,...(s.sell||[]),...(s.farm||[])];
  const index = ROUTE.map(s=>normalize([s.title,chapter(s),s.place?.title,...markers(s).map(i=>M[i].title)].join(' ')));
  const chapters = [];
  ROUTE.forEach((s,i)=>{
    const label=chapter(s);
    if (chapters.at(-1)?.label!==label) chapters.push({label,start:i,phase:phase(s)});
    chapters.at(-1).end=i;
  });
  const glyph = path => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
  const symbols = {
    route:'M5 21l4-7 6 4 4-9 M4 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M7 9v4 M16 4h5v5',
    bosses:'M3 3l4 1 13 16M4 7l-1-4m1 4 10 10m-2 1 6-6m-2-4 4-5 1 4-4 4M8 14l-5 6m3-8 6 6',
    collection:'M3 9V6l9-4 9 4v12l-9 4-9-4V9l9 4 9-4M12 13v9M4 6l8 4 8-4',
    quests:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    materials:'M12 2l7 7-3 10-4 3-5-5-2-8zM12 2l-2 9 2 11m-7-13 5 2 9-2',
    settings:'M3 6h8m4 0h6M3 12h3m4 0h11M3 18h11m4 0h3M11 4h4v4h-4zM6 10h4v4H6zM14 16h4v4h-4z',
    list:'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
    star:'M6 3h12v18l-6-5-6 5z'
  };
  const dialog = document.createElement('dialog');
  dialog.id='atlas';
  document.body.append(dialog);
  S.marks ||= {};
  function go(i) {
    if (!ROUTE[i]) return;
    dialog.close();
    S.cursor=ROUTE[i].id;
    S.tab='route'; keptTab=null; showOpen=false; showPlan=false; openInfo=null; peek=null;
    const url=new URL(location.href);
    url.searchParams.delete('step'); url.searchParams.delete('tab');
    history.replaceState(null,'',url);
    save(); render();
    $('#pane').scrollTop=0;
    $('.body').scrollTop=0;
  }
  function toolbar(s) {
    const i=ROUTE.indexOf(s);
    return '<div class="tools"><button id="browse">'+glyph(symbols.list)+'Jump to</button><button id="read">'+glyph(symbols.quests)+'Guides</button>'+
      (s?'<button id="mark" aria-label="Bookmark step" aria-pressed="'+!!S.marks[s.id]+'">'+glyph(symbols.star)+'</button><button id="prev" aria-label="Previous step" '+(i?'':'disabled')+'>‹</button><button id="forward" aria-label="Next without completing" '+(i===ROUTE.length-1?'disabled':'')+'>›</button>':'')+'</div>';
  }
  function wireTools(s) {
    $('#browse').onclick=()=>atlas();
    $('#read').onclick=()=>atlas('Walkthrough');
    if (!s) return;
    $('#mark').onclick=e=>{
      if (S.marks[s.id]) delete S.marks[s.id]; else S.marks[s.id]=true;
      e.currentTarget.setAttribute('aria-pressed',!!S.marks[s.id]); save();
    };
    $('#prev').onclick=()=>go(ROUTE.indexOf(s)-1);
    $('#forward').onclick=()=>go(ROUTE.indexOf(s)+1);
  }
  let library;
  async function atlas(mode='Chapters') {
    const reading=['Progress','Walkthrough','Places'].includes(mode);
    const modes=reading?['Progress','Walkthrough','Places']:['Chapters','Steps','Unfinished','Saved','Later'];
    dialog.className='';
    dialog.innerHTML='<header><h2>'+(reading?'Fextralife guides':'Route index')+'</h2><button aria-label="Close" id="close">×</button></header><div class="modes">'+modes.map(t=>'<button data-mode="'+t+'">'+t+'</button>').join('')+'</div><input type="search" aria-label="Search" placeholder="'+(reading?'Find an area, dungeon or item':'Step number, chapter, boss or item')+'"><div id="results"></div>';
    if (!dialog.open) dialog.showModal();
    $('#close').onclick=()=>dialog.close();
    const results=$('#results'), input=$('input',dialog);
    const current=ROUTE.indexOf(currentStep());
    const row=(i,s)=>'<button class="result'+(inP(s)?'':' outp')+'" data-go="'+i+'"><em>'+(i+1)+'</em><span>'+esc(s.title)+'<small>'+(inP(s)?'':'Outside '+esc(profName())+' · ')+esc(chapter(s))+(S.notes[s.id]?' · ✎ '+esc(S.notes[s.id].replace(/\s+/g,' ').slice(0,60)):'')+'</small></span><b>'+(S.later[s.id]?'↺':S.st[s.id]==='d'?'✓':S.marks[s.id]?'◆':i===current?'●':'›')+'</b></button>';
    const group=()=>library.map((p,i)=>p.group===mode?i:-1).filter(i=>i>=0);
    function display(){
      const query=normalize(input.value.trim());
      const terms=query.split(/\s+/);
      dialog.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
      let html='';
      if (reading) {
        if (!library) return;
        if (S.page!=null && library[S.page]?.group===mode && !query) html='<button class="resume" data-page="'+S.page+'">Continue · '+esc(library[S.page].title)+'</button>';
        for(const i of group()){
          const p=library[i];
          if (query && !terms.every(t=>(p.search??=normalize([p.title,p.region,...p.body].join(' '))).includes(t))) continue;
          html+='<button class="result" data-page="'+i+'"><span>'+esc(p.title)+'<small>'+esc(p.region||p.group)+'</small></span><b>›</b></button>';
        }
      } else if(mode==='Chapters' && !query) {
        const first=ROUTE.findIndex(s=>S.st[s.id]!=='d'&&inP(s));
        if(first>=0) html='<button class="resume" data-go="'+first+'">First unfinished · '+(first+1)+' · '+esc(ROUTE[first].title)+'</button>';
        const back=ROUTE.filter(s=>S.later[s.id]).length;
        if(back) html+='<button class="resume" data-mode="Later">Return visits · '+back+'</button>';
        html+='<button class="resume" data-plan="1">Journey 2 plan · '+planCount()+' for another journey</button>';
        let prev='';
        for (const c of chapters) {
          if (prev!==c.phase) html+='<h3>'+esc(prev=c.phase)+'</h3>';
          const list=ROUTE.slice(c.start,c.end+1);
          const plist=list.filter(inP);
          html+='<button class="result'+(plist.length?'':' outp')+'" data-go="'+(plist.length?ROUTE.indexOf(plist[0]):c.start)+'"><em>'+(c.start+1)+'</em><span>'+esc(c.label)+'<small>'+(plist.length?plist.filter(s=>S.st[s.id]==='d').length+' / '+plist.length+' complete'+(plist.length<list.length?' · '+(list.length-plist.length)+' outside '+esc(profName()):''):'Outside '+esc(profName())+' · '+list.length+' stops')+'</small></span><b>›</b></button>';
        }
      } else ROUTE.forEach((s,i)=>{
        if(mode==='Unfinished' && (S.st[s.id]==='d' || !inP(s)) || mode==='Saved' && !S.marks[s.id] || mode==='Later' && !S.later[s.id]) return;
        const hay=S.notes[s.id]?index[i]+' '+normalize(S.notes[s.id]):index[i];   // your own notes are searched too
        if (/^#?\d+$/.test(query)? i+1===Number(query.replace('#','')) : terms.every(t=>hay.includes(t))) html+=row(i,s);
      });
      results.innerHTML=html||(mode==='Later'&&!query?'<p>No return visits. Tap Later on a step to come back to it; its ticks stay as they are.</p>':'<p>No matches. Try another search or tab.</p>');
      results.scrollTop=0;
    }
    function article(i) {
      const p=library[i], pages=group(), at=pages.indexOf(i);
      S.page=i; save();
      const title=normalize(p.title).replace(/^the /,'');
      const matches=ROUTE.flatMap((s,k)=>index[k].includes(title)||s.guide?.some(g=>g.title===p.title)?[k]:[]);
      results.innerHTML='<article><button class="link" data-back>‹ All sections</button><h2>'+esc(p.title)+'</h2>'+
        (matches.length?'<details><summary>Related route steps ('+matches.length+')</summary>'+matches.map(k=>row(k,ROUTE[k])).join('')+'</details>':'')+
        p.body.map(t=>t.startsWith('## ')?'<h3>'+esc(t.slice(3))+'</h3>':'<p>'+esc(t)+'</p>').join('')+
        '<a target="_blank" rel="noopener" href="https://eldenring.wiki.fextralife.com'+esc(p.href)+'">Fextralife ↗</a></article><div class="modes">'+
        (at?'<button data-page="'+pages[at-1]+'">‹ Previous</button>':'')+(at+1<pages.length?'<button data-page="'+pages[at+1]+'">Next section ›</button>':'')+'</div>';
      results.scrollTop=0;
    }
    dialog.onclick=e=>{
      const b=e.target.closest('button'); if (!b) return;
      if (b.dataset.mode){mode=b.dataset.mode;input.value='';display();}
      if (b.hasAttribute('data-back')) display();
      if (b.hasAttribute('data-go')) go(+b.dataset.go);
      if (b.hasAttribute('data-plan')) { dialog.close(); S.tab='route'; keptTab=null; showOpen=false; showPlan=true; save(); render(); $('#pane').scrollTop=0; }
      if (b.hasAttribute('data-page')) article(+b.dataset.page);
    };
    input.oninput=display;
    input.onkeydown=e=>{if(e.key==='Enter') $('.result',results)?.click();};
    if (reading && !library) {
      results.textContent='Loading guides…';
      library=await json('data/guides.json',null);
      if(!results.isConnected)return;
      if(!library){results.textContent='Guides unavailable. Reconnect and try again.';return;}
    }
    display();
  }

  function renderRoute() {
    if (showPlan) return renderPlan();
    if (showOpen) return renderOpen();
    const pane = $('#pane'), s = currentStep(), total = ROUTE.length, dn = doneCount(), ptotal = profTotal() || 1;
    if (!s) { stepLayer.clearLayers(); pathLayer.clearLayers(); markerOf.clear(); spot.clearLayers(); pane.innerHTML = `${toolbar(null)}<div class="listhead"><h1>Route complete</h1></div><div class="list"><p class="lead">Every step is done.</p>${S.hist.length ? '<button class="link wide" id="undo">&#8630; Undo the last step</button>' : ''}</div>`;
      wireTools(null); const u = $('#undo', pane); if (u) u.onclick = () => { const id = S.hist.pop(); delete S.st[id]; save(); renderRoute(); const c = currentStep(); if (c) drawStep(c, true); }; return; }
    const keep = $('.body', pane) ? $('.body', pane).scrollTop : 0;
    const pos = ROUTE.indexOf(s) + 1, grab = grabOf(s), extra = extraOf(s), nx = nextAfter(s), open = grab.filter(isOpen).length, dueP = dueOf(s), openP = dueP.filter(isOpen).length;
    // what the step is about, and what merely lies close to its path
    const own = new Set(s.m), here = grab.filter(m => own.has(m.i)), onway = grab.filter(m => !own.has(m.i)), got = l => l.filter(m => S.got[m.i]).length, due = l => l.filter(m => !S.skip[m.i] || S.got[m.i]).length;
    const para = s.text.length ? s.text : ['Explore this place and pick up everything listed below.'];
    // long wiki text: s.show = [from, to) is shown, the paragraphs before and after it are folded, never left out
    const show = s.show || [0, para.length], paras = l => l.map(p => p.startsWith('## ') ? `<h3>${esc(p.slice(3))}</h3>` : `<p>${esc(p)}</p>`).join('');
    const fold = (a, b, label) => b > a ? `<details class="guide wfold"><summary>${label} &middot; ${b - a} paragraph${b - a > 1 ? 's' : ''}</summary>${paras(para.slice(a, b))}</details>` : '';
    const back = nearbyLeft(s), openAll = leftOpen().length;
    /* point of no return: the earlier stops that close once this step is done (route.json "closes") */
    const closing = (s.closes || []).map(id => ROUTE.findIndex(x => x.id === id)).filter(i => i >= 0), unsafe = closing.filter(i => S.st[ROUTE[i].id] !== 'd');
    const noReturn = closing.length ? `<details class="guide noreturn"${unsafe.length ? ' open' : ''}><summary>Point of no return &middot; ${closing.length - unsafe.length} of ${closing.length} secured</summary><p class="soldnote">${unsafe.length ? 'These stops close once you do this step. Finish them first, or go on knowingly.' : 'Every stop that closes here is done.'}</p>${unsafe.map(i => `<button class="nr" data-nr="${i}"><em>${i + 1}</em><span>${esc(ROUTE[i].title)}<small>${esc(ROUTE[i].miss || '')}</small></span><b>&rsaquo;</b></button>`).join('')}</details>` : '';
    pane.innerHTML = `
      ${toolbar(s)}<div class="head">
        <div class="steprow"><span class="over gold">Step ${pos} of ${total}${s.journey===2?' · NG+':''}</span><span style="display:flex;align-items:center">${openAll ? `<button class="chip" id="openb">${openAll} open</button>` : ''}<span class="meta">${Math.round(dn / ptotal * 100)}%</span></span></div>
        <div class="bar"><i style="width:${dn / ptotal * 100}%"></i></div>
        <h1 class="title">${esc(s.title)}</h1>
        ${s.region ? `<div class="reg">${esc(s.region)}${s.area && s.area!==s.title && s.area!==s.region ? ' &middot; '+esc(s.area) : ''}</div>` : ''}
        ${S.profile === 'comp' ? '' : `<button class="ptag${inP(s) ? '' : ' out'}" id="ptag">${esc(profName())} &middot; ${inP(s) ? dn + ' of ' + profTotal() + ' stops' : 'this stop is outside the profile'}</button>`}
        </div><div class="body">
        ${s.advice ? `<aside><strong>${s.journey===2?'Journey 2':'Route note'}</strong>${esc(s.advice)}</aside>` : ''}
        ${noReturn}
        ${s.id==='rm:w49-6'||s.id==='rm:d20-64'||s.id==='rm:w15-72'?'<button class="link wide" id="hold">Roundtable checklist ›</button>':''}
        ${s.journey===2||/^(Endings|New Game Plus Preparation)$/.test(s.region)?'<button class="link wide" id="j2plan">Journey 2 plan ›</button>':''}
        ${s.travel ? `<div class="travel">Nearest grace · <b>${esc(s.travel)}</b></div>` : ''}
        <div class="sechead"><span class="over">Walkthrough</span>${dueP.length ? `<button class="link" id="jump">To do &middot; ${dueP.length - openP} of ${dueP.length} &darr;</button>` : ''}</div>
        <div class="dir">${shot(s.imgs[0], 'lead')}${s.card != null && cardOf(M[s.card]) && cardOf(M[s.card]).img ? `<img class="shot lead cardlead${cardOf(M[s.card]).boss ? '' : ' item'}" data-card="${s.card}" loading="lazy" src="cards/${esc(cardOf(M[s.card]).img)}?v=${CARDS.v || 1}" alt="">` : ''}${fold(0, show[0], 'The way here')}${paras(para.slice(show[0], show[1]))}${fold(show[1], para.length, 'More from the wiki')}${s.imgs.length > 1 ? `<div class="strip">${s.imgs.slice(1).map(f => shot(f, 'thumb')).join('')}</div>` : ''}</div>
        ${s.place && (s.place.walk.length || s.place.notes.length || s.place.img) ? `<div class="over sechead">${esc(s.place.title)} in detail</div><div class="dir">${shot(s.place.img, 'lead')}${s.place.walk.map(p => p.startsWith('## ') ? `<h3>${esc(p.slice(3))}</h3>` : `<p>${esc(p)}</p>`).join('')}${s.place.notes.length ? `<h3>Notes</h3><ul>${s.place.notes.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>` : ''}
        ${(s.guide || []).map(g => `<details class="guide"><summary>Wiki walkthrough: ${esc(g.title)}</summary><div class="dir">${g.text.map(p => `<p>${esc(p)}</p>`).join('')}</div></details>`).join('')}
        ${(s.tips || []).length ? `<details class="guide"><summary>Completion sheet notes &middot; ${s.tips.length}</summary><div class="dir">${s.tips.map(g => `<h3>${esc(g.title)}</h3>${g.text.map(p => `<p>${esc(p)}</p>`).join('')}`).join('')}</div></details>` : ''}
        ${(s.links || []).length ? `<div class="steplinks">${s.links.map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.t)} &rsaquo;</a>`).join('')}</div>` : ''}
        ${s.miss ? `<div class="miss"><b>Missable:</b> ${esc(s.miss)}</div>` : ''}
        ${grab.length ? `<div class="sechead" id="todo"><span class="over">Here &middot; ${got(here)} of ${due(here)}</span>${grab.length > 1 ? `<button class="link" id="allb">${open ? 'Tick all' : 'Untick all'}</button>` : ''}</div>
        ${here.map(checkHTML).join('')}` : ''}
        ${onway.length ? `<div class="sechead"><span class="over">Nearby &middot; ${got(onway)} of ${due(onway)}</span></div>${onway.map(checkHTML).join('')}` : ''}
        ${(s.sell || []).length ? `<details class="guide sold"${S.soldOpen ? ' open' : ''}><summary>Sold here &middot; ${s.sell.filter(i => S.got[i]).length} of ${s.sell.length} bought</summary><p class="soldnote">Buy these when you can afford them. They do not hold the step open.</p>${s.sell.map(i => checkHTML(M[i], M[i].desc.replace(/^Sold by .*? for /, '').replace(/.$/, ''))).join('')}</details>` : ''}
${(s.farm || []).length ? `<details class="guide farm"${S.farmOpen ? ' open' : ''}><summary>Found or farmed around here &middot; ${s.farm.filter(i => S.got[i]).length} of ${s.farm.length}</summary><p class="soldnote">Mostly drops from ordinary enemies and class starting gear. They do not hold the step open.</p>${s.farm.map(i => checkHTML(M[i], M[i].desc.length > 70 ? M[i].desc.slice(0, 68).replace(/\s+\S*$/, '') + ' ...' : M[i].desc)).join('')}</details>` : ''}
        ${back.length ? `<div class="sechead"><span class="over warn">Left open nearby &middot; ${back.length}</span></div>${back.map(m => checkHTML(m, 'from ' + ROUTE[stepOf.get(m.i)].title)).join('')}` : ''}
        ${extra.length ? `<button class="link wide" id="xt">${S.extras ? 'Hide' : 'Show'} ${extra.length} nearby materials</button>${S.extras ? extra.map(checkHTML).join('') : ''}` : ''}
        <details class="guide note" id="noted"${noteFor === s.id || S.notes[s.id] ? ' open' : ''}><summary>Your note${S.notes[s.id] ? ' &middot; saved' : ''}</summary><textarea id="note" rows="3" maxlength="2000" aria-label="Your note for this step" placeholder="Anything to remember about this stop">${esc(S.notes[s.id] || '')}</textarea></details>
      </div>
      <div class="foot">
        <div class="go"><button class="later" id="later" aria-pressed="${!!S.later[s.id]}" aria-label="${S.later[s.id] ? 'Marked as a return visit. Tap to unmark' : 'Come back later'}">${S.later[s.id] ? '&#8634; Later' : 'Later'}</button><button class="done">${openP ? `Next step<small>${openP} left open</small>` : 'Done'}</button></div>
        <div class="undo"><span class="next">${nx ? `Next: <b>${esc(nx.title)}</b>${nx.boss ? '<em>Boss</em>' : ''}` : Object.values(S.st).some(v => v === 'l' || v === 's') ? 'Next: what you left open' : 'Last step'}</span>${S.hist.length ? '<button id="undo">&#8630; Undo</button>' : ''}</div>
      </div>`;
    if ($('#hold')) $('#hold').onclick=()=>{S.tab='collection';openCat='@hold';save();render();};
    if ($('#j2plan')) $('#j2plan').onclick=()=>{showPlan=true;renderRoute();$('#pane').scrollTop=0;};
    wireTools(s); $('.body', pane).scrollTop = keep;
    pane.querySelectorAll('.chk').forEach(r => r.onclick = e => {
      const m = M[+r.dataset.i];
      if (!e.target.closest('[data-tick]')) { openInfo = openInfo === m.i ? null : m.i; renderRoute(); if (openInfo != null) showSpot(m, true); return; }   // the row explains it and finds it on the map
      toggle(m);   // the box ticks it
      const mk = markerOf.get(m.i); if (mk) mk.setIcon(symIcon(m));
      renderRoute();
    });
    pane.querySelectorAll('[data-card]').forEach(b => b.onclick = () => openCard(M[+b.dataset.card]));
    const sd = $('.sold', pane); if (sd) sd.ontoggle = () => { S.soldOpen = sd.open ? 1 : 0; };
    const fd = $('.farm', pane); if (fd) fd.ontoggle = () => { S.farmOpen = fd.open ? 1 : 0; };
    pane.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => { const i = +b.dataset.skip; if (S.skip[i]) delete S.skip[i]; else S.skip[i] = 1; openInfo = null; settle(i); save(); renderRoute(); });
    const allb = $('#allb', pane); if (allb) allb.onclick = () => { grab.forEach(m => { if (S.skip[m.i]) return; if (open) S.got[m.i] = 1; else delete S.got[m.i]; }); grab.forEach(m => settle(m.i)); save(); renderRoute(); drawStep(s, false); };
    const xt = $('#xt', pane); if (xt) xt.onclick = () => { S.extras = !S.extras; save(); renderRoute(); drawStep(s, false); };
    pane.querySelectorAll('[data-nr]').forEach(b => b.onclick = () => go(+b.dataset.nr));
    const ob = $('#openb', pane); if (ob) ob.onclick = () => { showOpen = true; renderRoute(); };
    const jump = $('#jump', pane); if (jump) jump.onclick = () => $('#todo', pane).scrollIntoView({ behavior: 'smooth', block: 'start' });
    pane.querySelectorAll('.shot:not(.cardlead)').forEach(im => im.onclick = () => zoomPicture(im.src));
    $('.done', pane).onclick = () => finish(s, openP ? 'l' : 'd');
    // what the profile does not ask for is shown, only quieter; in Absolute 100% the shop and farm lists count
    if (S.profile !== 'comp') { const dueSet = new Set(dueP.map(m => m.i)); pane.querySelectorAll('#todo ~ .chk, .body > .chk').forEach(r => { if (!r.closest('details') && !dueSet.has(+r.dataset.i) && M[+r.dataset.i].kind === 'g') r.classList.add('nodue'); });
      if (S.profile === 'abs') pane.querySelectorAll('.soldnote').forEach(p => p.textContent = p.textContent.replace('They do not hold the step open.', 'In Absolute 100% they hold the step open.')); }
    const pt = $('#ptag', pane); if (pt) pt.onclick = () => { S.tab = 'settings'; save(); render(); };
    // "Later": a return visit. Nothing is ticked or completed; the step waits under Jump to > Later.
    $('#later', pane).onclick = () => { if (S.later[s.id]) { delete S.later[s.id]; save(); renderRoute(); return; } S.later[s.id] = 1; const i = ROUTE.indexOf(s); if (ROUTE[i + 1]) go(i + 1); else { save(); renderRoute(); } };
    const nt = $('#note', pane), nd = $('#noted', pane);
    nt.oninput = () => { if (nt.value.trim()) S.notes[s.id] = nt.value; else delete S.notes[s.id]; $('summary', nd).textContent = 'Your note' + (S.notes[s.id] ? ' · saved' : ''); clearTimeout(noteTimer); noteTimer = setTimeout(save, 400); };
    nt.onblur = () => { clearTimeout(noteTimer); save(); };
    nd.ontoggle = () => { noteFor = nd.open ? s.id : null; };
    const u = $('#undo', pane); if (u) u.onclick = () => { const id = S.hist.pop(); delete S.st[id]; S.cursor=id; peek = null; openInfo = null; save(); renderRoute(); drawStep(currentStep(), true); };
  }
  function finish(s, how) {
    $('#pane').scrollTop = 0;
    if (peek != null) { history.replaceState(null,'',location.pathname); keptTab=null; }
    S.cursor = nextAfter(s)?.id;
    S.hist = S.hist.filter(id=>id!==s.id);
    peek = null;
    if (how === 'd') delete S.later[s.id];
    showOpen = false; S.st[s.id] = how; if (S.hist[S.hist.length - 1] !== s.id) S.hist.push(s.id); if (S.hist.length > 200) S.hist.shift();
    save(); openInfo = null; const b = $('.body'); if (b) b.scrollTop = 0; renderRoute(); const n = currentStep(); if (n) drawStep(n, true);
  }
  function focusRow(i) { if (openInfo !== i && M[i].kind === 'g') { openInfo = i; if (S.tab === 'route') renderRoute(); } const r = $(`.chk[data-i="${i}"], .row[data-i="${i}"]`); if (r) { r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 900); } pulse(markerOf.get(i)); }

  // ---------- list tabs ----------
  function listPage(title, sub, inner) { $('#pane').innerHTML = `<div class="listhead"><h1>${esc(title)}</h1><div class="meta" id="cnt">${sub}</div></div><div class="list">${inner}</div>`; wireRows($('#pane')); }
  const count = list => `${list.filter(m => S.got[m.i]).length} of ${list.length}`;
  // Searching uses the same acquisition step as the route, including linked drops.
  // ---------- collection filters ----------
  const FILTERS = [['miss', 'Missable'], ['farm', 'Farmable'], ['buy', 'Purchasable'], ['boss', 'Boss reward'], ['quest', 'Quest reward'], ['base', 'Base game'], ['dlc', 'Shadow of the Erdtree'], ['j2', 'Second journey']];
  if (!S.cf || typeof S.cf !== 'object') S.cf = {}; if (!['all', 'missing', 'done'].includes(S.cfs)) S.cfs = 'all';
  let facts = null;   // worked out once, on first use: one set of marker numbers per filter
  function factsOf() { if (facts) return facts; const f = facts = { miss: new Set(), farm: new Set(), buy: new Set(), boss: new Set(), quest: new Set(), dlc: new Set(), j2: new Set() };
    for (const s of ROUTE) { for (const i of markers(s)) { if (s.miss) f.miss.add(i); if (s.game === 'dlc') f.dlc.add(i); if (s.journey === 2) f.j2.add(i); } for (const i of s.farm || []) f.farm.add(i); for (const i of s.sell || []) f.buy.add(i); }
    for (const m of M) { if (m.src === 'farm') f.farm.add(m.i); if (m.src === 'sold') f.buy.add(m.i);
      if (dropOf.has(m.i) && M[owner(m.i)].cat === 'Bosses') { f.boss.add(m.i); for (const k of ['miss', 'dlc', 'j2']) if (f[k].has(owner(m.i))) f[k].add(m.i); }
      if (/\b(given by|gift from|reward(ed)? (from|by|for)|received? from|gives you)\b/i.test(m.desc || '')) f.quest.add(m.i);
      if (!stepOf.has(owner(m.i)) && (m.map === 'shadow' || /SOTE/.test(m.desc || ''))) f.dlc.add(m.i); }
    for (const i of holdSecond()) f.j2.add(i);   // remembrance rewards the Roundtable plan leaves for the second journey
    return f; }
  const passes = m => { const f = factsOf(); for (const k in S.cf) if (S.cf[k] && !(k === 'base' ? !f.dlc.has(m.i) : f[k].has(m.i))) return false; return true; };
  function catalogue(title, list, back) {
    const categories=[...new Set(list.map(m=>m.cat))];
    listPage(title,count(list),'');
    const head=$('.listhead');
    head.insertAdjacentHTML('beforeend',`<div class="filters">
      <input type="search" aria-label="Search by name" placeholder="Find by name or chapter">
      <select aria-label="Status"><option value="all">All</option><option value="missing">Missing</option><option value="done">Done</option></select></div>
      <div class="filters">${categories.length>1?'<select id="category" aria-label="Type"><option value="">All types</option>'+categories.map(c=>'<option>'+esc(c)+'</option>').join('')+'</select>':''}
      <select id="world" aria-label="Map"><option value="">All maps</option>${MK.maps.map(k=>'<option value="'+k+'">'+esc(MAPNAME[k])+'</option>').join('')}</select>
      <select id="order" aria-label="Order"><option value="route">Route order</option><option value="name">A–Z</option></select></div>
      ${back ? `<div class="fchips" id="fchips">${FILTERS.map(f => `<button class="fchip" data-f="${f[0]}" aria-pressed="${!!S.cf[f[0]]}">${f[1]}</button>`).join('')}</div>` : ''}`);
    if (back) { $('select', head).value = S.cfs; head.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const k = b.dataset.f; if (S.cf[k]) delete S.cf[k]; else { S.cf[k] = 1; if (k === 'base') delete S.cf.dlc; if (k === 'dlc') delete S.cf.base; }
      head.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', !!S.cf[x.dataset.f])); save(); paint(true); }); }
    const results=$('.list');
    const locationOf=m=>stepOf.get(owner(m.i));
    function paint(reset) {
      const term=normalize($('input',head).value);
      const status=$('select',head).value, world=$('#world').value, category=$('#category')?.value;
      const visible=list.filter(m=>{
        const s=ROUTE[locationOf(m)];
        return (!world||world===m.map) && (!category||category===m.cat) && (!back||passes(m))
          && (status==='all'||(status==='done')===!!S.got[m.i])
          && normalize(m.title+' '+(s?.region||'')).includes(term);
      });
      if ($('#order').value==='name') visible.sort((a,b)=>a.title.localeCompare(b.title));
      else visible.sort((a,b)=>(locationOf(a)??1e6)-(locationOf(b)??1e6));
      $('#cnt').textContent=count(list)+' complete · '+visible.length+' shown';
      const y=reset?0:results.scrollTop;
      results.innerHTML=(back?'<button class="back">‹ All categories</button>':'')+(visible.map(m=>{
        const k=locationOf(m), s=ROUTE[k];
        const info=s?'Step '+(k+1)+' · '+chapter(s):MAPNAME[m.map]||(MK.hold.includes(m.i)?'Roundtable Hold':'Starting inventory');
        return rowHTML(m,info+(m.src==='farm'?' · Farm':m.src==='sold'?' · Shop':''));
      }).join('')||'<p>No matches for these filters.</p>');
      if(back) $('.back').onclick=back;
      wireRows(results);
      results.scrollTop=y;
    }
    head.oninput=()=>{ if (back && S.cfs!==$('select',head).value) { S.cfs=$('select',head).value; save(); } paint(true); };
    refreshCounts=()=>paint(false);
    paint(true);
  }
  function renderBosses() { catalogue('Bosses',BOSSES); }
  // ---------- checklists that are not on the map (from Redmaw's sheets: questlines, achievements, New Game Plus) ----------
  const lineHTML = l => `<button class="chk ql${S.chk[l.id] ? ' got' : ''}" data-q="${esc(l.id)}" style="padding-left:${(l.d || 0) * 18}px"><span class="cn">${l.opt ? '<em class="tag">Optional</em> ' : ''}${l.name ? `<b>${esc(l.name)}</b>: ` : ''}${esc(l.text)}${l.miss ? `<small class="qmiss">Missable${l.miss === 'Missable' ? '' : ': ' + esc(l.miss)}</small>` : ''}</span><span class="box" aria-hidden="true"></span></button>`;
  const doneOf = sec => sec.lines.filter(l => S.chk[l.id]).length, doneAll = list => list.reduce((n, s) => n + doneOf(s), 0), sizeAll = list => list.reduce((n, s) => n + s.lines.length, 0);
  function wireChecks(root, again) { root.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const id = b.dataset.q; if (S.chk[id]) delete S.chk[id]; else S.chk[id] = 1; save(); const list = $('.list'), y = list ? list.scrollTop : 0; again(); if ($('.list')) $('.list').scrollTop = y; }); }
  function checklistPage(title, list, back, lead) {
    listPage(title, `${doneAll(list)} of ${sizeAll(list)} done`, `<button class="back">&lsaquo; ${back}</button>${lead ? `<p class="lead">${lead}</p>` : ''}` + list.map(sec => `<div class="over sec qh"><span>${esc(sec.name)}</span><span>${doneOf(sec)} of ${sec.lines.length}</span></div>` + sec.lines.map(lineHTML).join('')).join(''));
    wireChecks($('#pane'), () => { checklistPage(title, list, back, lead); $('.back').onclick = goBack; }); }
  let goBack = () => {};
  let openCat = null;
  const HOLDCOPIES = new Map([[5149,1],[5706,1],[5164,1],[5187,1],[5179,1],[5135,1],[5150,1],[5197,1],[5141,2]]);
  // of a remembrance with two rewards and no duplication, the second reward waits for the second journey
  function holdSecond() { const ex = new Map(), out = []; for (const i of MK.hold) { const m = M[i]; if (!/remembrance/i.test(m.desc)) continue; const key = m.desc.split('Hold. ').at(-1).replace(/^MISSABLE /, '').replace(/:SOTE|\.$/g, ''); if (!ex.has(key)) ex.set(key, []); ex.get(key).push(m); }
    for (const items of ex.values()) if (!HOLDCOPIES.has(items[0].i)) items.slice(1).forEach(m => out.push(m.i)); return out; }
  function roundtable() {
    const stock=MK.hold.map(i=>M[i]), exchanges=new Map();
    const other=[];
    for (const m of stock){
      if(!/remembrance/i.test(m.desc)) {other.push(m);continue;}
      const key=m.desc.split('Hold. ').at(-1).replace(/^MISSABLE /,'').replace(/:SOTE|\.$/g,'');
      if (!exchanges.has(key)) exchanges.set(key,[]);
      exchanges.get(key).push(m);
    }
    // Two non-bell mausoleums, five bell mausoleums, three DLC coffins.
    const copies=HOLDCOPIES;
    const groups=[...exchanges.entries()].sort((a,b)=>Number(copies.has(b[1][0].i))-Number(copies.has(a[1][0].i)));
    const remaining=groups.reduce((n,[,items])=>n+items.filter(m=>!S.got[m.i]).length,0);
    const body=groups.map(([name,items])=>{
      const copy=copies.get(items[0].i)||0;
      return `<div class="over sec qh"><span>${esc(name)}</span><span>${count(items)}</span></div>
        <p class="credit">${copy?'Journey 1 · Duplicate '+(copy===2?'twice':'once'):'One reward per journey'}</p>`+
        items.map((m,i)=>rowHTML(m,copy?'Journey 1':'Journey '+(i+1))).join('');
    }).join('');
    listPage('Roundtable Hold',remaining+' of 51 remembrance rewards missing',
      '<button class="back">‹ Collection</button><details class="guide"><summary>How to spend ten duplications</summary>'+
      '<p>Take one reward from each boss. Use the two bell-less mausoleums in Liurnia for Placidusax and Fortissax. Use the five with bells for Malenia, the Elden Beast, the Putrescent Knight, Midra and Gaius. Save the three DLC coffins for the Scadutree Avatar and two copies of the final DLC remembrance.</p>'+
      '<p>That gives 35 rewards in Journey 1. In Journey 2, earn the other 16 from the remaining bosses. If you already chose the second reward, take the first instead. This plan assumes all ten duplications are available.</p></details>'+
      '<details class="guide" id="stock"><summary>Shops & other rewards · '+count(other)+'</summary>'+other.map(m=>rowHTML(m,m.desc)).join('')+'</details>'+body);
    $('.back').onclick=()=>{openCat=null;renderCollection();};
    refreshCounts=()=>{
      const y=$('.list').scrollTop, opened=[...document.querySelectorAll('.list details')].map(d=>d.open);
      roundtable();
      document.querySelectorAll('.list details').forEach((d,i)=>d.open=opened[i]);
      $('.list').scrollTop=y;
    };
  }
  function renderCollection() {
    const cats = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'g' && !['Bosses', 'NPCs', 'NPC Invaders'].includes(c));
    const all = M.filter(m => m.alias==null && cats.includes(m.cat));
    if(openCat==='@hold') return roundtable();
    if(openCat==='@farm') return farming();
    if (openCat) {
      if (openCat === '@achievements' || openCat === '@ngplus') { const ach = openCat === '@achievements'; goBack = () => { openCat = null; renderCollection(); };
        checklistPage(ach ? 'Achievements' : 'New Game Plus', ach ? EXTRA.achievements : EXTRA.ngplus, 'All categories', ach ? 'Every achievement and how to earn it.' : 'What is worth doing again in a later cycle, for the things one playthrough gives only once.'); $('.back').onclick = goBack; refreshCounts = () => {}; return; }
      const search=openCat==='@search';
      return catalogue(search?'Find gear & items':openCat,search?all:all.filter(m=>m.cat===openCat),()=>{openCat=null; renderCollection();});
    }
    listPage('Collection', count(all) + ' collected',
      '<button class="group" data-c="@hold"><span><img src="icons/remembrance.png" alt="">Roundtable Hold</span><span class="meta">Remembrances ›</span></button>'+
      '<button class="group" data-c="@search"><span><img src="icons/location.png" alt="">Search all items</span><span class="meta">Missing · By area ›</span></button>'+
      (FARM.enemies.length ? '<button class="group" data-c="@farm"><span><img src="icons/weapon.png" alt="">Farming</span><span class="meta">'+[...FTHING.keys()].filter(i=>stepOf.has(i)&&!S.got[i]).length+' to farm ›</span></button>' : '')+
cats.map(c => { const l = all.filter(m => m.cat === c); return `<button class="group" data-c="${esc(c)}"><span><img src="icons/${MK.cats[c].f}.png" alt="">${esc(c)}</span><span class="meta">${count(l)}</span></button>`; }).join('') +
      (EXTRA.achievements.length ? `<button class="group" data-c="@achievements"><span><img src="icons/trophy.png" alt="">Achievements</span><span class="meta">${doneAll(EXTRA.achievements)} of ${sizeAll(EXTRA.achievements)}</span></button>` : '') +
      (EXTRA.ngplus.length ? `<button class="group" data-c="@ngplus"><span><img src="icons/cycle.png" alt="">New Game Plus</span><span class="meta">${doneAll(EXTRA.ngplus)} of ${sizeAll(EXTRA.ngplus)}</span></button>` : ''));
    document.querySelectorAll('.group').forEach(g => g.onclick = () => { openCat = g.dataset.c; renderCollection(); }); refreshCounts = () => {};
  }
  const baseName = s => s.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
  const stepOf = new Map(); ROUTE.forEach((s, k) => markers(s).forEach(i => { if (!stepOf.has(i)) stepOf.set(i, k); }));
  const routeOrder = (a, b) => (stepOf.get(a.i) ?? 1e9) - (stepOf.get(b.i) ?? 1e9);
  let openQuest = null;
  function renderQuests() {
    // characters move as their story goes on: the wiki map has one marker per place, shown here in route order
    const people = M.filter(m => m.cat === 'NPCs' || m.cat === 'NPC Invaders'), groups = new Map();
    for (const m of people) { const k = baseName(m.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    const names = [...groups.keys()].sort((a, b) => a.localeCompare(b));
    const html = names.map(k => { const l = groups.get(k).sort(routeOrder), met = l.filter(m => m.cat==='NPCs').length;
      return `<div class="over sec qh"><span>${esc(k)}</span><span>${met ? l.length+' locations' : count(l)}</span></div>` + l.map((m, j) => { const where = (m.title.match(/\(([^)]*)\)\s*$/) || [])[1], st = stepOf.has(m.i) ? ROUTE[stepOf.get(m.i)] : null; return rowHTML(m, m.desc || m.label, (l.length > 1 ? (j + 1) + '. ' : '') + (where || (st ? st.title : MAPNAME[m.map]))); }).join(''); }).join('');
    const lines = EXTRA.quests.map(q => `<details class="guide qline"${openQuest === q.name ? ' open' : ''} data-n="${esc(q.name)}"><summary>${esc(q.name)} &middot; ${doneOf(q)} of ${q.lines.length}</summary>${q.lines.map(lineHTML).join('')}</details>`).join('');
    listPage('Quests', `${EXTRA.quests.length} questlines &middot; ${doneAll(EXTRA.quests)} of ${sizeAll(EXTRA.quests)} steps`, (lines ? `<p class="lead">Each person's quest, step by step. Open one and tick as you go.</p>${lines}<div class="over sec qh" style="margin-top:24px"><span>Where they stand on the map</span><span>${count(people)}</span></div><p class="lead">NPC locations are map references. Track conversations above. Invaders can be marked defeated.</p>` : '') + html);
    document.querySelectorAll('.qline').forEach(d => d.ontoggle = () => { if (d.open) openQuest = d.dataset.n; else if (openQuest === d.dataset.n) openQuest = null; });
    wireChecks($('#pane'), renderQuests);
    refreshCounts = () => { if (S.tab === 'quests') { const y = $('.list').scrollTop; renderQuests(); $('.list').scrollTop = y; } };
  }

  // ---------- Farming: which enemy drops what is still missing (data/farm.json, tools/build-farm.mjs) ----------
  if (!Array.isArray(S.fsess)) S.fsess = []; if (!['', 'base', 'dlc'].includes(S.fgame)) S.fgame = ''; S.fdisc = Math.round(+S.fdisc) || 100;
  const FTHING = new Map(); FARM.enemies.forEach(e => e.things.forEach(t => FTHING.set(t.i, t)));
  let fPicking = false;   // choosing enemies for a session: the full list stays until "Show session"
  function farming() {
    const F = FARM.formula, disc = F ? Math.min(F.max, Math.max(F.min, S.fdisc)) : 100, pOf = b => F ? b * (disc / 100) / (1 - b + b * (disc / 100)) : b;
    const odds = t => { if (!t.rate) return 'Drop rate not stated on the wiki'; const p = pOf(t.rate), pc = x => (x * 100).toFixed(x < 0.1 ? 1 : 0).replace(/\.0$/, '') + '%';
      return pc(p) + ' a kill' + (F && disc !== 100 ? ' at ' + disc + ' discovery' : F ? '' : ' at base discovery') + ' \u00b7 about ' + Math.round(1 / p) + ' kills on average, ' + Math.ceil(Math.log(0.1) / Math.log(1 - p)) + ' for a 9 in 10 chance'; };
    const live = e => e.things.filter(t => M[t.i] && stepOf.has(t.i) && (!S.fgame || ROUTE[stepOf.get(t.i)].game === S.fgame));
    const session = S.fsess.filter(n => FARM.enemies.some(e => e.name === n));
    let cards = FARM.enemies.map(e => ({ e, things: live(e) })).filter(c => c.things.length);
    const total = cards.flatMap(c => c.things), missing = total.filter(t => !S.got[t.i]).length;
    if (session.length && !fPicking) cards = cards.filter(c => session.includes(c.e.name)); else if (!S.fall) cards = cards.filter(c => c.things.some(t => !S.got[t.i]));
    // who else can be farmed at the same stop: one trip, several drops
    const atStop = new Map(); FARM.enemies.forEach(e => live(e).forEach(t => { if (S.got[t.i]) return; const k = stepOf.get(t.i); if (!atStop.has(k)) atStop.set(k, new Map()); atStop.get(k).set(e.name, (atStop.get(k).get(e.name) || 0) + 1); }));
    const card = ({ e, things }) => { const open = things.filter(t => !S.got[t.i]), stops = [...new Set(things.map(t => stepOf.get(t.i)))].sort((a, b) => a - b), unknown = e.name === 'Unknown enemy', inS = S.fsess.includes(e.name);
      return '<section class="fcard' + (open.length ? '' : ' fdone') + '" data-e="' + esc(e.name) + '"><div class="fhead"><h2>' + esc(unknown ? 'Enemy not named on the wiki' : e.name) + '</h2><button class="fchip fsess" aria-pressed="' + inS + '" data-sess="' + esc(e.name) + '">' + (inS ? 'In session \u2713' : 'Add to session') + '</button></div>'
        + '<div class="meta">' + (things.length - open.length) + ' of ' + things.length + ' owned' + (open.length > 1 && !unknown ? ' \u00b7 ' + open.length + ' still drop from this enemy' : '') + '</div>'
        + stops.map(k => { const s = ROUTE[k], here = things.filter(t => stepOf.get(t.i) === k).sort((a, b) => !!S.got[a.i] - !!S.got[b.i]), grace = s.travel || (markers(s).map(i => M[i]).find(m => m.cat === 'Sites of Grace') || {}).title;
            const also = [...(atStop.get(k) || [])].filter(([n]) => n !== e.name);
            return '<div class="fplace"><span><b>' + esc(s.title.split(' \u00b7 ')[0]) + '</b><small>' + esc(s.region.split(' \u00b7 meeting')[0]) + (grace ? ' \u00b7 Grace: ' + esc(baseName(grace)) : '') + '</small></span><button class="link" data-fstep="' + k + '">Step ' + (k + 1) + ' \u203a</button></div>'
              + (also.length ? '<p class="falso">Same stop: ' + also.map(([n, c]) => esc(n === 'Unknown enemy' ? 'other drops' : n) + ' (' + c + ' missing)').join(', ') + '</p>' : '')
              + here.map(t => rowHTML(M[t.i], odds(t))).join(''); }).join('') + '</section>'; };
    const chip = (k, label, on) => '<button class="fchip" data-ff="' + k + '" aria-pressed="' + on + '">' + label + '</button>';
    listPage('Farming', (total.length - missing) + ' of ' + total.length + ' owned \u00b7 ' + cards.length + (cards.length === 1 ? ' enemy' : ' enemies') + ' shown',
      '<button class="back">&lsaquo; All categories</button><p class="lead">Things ordinary enemies drop by chance, grouped by the enemy. Tap a row to see the spot on the map, tap the picture once you own it.</p>'
      + '<div class="fchips">' + chip('missing', 'Missing only', !S.fall) + chip('base', 'Base game', S.fgame === 'base') + chip('dlc', 'Shadow of the Erdtree', S.fgame === 'dlc') + '</div>'
      + (F ? '<label class="fdisc">Your Discovery <input type="number" inputmode="numeric" id="fdisc" min="' + F.min + '" max="' + F.max + '" value="' + disc + '"><small>Chance a kill = BD / (1 \u2212 B + BD), from the wiki\u2019s Discovery page. ' + F.min + ' is the base value.</small></label>' : '')
      + (session.length ? '<div class="fsbar"><span>Session \u00b7 ' + session.length + (session.length === 1 ? ' enemy' : ' enemies') + '</span><span><button class="link" id="fpick">' + (fPicking ? 'Show session' : 'Add more') + '</button><button class="link" id="fclear">Clear</button></span></div>' : '')
      + (cards.length ? cards.sort((a, b) => !a.things.some(t => !S.got[t.i]) - !b.things.some(t => !S.got[t.i])).map(card).join('') : '<p class="lead">' + (session.length && !fPicking ? 'Nothing left in this session.' : 'Nothing left to farm here.') + '</p>'));
    const again = () => { const l = $('.list'), y = l ? l.scrollTop : 0; farming(); if ($('.list')) $('.list').scrollTop = y; };
    $('.back').onclick = () => { openCat = null; renderCollection(); };
    document.querySelectorAll('[data-ff]').forEach(b => b.onclick = () => { const k = b.dataset.ff; if (k === 'missing') S.fall = S.fall ? 0 : 1; else S.fgame = S.fgame === k ? '' : k; save(); again(); });
    document.querySelectorAll('[data-sess]').forEach(b => b.onclick = () => { const n = b.dataset.sess; if (!S.fsess.length) fPicking = true; S.fsess = S.fsess.includes(n) ? S.fsess.filter(x => x !== n) : [...S.fsess, n]; if (!S.fsess.length) fPicking = false; save(); again(); });
    if ($('#fpick')) $('#fpick').onclick = () => { fPicking = !fPicking; const l = $('.list'); farming(); if ($('.list')) $('.list').scrollTop = 0; };
    document.querySelectorAll('[data-fstep]').forEach(b => b.onclick = () => go(+b.dataset.fstep));
    if ($('#fclear')) $('#fclear').onclick = () => { S.fsess = []; fPicking = false; save(); again(); };
    if ($('#fdisc')) $('#fdisc').onchange = e => { S.fdisc = Math.min(F.max, Math.max(F.min, Math.round(+e.target.value) || F.min)); save(); again(); };
    refreshCounts = () => { if (S.tab === 'collection' && openCat === '@farm') again(); };
  }

  // ---------- Materials tab: where each material can be found ----------
  const MATS = M.filter(m => m.kind === 'x'), matName = m => { let t = m.title, p; do { p = t; t = baseName(t).replace(/\s+[A-Z]$/, '').trim(); } while (t !== p); return t; }, matQty = m => +((m.title.match(/(\d+)x\b/) || [])[1] || 1);
  let matCat = null, matOpen = null;
  function renderMaterials() {
    const cats = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'x');
    if (matOpen) {
      const l = MATS.filter(m => m.cat === matCat && matName(m) === matOpen).sort(routeOrder);
      listPage(matOpen, `${l.length} ${l.length === 1 ? 'place' : 'places'} &middot; ${l.reduce((a, m) => a + matQty(m), 0)} pieces`, `<button class="back">&lsaquo; ${esc(matCat)}</button><p class="lead">In the order the route passes them. Tap a row to see the spot on the map, tap the picture once you have it.</p>` +
        l.map(m => { const st = stepOf.has(m.i) ? ROUTE[stepOf.get(m.i)] : null; return rowHTML(m, m.desc || MAPNAME[m.map], (matQty(m) > 1 ? matQty(m) + 'x \u00b7 ' : '') + (st ? st.title : MAPNAME[m.map])); }).join(''));
      $('.back').onclick = () => { matOpen = null; renderMaterials(); }; return;
    }
    if (matCat && matCat !== '@reference') {
      const g = new Map(); for (const m of MATS) if (m.cat === matCat) { const k = matName(m); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
      const names = [...g.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      listPage(matCat, `${names.length} different materials`, `<button class="back">&lsaquo; All materials</button>` + names.map(k => `<button class="group" data-k="${esc(k)}"><span><img src="icons/${MK.cats[matCat].f}.png" alt="">${esc(k)}</span><span class="meta">${g.get(k).length} ${g.get(k).length === 1 ? 'place' : 'places'}</span></button>`).join(''));
      $('.back').onclick = () => { matCat = null; renderMaterials(); };
      document.querySelectorAll('.group').forEach(b => b.onclick = () => { matOpen = b.dataset.k; renderMaterials(); }); return;
    }
    if (matCat === '@reference') { listPage('Reference tables', 'Soft caps, upgrade materials, runes', `<button class="back">&lsaquo; All materials</button>` + EXTRA.reference.map(sec => `<h3 class="refh">${esc(sec.title)}</h3>` + sec.blocks.map(b => b.rows ? `<div class="reft"><table>${b.rows.map((r, k) => `<tr>${r.map(c => k ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</table></div>` : `<p class="lead">${esc(b.text)}</p>`).join('')).join('')); $('.back').onclick = () => { matCat = null; renderMaterials(); }; return; }
    listPage('Materials', `${MATS.length} places on the map`, `<p class="lead">Every place the wiki's map marks for a material, grouped by material.</p>` + cats.map(c => `<button class="group" data-c="${esc(c)}"><span><img src="icons/${MK.cats[c].f}.png" alt="">${esc(c)}</span><span class="meta">${new Set(MATS.filter(m => m.cat === c).map(matName)).size}</span></button>`).join('') + (EXTRA.reference.length ? `<button class="group" data-c="@reference"><span><img src="icons/upgrade.png" alt="">Reference tables</span><span class="meta">${EXTRA.reference.length}</span></button>` : ''));
    document.querySelectorAll('.group').forEach(b => b.onclick = () => { matCat = b.dataset.c; renderMaterials(); });
  }

  // ---------- Settings tab ----------
  function renderSettings() {
    const seg = (id, opts, cur) => `<div class="seg" id="${id}">${opts.map(o => `<button class="btn${o[0] === cur ? ' on' : ''}" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`;
    $('#pane').innerHTML = `<div class="listhead"><h1>Settings</h1></div><div class="list set">
      <div class="opt">Progress backup</div><div class="modes"><button id="export">Download save</button><button id="import">Restore save</button></div><input type="file" accept=".json" id="file" hidden><p class="credit" id="notice">Includes step position, collection, checklists, bookmarks, notes, pins and return visits.</p>
      <button class="btn danger" id="reset">Start new playthrough</button>
      <p class="credit" style="margin-top:8px">Clears every tick, note, pin and return visit and puts the route back to step 1.</p>
      <div class="opt">Completion profile</div><div class="profs" id="pf">${PROFILES.map(p => `<button class="btn${p[0] === S.profile ? ' on' : ''}" data-v="${p[0]}"><b>${p[1]}</b><small>${p[2]}</small></button>`).join('')}</div>
      ${S.profile === 'custom' ? `<div class="pcats" id="pc">${GCATS.map(c => `<button class="fchip" data-c="${esc(c)}" aria-pressed="${S.pcats.includes(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <p class="credit" id="pfnote">${doneCount()} of ${profTotal()} stops done in this profile. Switching keeps every tick, note and bookmark; stops outside the profile are skipped, not removed.</p>
      <div class="opt">Text size</div>${seg('ts', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large']], S.text)}
      <div class="opt">Background</div>${seg('ol', [[0, 'Charcoal'], [1, 'Black (OLED)']], S.oled ? 1 : 0)}
      <div class="opt">Markers on the map</div>${seg('al', [[0, 'This step only'], [1, 'Everything']], S.all ? 1 : 0)}
      <p class="credit">The route adapts <a href="https://eldenring.redmaw.dev/" target="_blank" rel="noopener">Redmaw's Elden Ring Completion Sheets</a>, with a custom DLC and NG+ sequence. Guides include Fextralife’s Walkthrough, Game Progress Route and individual location pages. Map images, marker positions and descriptions come from the <a href="https://eldenring.wiki.fextralife.com/" target="_blank" rel="noopener">Fextralife Elden Ring Wiki</a>. Elden Ring is a trademark of its owners; this is a personal fan tool.</p></div>`;
    document.querySelectorAll('#pf .btn').forEach(b => b.onclick = () => { setProfile(b.dataset.v); renderSettings(); const c = currentStep(); if (c) drawStep(c, true); });
    document.querySelectorAll('#pc .fchip').forEach(b => b.onclick = () => { const c = b.dataset.c, l = S.pcats.includes(c) ? S.pcats.filter(x => x !== c) : [...S.pcats, c]; const y = $('.list').scrollTop; setProfile('custom', l); renderSettings(); $('.list').scrollTop = y; });
    document.querySelectorAll('#ts .btn').forEach(b => b.onclick = () => { S.text = b.dataset.v; applyLook(); save(); renderSettings(); });
    document.querySelectorAll('#ol .btn').forEach(b => b.onclick = () => { S.oled = !!+b.dataset.v; applyLook(); save(); renderSettings(); });
    document.querySelectorAll('#al .btn').forEach(b => b.onclick = () => { S.all = !!+b.dataset.v; S.layer=""; save(); drawAll(); renderSettings(); });
    $('#export').onclick=()=>{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([JSON.stringify({app:KEY,state:stored()})],{type:'application/json'}));
      a.download='tarnished-route-save.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    };
    $('#import').onclick=()=>$('#file').click();
    $('#file').onchange=async e=>{
      try {
        const file=e.target.files[0]; if(!file)return;
        const {app,state}=JSON.parse(await file.text());
        if(app!==KEY || state.gotV!==3 || !Array.isArray(state.hist) ||
          !['st','got','skip','chk','marks'].every(k=>state[k] && typeof state[k]==='object' && !Array.isArray(state[k]))) throw Error();
        if(confirm('Replace progress on this device with the selected backup?')){
          localStorage.setItem(KEY,JSON.stringify(state)); location.replace(location.pathname);
        }
      }catch { $('#notice').textContent='Could not restore this file. Choose a Tarnished Route backup.'; }
    };
    let armed = false; $('#reset').onclick = e => { if (!armed) { armed = true; e.target.textContent = 'Tap again to erase all progress'; return; } S.cursor=null; S.pcur={}; S.marks={}; S.notes={}; S.later={}; S.pins=[]; drawPins(); S.fsess=[]; S.page=null; S.st = {}; S.got = {}; S.skip = {}; S.chk = {}; S.hist = []; S.again = 0; giveStart(); history.replaceState(null,'',location.pathname); S.tab = 'route'; keptTab = null; save(); peek = null; openInfo = null; showOpen = false; render(); };
  }


  // ---------- shell ----------
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !$('#sheet').hidden) { $('#sheet').hidden=true; return; }
    if(e.key==='Escape' && !dialog.open && $('#app').classList.contains('mapfull')) { setFull(false); return; }
    if(dialog.open || !$('#sheet').hidden || e.target.matches('input,textarea,select') || e.altKey || e.metaKey || e.ctrlKey) return;
    if(e.key==='/'){e.preventDefault();atlas('Steps');$('input',dialog).focus();}
    if(S.tab!=='route'||showOpen||e.target.closest('#map')) return;
    if(e.key==='ArrowLeft') $('#prev')?.click();
    if(e.key==='ArrowRight') $('#forward')?.click();
  });
  function render() {
    $('#tabs').innerHTML = TABS.map(t => `<button class="tab${S.tab === t[0] ? ' on' : ''}" data-t="${t[0]}"><span><img src="icons/tab-${t[0]}.png" alt="">${t[1]}</span></button>`).join('');
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => { S.tab = b.dataset.t; keptTab = null; save(); render(); $('#pane').scrollTop = 0; });
    refreshCounts = () => {};
    ({ route: renderRoute, bosses: renderBosses, collection: renderCollection, quests: renderQuests, materials: renderMaterials, settings: renderSettings }[S.tab] || renderRoute)();
    placeMapButton();
    const s = currentStep(); if (s && (S.tab === 'route' || !mapName)) drawStep(s, true);
  }
  render();
  // ---------- automatic updates ----------
  // Every deploy writes a new version.json. The app checks it when it opens, when it comes back to the foreground and
  // every few minutes; when the version changed it reloads itself and picks up the new files. Progress is kept.
  let seen = null, reloading = false;
  const reload = () => { if (!reloading) { reloading = true; location.reload(); } };
  async function checkVersion() {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const v = (await r.json()).v; if (seen == null) { seen = v; return; }
      if (v !== seen) { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) await reg.update().catch(() => {}); reload(); }
    } catch (e) { /* offline: keep going with what we have */ }
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadWorker = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    navigator.serviceWorker.ready.then(() => setTimeout(() => { if (!navigator.serviceWorker.controller) return;
      const files = ['data/cards.json', 'tiles/meta.json', ...TABS.map(t => `icons/tab-${t[0]}.png`), 'icons/tab-recentre.png', ...Object.values(MK.cats).map(c => `icons/${c.f}.png`)];
      files.forEach(u => fetch(u).catch(() => {})); }, 2500));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker) reload(); });   // a new worker took over
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  checkVersion(); setInterval(checkVersion, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
})();
