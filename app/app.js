/* Tarnished Route: a step-by-step 100% route companion. All data is local (built by tools/build-route.mjs). */
(async function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const json = (u, fallback) => fetch(u).then(r => r.ok ? r.json() : Promise.reject()).catch(() => fallback);

  // Only what the first screen needs is waited for. The cards (1.9 MB), the trackers, the farming list and the materials list are asked
  // for once the first screen is drawn and join in when they arrive (startLate, near the end): until then READY says they are not there.
  const CARDS = { by: {}, pages: {} }, TRACK = {}, FARM = { enemies: [] }, MAT = { name: {}, qty: {}, cat: {}, drop: [] }, READY = {};
  const [ROUTE, MK, TILES, EXTRA, PROF0, QUESTS0] = await Promise.all([json('data/route.json'), json('data/markers.json'), json('tiles/meta.json', {}), json('data/extra.json', { quests: [], achievements: [], ngplus: [], reference: [] }), json('data/profiles.json', {}), json('data/quests.json', { quests: {} })]);
  const DMAPS = await json('data/dmaps.json', { dungeons: [] });   // dungeon floor maps (optional: the app works without the file)
  // rows the sheet left as a placeholder ("Coming soon...") are not things to tick: they and their empty sections stay out
  for (const k of ['ngplus', 'achievements']) if (Array.isArray(EXTRA[k])) EXTRA[k] = EXTRA[k].map(sec => ({ ...sec, lines: (sec.lines || []).filter(l => !/^coming soon\b/i.test(l.text || '')) })).filter(sec => sec.lines.length);
  // TRACK (trackers.json), late: blessing levels, flask thresholds, bell bearings: tools/build-trackers.mjs
  // FARM (farm.json), late: farming assistant: tools/build-farm.mjs
  const PROF = PROF0 || {};   // completion profiles: tools/build-profiles.mjs
  const QUESTS = QUESTS0 || { quests: {} };   // quest tracking: tools/build-quests.mjs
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
  function toggle(m, quiet) {
    const t=owner(m.i), was=!!S.got[t];
    if (!quiet) setTimeout(() => linkedNote(m, t, was), 0);
    if (S.got[t]) delete S.got[t];
    else { S.got[t]=1; delete S.skip[t]; }
    settle(t); save();
    markerOf.get(t)?.setIcon(symIcon(M[t]));
  }

  // ---------- saved progress ----------
  const KEY = 'tarnished-route-v2';   // v2: steps are saved by their stable id, so rebuilding the route keeps your progress
  // ---------- characters: several saves on one device ----------
  // The active character's save stays in KEY, so a save from before characters existed simply is the first character.
  // The others are parked whole, as the very string that was in KEY, under CKEY + id (never a list of fields: whatever
  // is on S travels). CHARS = { active, list: [{ id, name, note, last, profile, pct }], swap? }. A switch parks the
  // active save, notes the target in "swap", writes the target into KEY and clears "swap"; a switch that was cut off
  // in between is finished on the next load. AKEY + id holds that character's automatic backups.
  const CHARS_KEY = 'tarnished-route-chars', CKEY = 'tarnished-route-char:', AKEY = 'tarnished-route-auto:';
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  // Whatever cannot be read is set aside whole under RESCUE (the last three), never thrown away; the app then starts
  // from what it can read and says so (startNotes are shown once the page is drawn).
  const RESCUE = 'tarnished-route-rescue', UNDO_ALL = 'tarnished-route-before-restore', MSG = 'tarnished-route-msg', startNotes = [];
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const rescue = (what, raw) => { try { let a = JSON.parse(lsGet(RESCUE) || '[]'); if (!Array.isArray(a)) a = []; if (a.some(x => x && x.raw === raw)) return; a.push({ t: Date.now(), what, raw }); localStorage.setItem(RESCUE, JSON.stringify(a.slice(-3))); } catch {} };
  // a save is an object; a field of the wrong kind is dropped, so its default stands in ("bad" tells that one was)
  const readSave = (t, tell) => { let v; try { v = JSON.parse(t); } catch { return null; } if (!isObj(v)) return null; let bad = false;
    for (const k of ['st', 'got', 'skip', 'chk', 'marks', 'notes', 'later', 'pcur', 'cf', 'qchoice', 'qoff', 'qfail']) if (k in v && !isObj(v[k])) { delete v[k]; bad = true; }
    for (const k of ['hist', 'pins', 'recent', 'pcats', 'qhist', 'fsess']) if (k in v && !Array.isArray(v[k])) { delete v[k]; bad = true; }
    if ('size' in v && typeof v.size !== 'number') { delete v.size; bad = true; }
    if (v.hist) v.hist = v.hist.filter(x => typeof x === 'string'); if (v.qhist) v.qhist = v.qhist.filter(isObj); if (v.pins) v.pins = v.pins.filter(isObj);
    if (v.st) for (const k in v.st) if (typeof v.st[k] !== 'string') delete v.st[k];
    if (v.notes) for (const k in v.notes) if (typeof v.notes[k] !== 'string') delete v.notes[k];
    if (bad && tell) tell(); return v; };
  // the index: entries that are not { id, name } are left out, a missing name gets one
  const readChars = () => { let c; try { c = JSON.parse(lsGet(CHARS_KEY) || 'null'); } catch { return null; } if (!isObj(c) || !Array.isArray(c.list)) return null;
    const seen = new Set(), list = c.list.filter(x => isObj(x) && typeof x.id === 'string' && x.id && !seen.has(x.id) && seen.add(x.id)).map(x => ({ ...x, name: typeof x.name === 'string' && x.name.trim() ? x.name : 'Tarnished' }));
    if (!list.length) return null; const r = { active: list.some(x => x.id === c.active) ? c.active : list[0].id, list }; if (typeof c.swap === 'string') r.swap = c.swap; if (list.length !== c.list.length) r.bad = true; return r; };
  const rawChars = lsGet(CHARS_KEY); let CHARS = readChars();
  if (rawChars != null && (!CHARS || CHARS.bad)) { rescue('characters', rawChars); const lost = !CHARS; if (!CHARS) CHARS = { active: 'c1', list: [{ id: 'c1', name: 'Tarnished' }] }; delete CHARS.bad;
    // parked saves the damaged list no longer names are picked up again, so no character disappears with it
    try { for (let n = 0; n < localStorage.length; n++) { const k = localStorage.key(n); if (!k.startsWith(CKEY)) continue; const id = k.slice(CKEY.length); if (id && !CHARS.list.some(c => c.id === id) && readSave(lsGet(k))) CHARS.list.push({ id, name: 'Recovered character' }); } } catch {}
    startNotes.push(['The list of characters on this device was damaged' + (lost ? ' and has been rebuilt' : ': entries that could not be read were left out') + '. The damaged list was set aside, not deleted. Check Settings > Characters.']); }
  if (!CHARS) CHARS = { active: 'c1', list: [{ id: 'c1', name: 'Tarnished' }] };
  // Two windows: before anything is written the stored index is read again. If another window has switched to a
  // different character, or changed this one's save, this window stops writing ("dead") and asks to be reloaded.
  let dead = false;
  const staleNote = () => { if (document.querySelector('#notices .stale')) return; notice('This character was changed in another window. Nothing more is saved from this window: reload it to carry on from there.', [['Reload', () => location.reload()]], 'stale'); };
  const pull = () => { if (dead) return false; const c = readChars(); if (c) { if (c.active !== CHARS.active) { dead = true; staleNote(); return false; } CHARS.list = c.list; } return true; };
  addEventListener('storage', e => { if (dead || e.storageArea !== localStorage || e.key !== KEY && e.key !== CHARS_KEY) return;
    if (e.key === CHARS_KEY) { const c = readChars(); if (c && c.active === CHARS.active) return; }   /* a time stamp or another character's name: not ours to worry about */
    dead = true; staleNote(); });
  document.addEventListener('visibilitychange', () => { if (dead && !document.hidden) location.reload(); });
  const saveChars = () => { if (dead) return; try { localStorage.setItem(CHARS_KEY, JSON.stringify({ active: CHARS.active, list: CHARS.list, ...(CHARS.swap ? { swap: CHARS.swap } : {}) })); } catch {} };
  if (CHARS.swap) { const t = lsGet(CKEY + CHARS.swap); if (t != null && readSave(t) && CHARS.list.some(c => c.id === CHARS.swap)) { localStorage.setItem(KEY, t); CHARS.active = CHARS.swap; } delete CHARS.swap; saveChars(); }
  { let m = null; try { m = sessionStorage.getItem(MSG); sessionStorage.removeItem(MSG); } catch {} if (m) startNotes.push([m]); }
  // automatic backups: before the first save of a day the save as it stood is kept, the last five per character
  // (autosRaw: everything that is kept; autosOf: the ones that can still be read, which are the ones offered)
  const autosRaw = id => { try { const a = JSON.parse(lsGet(AKEY + id) || '[]'); return Array.isArray(a) ? a.filter(x => x && typeof x.data === 'string') : []; } catch { return []; } };
  const autosOf = id => autosRaw(id).filter(x => readSave(x.data));
  let autoDay = null;
  const autoBackup = (why) => { const now = new Date(), d = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');   /* the day as this device counts it, not UTC */
    if (!why && autoDay === d) return; autoDay = d;
    try { const cur = lsGet(KEY); if (!cur || cur.length < 80) return; let a = autosRaw(CHARS.active); if (!why && a.some(x => x.day === d)) return;
      a.push({ day: d, t: Date.now(), why: why || '', data: cur }); a = a.slice(-5); while (a.length > 1 && a.reduce((n, x) => n + x.data.length, 0) > 1200000) a.shift();
      localStorage.setItem(AKEY + CHARS.active, JSON.stringify(a)); } catch { try { localStorage.removeItem(AKEY + CHARS.active); } catch {} } };
  let touched = 0; const touch = () => { const now = Date.now(); if (now - touched < 60000) return; touched = now; const c = CHARS.list.find(c => c.id === CHARS.active); if (c) { c.last = now; saveChars(); } };
  const rawSave = lsGet(KEY); let loaded = rawSave == null ? {} : readSave(rawSave, () => rescue('save', rawSave));
  if (!loaded) { rescue('save', rawSave); loaded = {};
    startNotes.push(['The saved progress of “' + CHARS.list.find(c => c.id === CHARS.active).name + '” could not be read, so the route starts fresh. The damaged save was set aside on this device, not deleted.' + (autosOf(CHARS.active).length ? ' Settings > Automatic backups has earlier copies you can go back to.' : '')]); }
  const fromOld = rawSave != null && !('profile' in loaded) && !loaded.upNote && isObj(loaded.st) && Object.keys(loaded.st).length > 0;   /* written by the version before profiles existed */
  const S = Object.assign({ st: {}, got: {}, hist: [], size: 18, extras: false, all: false, tab: 'route' }, loaded);
  // Ticks are saved under a name that does not move when the marker list is rebuilt: map, position, kind and name.
  // (gotV 3. gotV 2 had map and position only, which two things at one spot shared; without gotV: by number.)
  // a marker the route build moved keeps the name it was saved under (markers.json "key")
  const originalSpot = new Map(MK.list.map((a,i)=>[a,MK.key[i] || a.slice(0,3).join('_')]));
  const spotKey = a=>originalSpot.get(a), tickKey = a=>spotKey(a)+'_'+a[3]+'_'+a[4];
  const giveStart = () => { M.forEach(m => { if (m.src === 'start') S.got[m.i] = 1; }); S.startGiven = 1; };
  S.skip = S.skip || {}; S.chk = S.chk || {};   // chk: ticks of the checklists that are not on the map (questlines, achievements, New Game Plus), by the sheet's own line id
  // notes per step, return visits ("Later"), personal map pins, reading size and background
  S.notes ||= {}; S.later ||= {}; if (!Array.isArray(S.pins)) S.pins = [];
  // text size and background belong to the device, not to a character: their own key, taken over once from the save
  // that carried them; a save no longer holds them, so a switch or a restored backup cannot change the look
  const LOOK_KEY = 'tarnished-route-look';
  const LOOK = (() => { let v = null; try { v = JSON.parse(lsGet(LOOK_KEY) || 'null'); } catch {} const had = isObj(v); if (!had) v = { text: S.text, oled: S.oled }; const r = { text: ['s', 'm', 'l'].includes(v.text) ? v.text : 'm', oled: !!v.oled, listmap: v.listmap === 'open' ? 'open' : 'shut' }; if (!had) { try { localStorage.setItem(LOOK_KEY, JSON.stringify(r)); } catch {} } return r; })();
  delete S.text; delete S.oled;
  addEventListener('storage', e => { if (e.storageArea !== localStorage || e.key !== LOOK_KEY) return; try { const v = JSON.parse(e.newValue || 'null'); if (isObj(v)) { LOOK.text = ['s', 'm', 'l'].includes(v.text) ? v.text : 'm'; LOOK.oled = !!v.oled; applyLook(); } } catch {} });
  const saveLook = () => { try { localStorage.setItem(LOOK_KEY, JSON.stringify(LOOK)); } catch {} };
  const applyLook = () => { const h = document.documentElement; h.dataset.text = LOOK.text; h.classList.toggle('oled', LOOK.oled); $('meta[name=theme-color]')?.setAttribute('content', LOOK.oled ? '#000000' : '#16150F'); };
  applyLook();
  if (S.gotV === 3) { const at = new Map(MK.list.map((a, i) => [tickKey(a), i])); for (const i in MK.wasCat || {}) at.set(spotKey(MK.list[i]) + '_' + MK.wasCat[i] + '_' + MK.list[i][4], +i);   /* a thing that changed its category */  for (const f of ['got', 'skip']) { const g = {}; for (const k in S[f]) { const i = at.get(k); if (i != null) g[i] = 1; } S[f] = g; } }
  else if (S.gotV === 2) { const at = new Map(); MK.list.forEach((a, i) => { const k = spotKey(a); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }); const g = {}; for (const k in S.got) for (const i of at.get(k) || []) g[i] = 1; S.got = g; }
  const stored = () => { const g = {}, k = {}; for (const i in S.got) if (S.got[i] && MK.list[i]) g[tickKey(MK.list[i])] = 1; for (const i in S.skip) if (S.skip[i] && MK.list[i]) k[tickKey(MK.list[i])] = 1; return { ...S, got: g, skip: k, gotV: 3, tab: keptTab == null ? S.tab : keptTab }; };
  let keptTab = null;   // the tab to remember while a tab from the address (?tab=) is only being looked at
  let booted = false, inSync = false;   // once the page stands, every save first brings the quest stages in line with the ticks (qSync)
  const save = () => { if (!pull()) return; spoilMemo = null; syncDrops(); if (booted && !inSync) { inSync = true; try { qSync(); } finally { inSync = false; } } const v = JSON.stringify(stored()); autoBackup();
    try { localStorage.setItem(KEY, v); } catch { try { localStorage.removeItem(AKEY + CHARS.active); localStorage.setItem(KEY, v); } catch {} }   /* a full store gives up the backups, never the save */
    touch(); };
  // spoilers (Settings): what lies beyond the current step keeps its name until reached or tapped
  const revealed = new Set(); { const add = revealed.add.bind(revealed); revealed.add = k => { spoilMemo = null; return add(k); }; }
  // The same rule for every screen. A stop ahead of you is veiled (veiled). A boss is veiled while its stop is. A thing
  // is veiled while it is not ticked, its own stop is not reached, and it is the drop of a veiled boss or its name
  // carries the name of one (hidM). A text is veiled while it carries the name of a veiled boss (hidText). The names
  // a boss goes by are read from its marker title: the whole name, the part before a comma, "X" of "X the Y", and the
  // name after a rank ("Starscourge Radahn" -> "Radahn"). A name two bosses share only counts while both are ahead.
  // The names a boss goes by are worked out from the data alone, with no list of ranks kept by hand: the whole name, the part before
  // a comma, the word before " the ..." ("Godrick the Grafted" -> "Godrick"), and of a name of several words ("Starscourge Radahn",
  // "Sir Gideon Ofnir", "Tree Sentinel") its last word and any other word no marker title uses apart from this boss. A word the
  // route's own texts also write in small letters ("knight", "dragon", "spirit") is an ordinary word and never counts.
  const BOSSKEYS = new Map();
  { const small = new Set(), feed = t => { if (typeof t === 'string') for (const w of t.match(/\b[a-z][a-z'’-]{3,}/g) || []) small.add(w.replace(/['’]s$/, '')); };
    for (const m of M) feed(m.desc); for (const s of ROUTE) { for (const t of s.text || []) feed(t); for (const t of s.tips || []) feed(t); feed(s.miss); }
    const tok = t => (t.match(/[A-Za-z][A-Za-z’'-]*/g) || []).map(w => w.replace(/['’]s$/, '')), used = new Map();
    for (const m of M) for (const w of new Set(tok(m.title))) { if (!used.has(w)) used.set(w, []); used.get(w).push(m.title); }
    for (const m of M) if (m.cat === 'Bosses') for (const part of m.title.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').split(/\s+(?:\/|&|and)\s+/)) { const ks = new Set([part.trim()]), c = part.split(',')[0].trim(), t = c.match(/^(\S{4,}) the /i);
      if (c.length > 3) ks.add(c); if (t) ks.add(t[1]);
      const head = c.split(/ (?:of|the) /)[0].trim(), ws = head.split(/\s+/), mine = new Set(tok(c));
      if (ws.length > 1 || head !== c) ws.forEach((w, n) => { w = w.replace(/['’]s$/, ''); if (!/^[A-Z][A-Za-z’'-]{3,}$/.test(w) || small.has(w.toLowerCase())) return;
        if (n === ws.length - 1 || (used.get(w) || []).every(x => tok(x).some(y => y !== w && mine.has(y) && !small.has(y.toLowerCase())))) ks.add(w); });
      for (const k of ks) { const l = k.toLowerCase(); if (l.length < 4) continue; if (!BOSSKEYS.has(l)) BOSSKEYS.set(l, []); BOSSKEYS.get(l).push(m.i); } } }
  let spoilMemo = null;
  const bossHid = i => !S.got[i] && veiled(stepOf.get(i), 'm' + i);
  const spoilRe = () => { if (spoilMemo) return spoilMemo.re; const ks = []; for (const [k, l] of BOSSKEYS) if (l.every(bossHid)) ks.push(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    spoilMemo = { re: ks.length ? new RegExp('(?:^|[^a-z])(?:' + ks.sort((a, b) => b.length - a.length).join('|') + ')(?![a-z])', 'i') : null }; return spoilMemo.re; };
  const textKey = t => { let h = 0; for (let n = 0; n < t.length; n++) h = (h * 31 + t.charCodeAt(n)) | 0; return 'x' + h; };
  const TITLED = new Map(M.map(m => [m.title, m]));
  const hidM = m => { if (!S.spoil || S.got[m.i] || revealed.has('m' + m.i)) return false; const o = owner(m.i);
    if (m.cat === 'Bosses') return veiled(stepOf.get(o), 'm' + m.i);
    const k = stepOf.get(o); if (k != null && !veiled(k)) return false;
    if (o !== m.i && M[o].cat === 'Bosses') return bossHid(o);
    const re = spoilRe(); return !!re && re.test(m.title); };
  const hidText = t => { if (!S.spoil || !t || revealed.has(textKey(t))) return false; const m = TITLED.get(t); if (m && hidM(m)) return true; const re = spoilRe(); return !!re && re.test(t); };
  const vHTML = (label, key) => '<i class="veil" data-rv="' + esc(key) + '">' + label + ' · tap to reveal</i>';
  const stHTML = k => veiled(k) ? vHTML('Hidden stop', 's' + k) : esc(ROUTE[k].title);                    // a stop's name
  const txHTML = (t, label) => hidText(t) ? vHTML(label || 'Hidden', textKey(t)) : esc(t);                 // any text
  const mTitle = m => hidM(m) ? 'Hidden' : m.title;
  const mHTML = m => hidM(m) ? vHTML(m.cat === 'Bosses' ? 'Hidden boss' : 'Hidden item', 'm' + m.i) : esc(m.title);   // a thing's name
  const veiled = (k, key) => { if (!S.spoil || k == null || k < 0 || !ROUTE[k] || S.st[ROUTE[k].id] === 'd' || revealed.has(key ?? 's' + k)) return false; const c = currentStep(); return k > (c ? ROUTE.indexOf(c) : ROUTE.length); };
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
  // "walked": the share of the profile's stops you have been through, with everything ticked or not. It moves with every step, which
  // the share of fully finished stops does not; below ten percent it is given to one decimal.
  const passedCount = () => ROUTE.filter(x => (S.st[x.id] === 'd' || S.st[x.id] === 'l') && inP(x)).length, walkedShare = () => passedCount() / (profTotal() || 1);
  const pctTxt = v => { const p = v * 100; return (p <= 0 ? 0 : p < 10 ? String(Math.max(0.1, Math.round(p * 10) / 10)) : Math.round(p)) + '%'; }, walkedTxt = () => pctTxt(walkedShare());
  const grabOf = s => [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => m.kind === 'g' && !dropOf.has(m.i));
  const extraOf = s => [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => m.kind === 'x');
  // ---------- completion profiles ----------
  // A profile only decides which stops the route walks and which things hold a stop open. It never touches a tick,
  // a note or the history: step states ('d' done, 'l' left open) are worked out again from the ticks on every switch.
  const STORY = new Set(PROF.story || []), ACH = new Set((PROF.ach || []).filter(i => M[i]).map(i => owner(i)));
  const GCATS = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'g');
  const PROFILES = [['story', 'Story', 'Only the stops the main progression needs.'], ['ach', 'Achievements', 'The story plus every boss and legendary item the achievements ask for.'],
    ['comp', 'Completionist', 'Every stop and every objective. Shops and farm drops are optional.'], ['abs', 'Absolute 100%', 'Everything, and what is farmed at a stop holds it open too. Shop wares wait in a “to buy” list.'],
    ['custom', 'Custom', 'Only the kinds of things you pick below.']].filter(p => (p[0] !== 'story' || STORY.size) && (p[0] !== 'ach' || STORY.size && ACH.size));
  if (!PROFILES.some(p => p[0] === S.profile)) S.profile = 'comp';
  if (!Array.isArray(S.pcats)) S.pcats = GCATS.slice(); if (!S.pcPaint) { if (S.pcats.includes('Key Items') && !S.pcats.includes('Paintings')) S.pcats.push('Paintings'); S.pcPaint = 1; } if (!S.pcur || typeof S.pcur !== 'object') S.pcur = {};
  const profName = () => PROFILES.find(p => p[0] === S.profile)[1];
  const tradeOf = s => [...new Set([...(s.sell || []), ...(s.farm || [])])].map(i => M[i]).filter(m => m.kind === 'g' && !dropOf.has(m.i) && m.alias == null);
  const dueOf = s => { const g = grabOf(s), p = S.profile; if (p === 'comp') return g;
    if (p === 'abs') return [...g, ...tradeOf(s).filter(m => !g.includes(m))];
    if (p === 'ach') return g.filter(m => ACH.has(m.i));
    if (p === 'story') { const own = new Set(s.m); return g.filter(m => own.has(m.i)); }
    return g.filter(m => S.pcats.includes(m.cat)); };
  // what holds a stop open: what the profile asks for, without what is only sold there. A shop's wares are bought when
  // the runes are there, so they wait in their own "to buy" list instead of counting as left open. Farm drops still hold.
  const holdOf = s => { const d = dueOf(s); if (S.profile !== 'abs' || !(s.sell || []).length) return d; const g = grabOf(s), f = new Set(s.farm || []); return d.filter(m => g.includes(m) || f.has(m.i)); };
  const buyOf = s => S.profile !== 'abs' || !(s.sell || []).length ? [] : (g => dueOf(s).filter(m => !g.includes(m) && s.sell.includes(m.i)))(grabOf(s));
  const pin = new Map();   // step id -> is it part of the profile (cleared on every switch)
  const inP = s => { const p = S.profile; if (p === 'comp' || p === 'abs') return true; let v = pin.get(s.id);
    if (v == null) pin.set(s.id, v = p === 'story' ? STORY.has(s.id) : p === 'ach' ? STORY.has(s.id) || dueOf(s).length > 0 : STORY.has(s.id) || dueOf(s).length > 0); return v; };   /* Custom walks the story stops too: the progression needs them */
  const profTotal = () => ROUTE.filter(inP).length;
  function setProfile(p, cats) {
    if (p !== S.profile) S.pcur[S.profile] = S.cursor || null;
    const was = S.profile; S.profile = p; if (cats) S.pcats = cats; pin.clear();
    for (const s of ROUTE) if (S.st[s.id] === 'd' || S.st[s.id] === 'l') S.st[s.id] = holdOf(s).some(m => !S.got[m.i] && !S.skip[m.i]) ? 'l' : 'd';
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
  // a stop of an earlier release that a rebuild folded or renamed: its note, bookmark and "later" flag follow it (data/moved.json)
  { const MOVED = await json('data/moved.json', {}); S.marks ||= {}; let n = 0;
    for (const old of new Set([...Object.keys(S.notes), ...Object.keys(S.later), ...Object.keys(S.marks)])) { const to = MOVED[old]; if (knownIds.has(old) || !to || !knownIds.has(to)) continue;
      if (S.notes[old]) { S.notes[to] = [S.notes[to], S.notes[old]].filter(Boolean).join('\n'); delete S.notes[old]; n++; }
      if (S.later[old]) { S.later[to] = 1; delete S.later[old]; n++; }
      if (S.marks[old]) { S.marks[to] = true; delete S.marks[old]; n++; } }
    // a finished stop that only changed its id stays finished: every former id of yours that became this stop was done
    const wasIds = new Set(ROUTE.flatMap(x => x.was || [])), into = new Map();
    for (const old of stale) { const to = MOVED[old]; if (!to || wasIds.has(old) || !knownIds.has(to)) continue; if (!into.has(to)) into.set(to, []); into.get(to).push(old); }
    for (const [to, olds] of into) if (!S.st[to] && olds.every(o => S.st[o] === 'd')) { S.st[to] = 'd'; n++; }
    if (n) save(); }
  for(const id of stale) delete S.st[id];
  S.hist=S.hist.filter(id=>knownIds.has(id));
  for(const s of ROUTE) if(S.st[s.id]==='l'&&!holdOf(s).some(m=>!S.got[m.i]&&!S.skip[m.i])) S.st[s.id]='d';   // a stop that only a shop's wares held open is done
  let remapped = false;   // a save made for another route order was fitted to this one
  if (S.routeV!==ROUTE.length || stale.length) {
    const had=Object.keys(S.st).length+stale.length>0; remapped = had;
    for(const s of ROUTE) if(S.st[s.id]) S.st[s.id]=holdOf(s).some(m=>!S.got[m.i]&&!S.skip[m.i])?'l':'d';
    // The route was rebuilt. Stops that are new but whose things are all ticked are done; and you carry on where
    // you were (the end of the stretch you have walked; a few stops the rebuild moved far ahead do not count),
    // not at the first stop the rebuild added. New stops behind you wait under Jump to > Unfinished.
    if (had) {
      for(const s of ROUTE) if(!S.st[s.id]) { const g=grabOf(s); if(g.length && g.every(m=>S.got[m.i]||S.skip[m.i])) S.st[s.id]='d'; }
      if (!ROUTE.some(s=>s.id===S.cursor)) { let last=-1, seen=0; ROUTE.forEach((s,k)=>{ if(!S.st[s.id]) return; seen++; if(seen>=0.85*(k+1)) last=k; }); const next=ROUTE.find((s,k)=>k>last && !S.st[s.id]); if(next) S.cursor=next.id; }
    }
    S.routeV=ROUTE.length; save();
  }
  // The first time a save of the earlier version is opened: say that the route was reordered and what that means here.
  if (fromOld && remapped) { const at = ROUTE.findIndex(s => s.id === S.cursor), upto = at < 0 ? ROUTE.findIndex(s => !S.st[s.id]) : at, open = ROUTE.filter((s, k) => k < upto && S.st[s.id] !== 'd' && inP(s)).length;
    startNotes.push(['This version puts the route in a new order. Every tick, note and bookmark you had is kept, and you carry on at step ' + (upto + 1) + '.' + (open ? ' ' + open + (open === 1 ? ' stop' : ' stops') + ' before this point ' + (open === 1 ? 'is' : 'are') + ' still open: the new order put them earlier than you had them.' : ''), open ? [['Show the open stops', () => atlas('Unfinished')]] : [], 'upnote']);
    S.upNote = 1; save(); }
  else if (fromOld) { S.upNote = 1; }

  // ---------- map ----------
  const SIZE = Math.min(innerWidth, innerHeight) < 600 ? 30 : 40, MAXZOOM = 7, FITZOOM = 5;   // symbols have one fixed size; each step zooms in until its objectives are spread out
  const map = L.map('map', { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: 1,   // whole zoom levels only: tiles scaled by half steps show hairline gaps between them
     minZoom: 1, maxZoom: MAXZOOM, maxBoundsViscosity: 0.8, inertia: true });
  const ll = (x, y) => map.unproject([x * 8192, y * 8192], 5);
  map.setMaxBounds(L.latLngBounds(ll(-0.1, -0.1), ll(1.1, 1.1)));
  const stepLayer = L.layerGroup().addTo(map), allLayer = L.layerGroup().addTo(map), spot = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map), pathLayer = L.layerGroup().addTo(map);
  let tileLayer = null, mapName = null;
  // A map part or picture that was never opened online is not on the device (the map alone is 130 MB). A missing map
  // tile is drawn as a plain muted square and the map says so; a missing picture becomes a plain box that says so.
  const svgURI = t => 'data:image/svg+xml,' + encodeURIComponent(t);
  const NOTILE = svgURI('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#3A3528"/><path d="M0 0h256v256" fill="none" stroke="#4A4434" stroke-width="2"/></svg>');
  const noPic = words => svgURI('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#2A2720"/>' + (words ? '<text x="160" y="94" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="15" fill="#A69E8B">' + words + '</text>' : '') + '</svg>');
  let tileMiss = 0;
  const tileNote = () => { let n = $('#mapoff'); if (!n) { n = document.createElement('div'); n.id = 'mapoff'; n.hidden = true; $('#map').appendChild(n); } n.textContent = navigator.onLine === false ? 'Map not saved for offline here' : 'This part of the map could not be loaded'; n.hidden = !tileMiss; };
  document.addEventListener('error', e => { const im = e.target; if (!(im instanceof HTMLImageElement) || im.dataset.np || im.classList.contains('leaflet-tile')) return;
    im.dataset.np = 1; const big = im.matches('.shot, .bigshot, .cpic img'); im.classList.add('nopic'); im.alt = navigator.onLine === false ? 'Picture not saved for offline' : 'Picture could not be loaded';
    im.src = noPic(big ? im.alt : ''); }, true);
  function setMap(name) {
    if (name === mapName) return;
    $('#layer').textContent=MAPNAME[name]+'  ▾';
    mapName = name; if (tileLayer) tileLayer.remove();
    const native = (TILES[name] && TILES[name].maxZoom) || 5, hi = window.devicePixelRatio > 1.4;
    // on dense screens ask for the next sharper level and draw it at half size
    tileLayer = L.tileLayer(`tiles/${name}/{z}/{y}/{x}.jpg`, { tileSize: hi ? 128 : 256, zoomOffset: hi ? 1 : 0, minNativeZoom: 0, maxNativeZoom: hi ? native - 1 : native, minZoom: 0, maxZoom: MAXZOOM, noWrap: true, bounds: L.latLngBounds(ll(0, 0), ll(1, 1)), keepBuffer: 3, errorTileUrl: NOTILE }).addTo(map);
    tileMiss = 0; tileNote(); tileLayer.on('loading', () => { tileMiss = 0; }).on('tileerror', () => { tileMiss++; tileNote(); }).on('load', tileNote);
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
  const FULL = '<img src="icons/tab-full.png" alt="">', UNFULL = '<img src="icons/tab-unfull.png" alt="">';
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
    const stop = (t, k, kind, label) => L.marker(ll(t.x, t.y), { icon: stopIcon(kind), zIndexOffset: 600, title: label + (veiled(k) ? '' : ': ' + t.title), stop: kind }).addTo(pathLayer)
      .bindPopup(`<b>${stHTML(k)}</b><i>${label} &middot; step ${k + 1}</i><button class="link unpin" data-goto="${k}">Go to this step</button>`, tip);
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
  const tipHTML = m => hidM(m) ? `<b>${mHTML(m)}</b><i>${esc(m.label)}</i>` : `<b>${esc(m.title)}</b><i>${esc(m.label)}</i>${m.desc ? `<span>${hidText(m.desc) ? vHTML('Hidden note', textKey(m.desc)) : esc(m.desc)}</span>` : ''}`;
  const explain = mk => mk.bindTooltip(esc(hidM(mk.options.m) ? 'Hidden' : mk.options.title), { direction: 'top', offset: [0, -SIZE / 2], className: 'tt' }).bindPopup(tipHTML(mk.options.m), { className: 'tip', closeButton: false, offset: [0, -SIZE / 2 + 4], maxWidth: 280, autoPanPaddingTopLeft: [12, 60], autoPanPaddingBottomRight: [60, 12] });   // clear of the layer chip and the map buttons
  function drawStep(s, fit) {
    map.closePopup(); setMap(s.map); stepLayer.clearLayers(); markerOf.clear(); spot.clearLayers();
    const show = [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => !dropOf.has(m.i) && (s.m.includes(m.i) ? true : m.kind === 'g' || (m.kind === 'x' && S.extras)));
    const order = grabOf(s).filter(m => s.m.includes(m.i)).map(m => m.i), numbered = order.length > 1; $('#app').classList.toggle('numbered', numbered);
    numOf.clear(); if (numbered) order.forEach((i, k) => numOf.set(i, k + 1));
    for (const m of show) { const mk = L.marker(ll(m.x, m.y), { icon: symIcon(m), zIndexOffset: m.kind === 'g' ? 200 : 0, title: mTitle(m), m }).addTo(stepLayer); explain(mk); mk.on('click', () => focusRow(m.i)); markerOf.set(m.i, mk); }
    for (const m of nearbyLeft(s)) { if (markerOf.has(m.i)) continue; const mk = L.marker(ll(m.x, m.y), { icon: symIcon(m), zIndexOffset: 150, title: mTitle(m), m }).addTo(stepLayer); explain(mk); mk.on('click', () => focusRow(m.i)); markerOf.set(m.i, mk); }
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
    clearControls(pts);
  }
  function drawAll() {
    if(mapName) { $('#layer').textContent=MAPNAME[mapName]+'  ▾'; layersLabel(); }   /* the map's name on the map button, what is shown on the markers button */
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
      if (g.ms.length === 1) { explain(L.marker(ll(m.x, m.y), { icon: symIcon(m, true), title: mTitle(m), m, zIndexOffset: -500 }).addTo(allLayer)); continue; }
      const at = L.latLngBounds(g.ms.map(m => ll(m.x, m.y))), n = g.ms.length;
      L.marker(map.containerPointToLatLng(g.p), { icon: L.divIcon({ className: 'cluster', iconSize: [SIZE, SIZE], html: `<b>${n}</b>` }), title: n + ' markers', ms: g.ms, zIndexOffset: -400 }).addTo(allLayer)
        .on('click', e => { // zoom in until they come apart; at the deepest zoom, or when they share one spot, list them
          const z = map.getBoundsZoom(at.pad(0.5), false), tight = map.project(at.getNorthEast(), MAXZOOM).distanceTo(map.project(at.getSouthWest(), MAXZOOM)) < reach;
          if (map.getZoom() < MAXZOOM && !tight) return map.setView(at.getCenter(), Math.min(MAXZOOM, Math.max(map.getZoom() + 1, z)), { animate: true });
          L.popup({ className: 'tip', closeButton: false, offset: [0, -SIZE / 2 + 4], maxWidth: 280, autoPanPaddingTopLeft: [12, 60], autoPanPaddingBottomRight: [60, 12] }).setLatLng(e.latlng)
            .setContent(`<b>${n} here</b>` + g.ms.slice(0, 12).map(m => `<span class="cl"><img src="icons/${m.f}.png" alt="">${mHTML(m)}</span>`).join('') + (n > 12 ? `<i>and ${n - 12} more</i>` : '')).openOn(map); }); }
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
    if (!mk) { spot.clearLayers(); mk = explain(L.marker(ll(m.x, m.y), { icon: symIcon(m), zIndexOffset: 900, title: mTitle(m), m }).addTo(spot)); }
    if (pan) map.setView(ll(m.x, m.y), Math.max(map.getZoom(), 5), { animate: true });
    setTimeout(() => pulse(mk), 300); drawLegend();
  }
  const openLayers=()=>{
    dialog.className='';
    dialog.innerHTML='<header><h2>Markers on the map</h2><button id="close" aria-label="Close">×</button></header>'+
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
    const h = $('#maphint'); h.style.left = (r.left + 12) + 'px'; h.style.top = (r.bottom - 46) + 'px'; placeLayers(); placeHandle(); }
  addEventListener('resize', () => { placeMapButton(); map.invalidateSize(); });

  // ---------- rows ----------
  const artOf = m => { const c = CARDS.pages[CARDS.by[m.title]]; return c && c.img; };
  function rowHTML(m, sub, name, nameHTML) {
    if (hidM(m)) return '<button class="veilrow" data-rv="m' + m.i + '"><b>Hidden ' + (m.cat === 'Bosses' ? 'boss' : m.cat === 'NPCs' || m.cat === 'NPC Invaders' ? 'person' : 'item') + '</b><small>' + esc(m.label) + ' · tap to reveal</small></button>';
    const art = artOf(m), reference=m.cat==='NPCs'; if (sub && hidText(sub)) sub = m.label; if (name && !nameHTML && hidText(name)) nameHTML = vHTML('Hidden', textKey(name));
    return `<button class="row${!reference && S.got[m.i] ? ' got' : ''}" data-i="${m.i}"><span class="tile" ${reference?'':'data-tick="'+m.i+'"'}><img ${art ? `class="art${/jpg$/.test(art) ? ' ph' : ''}" src="cards/${esc(art)}?v=${CARDS.v || 1}" loading="lazy"` : `src="icons/${m.f}.png"`} alt=""><span class="tick">&#10003;</span></span><span class="txt"><span class="name">${nameHTML || esc(name || m.title)}</span><span class="cat">${esc(sub || m.label)}</span></span></button>`;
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
      ${m.desc ? `<p class="cnote">${txHTML(m.desc, 'Hidden note')}</p>` : ''}
      ${c.intro.length ? c.intro.map(p => `<p>${esc(p)}</p>`).join('') : ''}
      ${c.boss ? sec('Key facts', c.facts) + drops + sec('Strategy', c.strat) : sec('Where to find', c.where)}
      <div class="seg cbtn">${m.map ? '<button class="btn" id="cmap">Show on map</button>' : ''}<button class="btn${S.got[m.i] ? ' on' : ''}" id="ctick">${S.got[m.i] ? '&#10003; ' : ''}${c.boss ? 'Defeated' : 'Collected'}</button></div>
      <p class="credit">Picture and text from the <a href="https://eldenring.wiki.fextralife.com/${encodeURIComponent(c.list || CARDS.by[m.title] || m.title).replace(/%20/g, '+')}" target="_blank" rel="noopener">Fextralife Elden Ring Wiki</a>.</p></div>`;
    const close = () => { sh.hidden = true; sh.innerHTML = ''; sh.onclick = null; };
    sh.onclick = e => { if (e.target === sh) close(); }; $('.cx', sh).onclick = close; if ($('#cmap')) $('#cmap').onclick = () => { close(); openListMap(); showSpot(m, true); };
    sh.dataset.card = m.i;
    if (!READY.cards) { const w = document.createElement('p'); w.className = 'credit cwait'; w.textContent = 'Loading the picture and notes…'; $('.cbtn', sh).before(w);
      cardWait.push(() => { if (!sh.hidden && sh.dataset.card === String(m.i) && $('.cwait', sh)) openCard(m); }); }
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
      jump.textContent='Go to step '+(dest+1)+(veiled(dest)?'':' · '+ROUTE[dest].title);   /* a stop ahead keeps its name with spoilers hidden */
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
  const leftOpen = () => ROUTE.flatMap(s=>S.st[s.id]==='l'?holdOf(s).filter(isOpen):[]);
  const toBuy = () => S.profile === 'abs' ? ROUTE.flatMap((s, k) => S.st[s.id] ? buyOf(s).filter(isOpen).map(m => [k, m]) : []) : [];   // wares of the merchants you have been to
  function nearbyLeft(s) {
    const mine = new Set([...s.m, ...s.n]);
    return leftOpen().filter(m => m.map === s.map && !mine.has(m.i) && Math.hypot(s.x-m.x,s.y-m.y) <= NEAR);
  }
  function settle(i) { // a passed step is done exactly when nothing in it is open any more
    const st = stepOf.has(i) ? ROUTE[stepOf.get(i)] : null; if (!st || !S.st[st.id]) return;
    S.st[st.id] = holdOf(st).some(isOpen) ? 'l' : 'd';
  }
  // ---------- the Journey 2 plan: read-only sums over the save (PLAN.md section 03) ----------
  // What a second journey still has to bring, worked out from what is ticked. It never changes a tick.
  // J2ALT: the thing a second-journey stop gives -> the first-journey thing taken instead of it. The pairs are the
  // ones tools/journey.cjs plans (its advice lines and "second" list) and PLAN.md section 03 names. The Mending Rune's
  // counterpart is the Dung Eater Puppet, not the Omen Set: the wiki's Dung Eater page says the set drops on both paths.
  // Three pairs were once a reading; the saved wiki pages now say them outright:
  //   Millicent's Prosthesis page: "If you choose to aid her and successfully fend off her sisters, she will drop the
  //     Rotten Winged Sword Insignia instead and this talisman can no longer be obtained during this playthrough".
  //   Flowerstone Gavel page: "The Dragon Communion Priestess drops this item ... after defeating Bayle The Dread and
  //     not giving her Thiollier's Concoction beforehand"; her own page lists Dragonbolt of Florissax and Ancient Dragon
  //     Florissax for the other path ("This is an alternate ending to her questline and yields different rewards").
  //   Mending Rune of the Fell Curse page: "Awarded ... after following his questline and giving him 5 Seedbed Curse";
  //     Dung Eater Puppet page: "Sold by Seluvis after using Seluvis's Potion on the Dung Eater."
  let showPlan = false;
  // where a remembrance can be duplicated: data/mausoleums.json (tools/build-mausoleums.mjs, from the wiki's Walking
  // Mausoleum and Remembrance Duplication Coffin pages). The plan works without it and then shows the count only.
  let MAUS = null; json('data/mausoleums.json', null).then(v => { if (v && Array.isArray(v.places) && Array.isArray(v.anywhere)) { MAUS = v; if (showPlan && S.tab === 'route') renderPlan(); } });
  const J2ALT = [['Nepheli Loux Puppet', 'Dung Eater Puppet'], ['Mending Rune of the Fell Curse', 'Dung Eater Puppet'], ["Millicent's Prosthesis", 'Rotten Winged Sword Insignia'],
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
      const low = (s.miss || '').toLowerCase(), said = open.filter(m => low.includes(baseName(m.title).toLowerCase())), lost = m => by && (said.length ? said.includes(m) : m.cat !== 'Sites of Grace' && m.cat !== 'Maps');   /* a warning that names nothing does not close the stop's grace or map */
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
    // a mausoleum without a bell takes only the remembrances the wiki stars; the others need a bell or a coffin
    for (const g of groups) g.any = !MAUS || MAUS.anywhere.includes(g.name);
    const dupPlaces = MAUS ? MAUS.places.filter(p => M[p.i]).map(p => ({ ...p, m: M[p.i], k: stepOf.has(p.i) ? stepOf.get(p.i) : -1 })).sort((a, b) => (a.k < 0 ? 1e9 : a.k) - (b.k < 0 ? 1e9 : b.k)) : [];
    const rem = { places: dupPlaces, bellNeed: groups.reduce((n, g) => n + (g.any ? 0 : g.dup + Math.max(0, g.got - 1)), 0), groups, open: groups.reduce((n, g) => n + g.open.length, 0), now: groups.reduce((n, g) => n + g.now + g.dup, 0), later: groups.reduce((n, g) => n + g.later, 0), dupsLeft, DUPS, third: groups.filter(g => g.later > 1).length };
    return { missing, total, closed, doubt, alts, have, rem };
  }
  const planCount = () => { const d = planData(); return d.alts.length + d.rem.later + d.closed; };
  function renderPlan() {
    const d = planData(), cur = currentStep(), at = cur ? ROUTE.indexOf(cur) + 1 : ROUTE.length, another = d.alts.length + d.rem.later + d.closed;
    const row = (m, sub, k, tag) => '<div class="j2row"><button class="j2main" data-j2i="' + m.i + '"><img src="icons/' + m.f + '.png" alt=""><span><b>' + mHTML(m) + '</b>' + (tag ? '<i>' + txHTML(tag) + '</i>' : '') + (sub && !hidM(m) ? '<small>' + (k != null && k >= 0 && veiled(k) ? vHTML('Hidden stop', 's' + k) : txHTML(sub, 'Hidden note')) + '</small>' : '') + '</span></button>' + (k != null && k >= 0 ? '<button class="j2go" data-j2go="' + k + '" aria-label="Go to step ' + (k + 1) + '">Step ' + (k + 1) + ' &rsaquo;</button>' : '') + '</div>';
    const head = '<div class="j2figs"><div><b>' + at + ' <small>of ' + ROUTE.length + '</small></b><span>Walkthrough &middot; ' + Math.round(doneCount() / (profTotal() || 1) * 100) + '% of ' + esc(profName()) + '</span></div><div><b>' + d.total + '</b><span>Route objectives left in Journey 1' + (d.closed ? ' &middot; ' + d.closed + ' closed' : '') + '</span></div><div><b>' + another + '</b><span>Need another journey</span></div></div>';
    const sec1 = '<div class="over sec qh"><span>Still missing from Journey 1</span><span>' + d.total + '</span></div>' + (d.total ? '<p class="credit">Of the ' + esc(profName()) + ' profile, in route order. ' + (d.closed ? d.closed + ' can no longer be had this journey: they move to Journey 2. ' : '') + (d.doubt ? d.doubt + ' sit in a stop with a warning that you moved past: check its note. ' : '') + 'Open a chapter to see its things.</p>' +
      d.missing.map((c, n) => '<details class="guide j2ch" data-j2c="' + n + '"><summary>' + esc(c.name) + ' &middot; ' + c.rows.length + (c.closed ? ' &middot; <em>' + c.closed + ' closed</em>' : '') + '</summary><div class="j2list"></div></details>').join('') : '<p class="lead">Nothing is missing. Every objective of the ' + esc(profName()) + ' profile in the first journey is ticked.</p>');
    const sec2 = '<div class="over sec qh"><span>Alternate rewards</span><span>' + d.alts.length + '</span></div>' + (d.alts.length ? '<p class="credit">One choice per journey. These are the ones your first journey leaves' + (d.have.length ? '; ' + d.have.length + ' you already hold' : '') + '.</p>' +
      d.alts.map(a => row(a.m, a.swap ? 'You took ' + a.swap.title + ' this journey, so this is the one left for the next.' : (a.s.text[0] || a.s.miss || '') , a.k, a.swap ? 'Swapped' : a.instead ? 'Instead of ' + a.instead.title : '')).join('') : '<p class="lead">You hold every alternate reward. No second journey is needed for them.</p>');
    const r = d.rem, sec3 = '<div class="over sec qh"><span>Remembrance rewards</span><span>' + r.open + '</span></div>' + (r.open ? '<p class="credit">' + r.open + ' of 51 not taken. A boss gives one reward per journey; every further one costs a duplication. ' + r.dupsLeft + ' of ' + r.DUPS + ' duplications are still free by your ticks, so ' + r.now + ' more fit into this journey and ' + r.later + ' wait for Journey 2.' + (r.third ? ' ' + r.third + (r.third > 1 ? ' bosses keep' : ' boss keeps') + ' more than one reward open: the second journey gives one of them, the other needs a duplication there or a third journey.' : '') + (MAUS ? ' ' + r.places.filter(p => p.bell).length + ' of the ' + r.places.length + ' places take any remembrance; the ' + r.places.filter(p => !p.bell).length + ' mausoleums without a bell take only ' + MAUS.anywhere.length + ' of the ' + MAUS.all.length + '.' + (r.bellNeed > r.places.filter(p => p.bell).length ? ' Your ticks and this plan need ' + r.bellNeed + ' duplications at a bell or a coffin, more than exist: one of them waits for Journey 2.' : '') : ' The count assumes all ten duplications of the Roundtable checklist can be reached.') + '</p>' +
      r.groups.filter(g => g.open.length).map(g => '<div class="j2grp"><span>' + txHTML(g.name, 'Hidden boss') + '</span><span>' + (g.later ? 'Journey 2: ' + g.later : 'This journey') + (g.dup ? ' &middot; duplicate ' + (g.dup === 1 ? 'once' : g.dup + ' times') + (MAUS ? g.any ? ', at any mausoleum or coffin' : ', at a bell mausoleum or a coffin' : '') : '') + '</span></div>' + g.open.map((m, n) => row(m, n < g.now + g.dup ? (n < g.now ? 'This journey, with the remembrance' : 'This journey, with a duplication') : 'One reward per journey without a duplication', null, n < g.now + g.dup ? '' : 'Journey 2')).join('')).join('') +
      (r.places.length ? '<div class="over sec qh"><span>Where to duplicate</span><span>' + r.places.length + '</span></div><p class="credit">One use each, in route order. ' + esc(MAUS.rules.bell) + ' ' + esc(MAUS.rules.coffin) + ' Without a bell: ' + txHTML(MAUS.anywhere.join(', '), 'hidden names') + '.</p>' +
        r.places.map(p => row(p.m, (p.bell ? 'Takes any remembrance' : 'Takes only the ' + MAUS.anywhere.length + ' named above') + (p.k >= 0 ? ' \u00b7 ' + ROUTE[p.k].title : ' \u00b7 not a stop of the route'), p.k >= 0 ? p.k : null, p.kind === 'coffin' ? 'Coffin' : p.bell ? 'Bell' : 'No bell')).join('') : '') +
      '<button class="link wide" id="j2hold">Roundtable checklist &rsaquo;</button>' : '<p class="lead">All 51 remembrance rewards are taken.</p>');
    listPage('Journey 2 plan', 'Worked out from your ticks. Nothing here changes them.', '<button class="back">&lsaquo; ' + (planBack ? 'Back to Progress' : 'Back to the route') + '</button>' + head + sec2 + sec3 + sec1);
    const pane = $('#pane'), back = () => { showPlan = false; if (planBack) { planBack = false; return openProgress(); } renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
    $('.back', pane).onclick = back;
    const wire = root => { root.querySelectorAll('[data-j2i]').forEach(b => b.onclick = () => showSpot(M[+b.dataset.j2i], true)); root.querySelectorAll('[data-j2go]').forEach(b => b.onclick = () => go(+b.dataset.j2go)); };
    wire(pane);
    pane.querySelectorAll('.j2ch').forEach(x => x.ontoggle = () => { const box = $('.j2list', x); if (!x.open || box.childElementCount) return; const c = d.missing[+x.dataset.j2c];
      box.innerHTML = c.rows.map(o => row(o.m, ROUTE[o.k].title + (o.by ? ' · closed at ' + o.by.title : o.unsure ? ' · ' + ROUTE[o.k].miss : ''), o.k, o.by ? 'Closed this journey' : o.unsure ? 'Check' : '')).join(''); wire(box); });
    const h = $('#j2hold', pane); if (h) h.onclick = () => { showPlan = false; S.tab = 'collection'; openCat = '@hold'; save(); render(); };
  }
  function renderBuy() {
    const all = toBuy(), by = new Map(); for (const [k, m] of all) { if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
    const html = [...by.keys()].map(k => `<div class="over sec qh"><span>${esc(ROUTE[k].title.replace(/^(.* · )?(Talk to |Buy: )?/, '').replace(/ \+\d+$/, ''))} &middot; step ${k + 1}</span><span>${by.get(k).length}</span></div>` + by.get(k).map(m => rowHTML(m, (m.desc || m.label).replace(/^Sold by .*? for /, '').replace(/\.$/, ''))).join('')).join('');
    listPage('Still to buy', all.length + ' wares of merchants you have been to', '<button class="back">&lsaquo; Back to the route</button><p class="lead">Buy these when you can afford them. They do not hold a step open.</p>' + (html || '<p class="lead">Nothing to buy. You own everything the merchants behind you sell.</p>'));
    $('.back').onclick = () => { showOpen = false; renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
    refreshCounts = () => { save(); const y = $('.list').scrollTop; renderBuy(); $('.list').scrollTop = y; };
  }
  // the area under a step's title, only when it says something the title and the chapter do not
  const areaNew = s => { if (!s.area || s.area === s.title || s.area === s.region) return false; const low = x => x.toLowerCase(), a = low(s.area), tail = a.split(' - ').pop(); return !low(s.title).includes(tail) && !low(s.region).includes(tail); };
  function renderOpen() {
    if (showOpen === 'buy') return renderBuy();
    const all = leftOpen(), by = new Map(); for (const m of all) { const k = stepOf.get(m.i); if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
    const html = [...by.keys()].sort((a, b) => a - b).map(k => `<div class="over sec qh"><span>${esc(ROUTE[k].title)}</span><span>${by.get(k).length}</span></div>` + by.get(k).map(m => rowHTML(m, m.desc || m.label)).join('')).join('');
    listPage('Left open', all.length + ' objectives from steps you moved past', '<button class="back">&lsaquo; Back to the route</button>' + (html || '<p class="lead">Nothing is open. Everything in the steps behind you is ticked.</p>'));
    $('.back').onclick = () => { showOpen = false; renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
    refreshCounts = () => { all.forEach(m => settle(m.i)); save(); const y = $('.list').scrollTop; renderOpen(); $('.list').scrollTop = y; };
  }
  function checkHTML(m, sub) {
    // the symbol already says what kind of thing it is; the second line is only for what the name cannot say
    const note = [typeof sub === 'string' ? sub : '', DROPS[m.i] ? (m.cat === 'Bosses' ? 'Drops ' : 'Includes ') + DROPS[m.i].map(i => baseName(M[i].title)).join(', ') : ''].filter(Boolean).join(' · ');
    return `<button class="chk${S.got[m.i] ? ' got' : ''}${S.skip[m.i] && !S.got[m.i] ? ' gone' : ''}" data-i="${m.i}"><img class="ci" data-pan="${m.i}" src="icons/${m.f}.png" alt=""><span class="cn">${note ? `<span class="nm">${esc(m.title)}</span><small>${txHTML(note, 'Hidden note')}</small>` : esc(m.title)}</span><span class="box" data-tick="1" aria-hidden="true"></span></button>${openInfo === m.i ? `<div class="info">${m.desc ? txHTML(m.desc, 'Hidden note') : "The wiki map has no extra note for this one."}${DROPS[m.i] ? `<br><br>${m.cat === 'Bosses' ? 'Drops, ticked together with the boss' : 'Ticked together with it'}: ${esc(DROPS[m.i].map(i => M[i].title).join(', '))}.` : ''}${cardOf(m) ? `<button class="link more" data-card="${m.i}">Picture and details &rsaquo;</button>` : ''}${S.got[m.i] ? '' : `<button class="link more" data-skip="${m.i}">${S.skip[m.i] ? 'Bring it back' : 'Not for me: forget this one'}</button>`}</div>` : ""}`;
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
  // ---------- progress: dashboard, areas, recently visited, trackers (tables: tools/build-trackers.mjs) ----------
  let showProg = false, progBack = false, planBack = false;   // progBack: a Collection list opened from Progress goes back there; planBack: so does the plan
  if (!Array.isArray(S.recent)) S.recent = [];
  const noteRecent = s => { if (!s || S.recent[0] === s.id) return; S.recent = [s.id, ...S.recent.filter(id => id !== s.id)].slice(0, 10); save(); };
  const openProgress = () => { dialog.close(); S.tab = 'route'; keptTab = null; showOpen = false; showPlan = false; showProg = true; save(); render(); $('#pane').scrollTop = 0; };
  const wireProg = () => document.querySelectorAll('#pane .steprow .meta, #pane .head .bar').forEach(e => { e.classList.add('toprog'); e.setAttribute('role', 'button'); e.setAttribute('aria-label', 'Progress'); e.onclick = openProgress; });
  // one map marker can stand for several pieces ("x2 Scadutree Fragment ..."): its own text says how many
  // (trackers.json carries the wiki page's own number per marker where it read one: table.qty)
  const pgQty = (m, table) => table && table.qty ? table.qty[m.i] || 1 : +((m.title.match(/ x(\d+)\b/) || (m.desc || '').match(/x(\d+) (?:Scadutree Fragment|Revered Spirit Ash|Golden Seed|Larval Tear|Sacred Tear)/) || [0, 1])[1]);
  const pgSet = re => M.filter(m => m.alias == null && re.test(m.title) && m.kind === 'g' && stepOf.has(m.i)).sort((a, b) => stepOf.get(a.i) - stepOf.get(b.i));
  function progressData() {
    const cur = currentStep(), at = cur ? ROUTE.indexOf(cur) + 1 : ROUTE.length;
    /* the same lists the Collection tab counts, so the figures agree and the link lands on the same rows */
    const cats = GCATS.filter(c => !['Bosses', 'NPCs', 'NPC Invaders'].includes(c)).map(c => { const l = M.filter(m => m.alias == null && m.cat === c); return { c, f: MK.cats[c].f, own: l.filter(m => S.got[m.i]).length, n: l.length }; }).filter(x => x.n);
    const areas = chapters.map((c, k) => { const st = ROUTE.slice(c.start, c.end + 1), ob = st.flatMap(grabOf); return { k, label: c.label, phase: c.phase, start: c.start, done: st.filter(s => S.st[s.id] === 'd').length, stops: st.length, got: ob.filter(m => S.got[m.i]).length, things: ob.length }; });
    { const seen = new Map(); for (const a of areas) { const n = (seen.get(a.label) || 0) + 1; seen.set(a.label, n); if (n > 1) a.label += ' (visit ' + n + ')'; } }
    const track = (re, table) => { const l = pgSet(re), have = l.filter(m => S.got[m.i]).reduce((n, m) => n + pgQty(m, table), 0), all = l.reduce((n, m) => n + pgQty(m, table), 0);
      const lv = table ? table.levels.filter(x => x.total <= have).at(-1) : null, nx = table && lv ? table.levels.find(x => x.level === lv.level + 1) : null;
      return { have, all, picks: l.filter(m => S.got[m.i]).length, places: l.length, lv, nx, max: table ? table.levels.at(-1) : null, next: l.filter(m => !S.got[m.i]).slice(0, 3), src: table && table.source }; };
    const seeds = track(/^Golden Seed/), tears = track(/^Sacred Tear/);
    if (TRACK.seeds) { const st = TRACK.seeds.steps.filter(x => x.seeds <= seeds.have).at(-1); seeds.charges = st ? st.charges : TRACK.seeds.start; seeds.nextAt = TRACK.seeds.steps.find(x => x.seeds > seeds.have) || null; seeds.maxCharges = TRACK.seeds.steps.at(-1).charges; }
    if (TRACK.tears) tears.potency = Math.min(tears.have, TRACK.tears.max);
    const bells = M.filter(m => m.alias == null && m.cat === 'Key Items' && /Bell Bearing/.test(m.title) && stepOf.has(m.i)).sort((a, b) => stepOf.get(a.i) - stepOf.get(b.i)).map(m => { const n = m.title.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, ''); return { m, info: TRACK.bells && TRACK.bells.list[n] || null }; });
    return { at, cats, areas, scadu: track(/^Scadutree Fragment/, TRACK.scadu), ash: track(/^Revered Spirit Ash/, TRACK.ash), larval: track(/^Larval Tear/), seeds, tears, bells, recent: S.recent.map(id => ROUTE.findIndex(s => s.id === id)).filter(k => k >= 0) };
  }
  function renderProgress() {
    const d = progressData(), dn = doneCount(), pt = profTotal() || 1, pct = (a, b) => b ? Math.round(a / b * 100) : 0, bar = (a, b) => '<i class="pgbar"><i style="width:' + (b ? a / b * 100 : 0) + '%"></i></i>';
    const own = d.cats.reduce((n, c) => n + c.own, 0), all = d.cats.reduce((n, c) => n + c.n, 0), another = planCount();
    const pset = S.profile === 'comp' ? null : [...new Set(ROUTE.filter(inP).flatMap(dueOf))], pown = pset ? pset.filter(m => S.got[m.i]).length : 0, ps = passedCount();   /* pset: what the active profile asks for */
    const sec = (t, r) => '<div class="over sec qh"><span>' + t + '</span><span>' + r + '</span></div>';
    const next = t => t.next.length ? '<div class="pgnext"><span>Next on the route</span>' + t.next.map(m => '<button data-pgo="' + stepOf.get(m.i) + '">Step ' + (stepOf.get(m.i) + 1) + ' &middot; ' + esc(chapter(ROUTE[stepOf.get(m.i)])) + ' &rsaquo;</button>').join('') + '</div>' : '';
    const x = n => String(n).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    const level = (name, t, unit) => '<div class="pgcard" data-pgt="' + name + '"><div class="pgtop"><b>' + esc(name) + '</b><span>' + (t.lv ? 'Level ' + t.lv.level + (t.max ? ' of ' + t.max.level : '') : t.have + ' of ' + t.all) + '</span></div>' + bar(t.have, t.all) +
      '<p>' + t.have + ' of ' + t.all + ' ' + unit + (t.places !== t.all ? ', from ' + t.picks + ' of ' + t.places + ' pickups ticked (some pickups give more than one).' : ' ticked.') + (t.lv && t.lv.dealt ? ' Damage dealt ' + x(t.lv.dealt) + 'x, damage taken ' + x(t.lv.taken) + 'x.' : '') + (t.nx ? ' Level ' + t.nx.level + ' at ' + t.nx.total + ' (' + (t.nx.total - t.have) + ' more).' : t.lv && t.max && t.lv.level === t.max.level ? ' Highest level.' : '') + (t.lv ? '' : ' The wiki page gave no level table.') + '</p>' + next(t) + '</div>';
    const figs = '<div class="j2figs pgfigs"><button data-pg="route"><b>' + d.at + ' <small>of ' + ROUTE.length + '</small></b><span>Walkthrough &middot; ' + walkedTxt() + ' of ' + esc(profName()) + ' walked</span></button><button data-pg="gear">' + (pset ? '<b>' + (pset.length - pown) + '</b><span>' + esc(profName()) + ' things missing &middot; ' + pown + ' of ' + pset.length + ' owned</span><small>All items: ' + (all - own) + ' missing</small>' : '<b>' + (all - own) + '</b><span>Collection items missing &middot; ' + own + ' of ' + all + ' owned</span>') + '</button><button data-pg="plan"><b>' + another + '</b><span>Need another journey</span></button></div>';
    const walk = sec('Where am I', walkedTxt() + ' walked') + '<p class="credit">Step ' + d.at + ' of ' + ROUTE.length + '. You have been through ' + ps + ' of ' + pt + ' stops of the ' + esc(profName()) + ' profile: ' + dn + ' with everything ticked, ' + (ps - dn) + ' with something left open.</p>' + bar(ps, pt);
    const gear = sec('What gear am I missing' + (pset ? ' &middot; all items' : ''), (all - own)) + (pset ? '<p class="credit" id="pgprof">The ' + esc(profName()) + ' profile asks for ' + pset.length + ' things, and ' + pown + ' of them are ticked. The list below is every item in the game.</p>' : '') + '<div id="pggear">' + d.cats.map(c => '<button class="pgrow" data-pgc="' + esc(c.c) + '"><img src="icons/' + c.f + '.png" alt=""><span><b>' + esc(c.c) + '</b>' + bar(c.own, c.n) + '</span><em>' + c.own + ' / ' + c.n + '</em></button>').join('') + '</div>';
    const plan = sec('What needs another journey', another) + '<button class="link wide" id="pgplan">Journey 2 plan &middot; ' + another + ' for another journey &rsaquo;</button>';
    const area = ph => { const l = d.areas.filter(a => a.phase === ph); return l.length ? '<details class="guide pgarea" data-pgph="' + esc(ph) + '"' + (ph === phase(currentStep() || ROUTE[0]) ? ' open' : '') + '><summary>' + esc(ph) + ' &middot; ' + l.reduce((n, a) => n + a.done, 0) + ' of ' + l.reduce((n, a) => n + a.stops, 0) + ' stops</summary>' + l.map(a => '<button class="pgrow" data-pgo="' + a.start + '" data-pga="' + a.k + '"><span><b>' + esc(a.label) + '</b>' + bar(a.done, a.stops) + '<small>' + a.done + ' of ' + a.stops + ' stops &middot; ' + a.got + ' of ' + a.things + ' things</small></span><em>' + pct(a.done, a.stops) + '%</em></button>').join('') + '</details>' : ''; };
    const areas = sec('Areas', d.areas.filter(a => a.done === a.stops).length + ' of ' + d.areas.length + ' complete') + area('Lands Between') + area('Shadow of the Erdtree') + area('Journey 2');
    const recent = sec('Recently visited', d.recent.length) + (d.recent.length ? d.recent.map(k => '<button class="pgrow pgrec" data-pgo="' + k + '"><em>' + (k + 1) + '</em><span><b>' + stHTML(k) + '</b><small>' + esc(chapter(ROUTE[k])) + '</small></span><i>&rsaquo;</i></button>').join('') : '<p class="credit">Steps you open show up here.</p>');
    const s = d.seeds, t = d.tears;
    const flask = '<div class="pgcard" data-pgt="Golden Seeds"><div class="pgtop"><b>Golden Seeds</b><span>' + (s.charges != null ? s.charges + ' of ' + s.maxCharges + ' flask charges' : s.have + ' of ' + s.all) + '</span></div>' + bar(s.have, s.all) + '<p>' + s.have + ' of ' + s.all + ' ticked.' + (s.charges != null ? (s.nextAt ? ' Flask charge ' + s.nextAt.charges + ' comes at ' + s.nextAt.seeds + (s.nextAt.seeds === 1 ? ' seed' : ' seeds') + ' (' + (s.nextAt.seeds - s.have) + ' more).' : ' Every charge is paid for.') + ' Counts seeds found on the map, not the ones you start with or spend.' : '') + '</p>' + next(s) + '</div>' +
      '<div class="pgcard" data-pgt="Sacred Tears"><div class="pgtop"><b>Sacred Tears</b><span>' + (t.potency != null ? 'Flask +' + t.potency + ' of +' + TRACK.tears.max : t.have + ' of ' + t.all) + '</span></div>' + bar(t.have, t.all) + '<p>' + t.have + ' of ' + t.all + ' ticked.' + (TRACK.tears ? ' The wiki: ' + TRACK.tears.total + ' tears exist and take the flask to +' + TRACK.tears.max + '.' : '') + '</p>' + next(t) + '</div>';
    const l = d.larval, larval = '<div class="pgcard" data-pgt="Larval Tears"><div class="pgtop"><b>Larval Tears</b><span>' + l.have + ' of ' + l.all + '</span></div>' + bar(l.have, l.all) + '<p>' + txHTML('One rebirth at Rennala each.', 'Hidden note') + '</p>' + next(l) + '</div>';
    const bg = d.bells.filter(b => S.got[b.m.i]).length, bells = '<details class="guide pgbells"><summary>Bell bearings &middot; ' + bg + ' of ' + d.bells.length + '</summary>' + d.bells.map(b => '<div class="pgbell' + (S.got[b.m.i] ? ' got' : '') + '"><button data-pgo="' + stepOf.get(b.m.i) + '"><b>' + (S.got[b.m.i] ? '&#10003; ' : '') + mHTML(b.m) + '</b><small>' + (hidM(b.m) ? '' : b.info && b.info.unlocks.length ? 'Unlocks: ' + esc(b.info.unlocks.slice(0, 8).join(', ')) + (b.info.unlocks.length > 8 ? ' +' + (b.info.unlocks.length - 8) : '') : 'Not in the wiki\'s bell bearing table') + '</small></button></div>').join('') + '</details>';
    const trackers = sec('Trackers', '') + level('Scadutree Blessing', d.scadu, 'Scadutree Fragments') + level('Revered Spirit Ash Blessing', d.ash, 'Revered Spirit Ashes') + flask + larval + bells + '<p class="credit">Levels and thresholds are the wiki\'s tables. The trackers count what you ticked in this app; pieces already spent or not yet spent are the same to them.</p>';
    listPage('Progress', 'Worked out from your ticks. Nothing here changes them.', '<button class="back">&lsaquo; Back to the route</button>' + figs + walk + gear + plan + areas + recent + (READY.track ? trackers : sec('Trackers', '') + '<p class="credit" id="pgwait">Loading the trackers…</p>'));
    const pane = $('#pane'); $('.back', pane).onclick = () => { showProg = false; renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
    pane.querySelectorAll('[data-pgo]').forEach(b => b.onclick = () => { showProg = false; go(+b.dataset.pgo); });
    const toCat = c => { showProg = false; progBack = true; S.tab = 'collection'; openCat = c; S.cfs = 'missing'; S.cf = {}; save(); render(); $('#pane').scrollTop = 0; };
    pane.querySelectorAll('[data-pgc]').forEach(b => b.onclick = () => toCat(b.dataset.pgc));
    const toPlan = () => { showProg = false; showPlan = true; planBack = true; renderRoute(); $('#pane').scrollTop = 0; };
    $('#pgplan', pane).onclick = toPlan;
    pane.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { const k = b.dataset.pg; if (k === 'plan') toPlan(); else if (k === 'gear') $('#pggear', pane).scrollIntoView({ block: 'start' }); else { showProg = false; renderRoute(); const s = currentStep(); if (s) drawStep(s, true); } });
  }
  function go(i) {
    if (!ROUTE[i]) return;
    questBack = null;
    dialog.close();
    S.cursor=ROUTE[i].id;
    S.tab='route'; keptTab=null; showOpen=false; showPlan=false; showProg=false; progBack=planBack=false; openInfo=null; peek=null;
    const url=new URL(location.href);
    url.searchParams.delete('step'); url.searchParams.delete('tab');
    history.replaceState(history.state,'',url);
    save(); render();
    $('#pane').scrollTop=0;
    $('.body').scrollTop=0;
  }
  function toolbar(s) {
    const i=ROUTE.indexOf(s);
    return '<div class="tools"><button id="browse"><img src="icons/tab-jump.png" alt="">Jump to</button><button id="read"><img src="icons/tab-guides.png" alt="">Guides</button>'+
      (s?'<button id="mark" aria-label="Bookmark step" aria-pressed="'+!!S.marks[s.id]+'"><img src="icons/tab-bookmark.png" alt=""></button><button id="prev" aria-label="Previous step" '+(i?'':'disabled')+'>‹</button><button id="forward" aria-label="Next without completing" '+(i===ROUTE.length-1?'disabled':'')+'>›</button>':'')+'</div>';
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
    const row=(i,s)=>'<button class="result'+(inP(s)?'':' outp')+'" data-go="'+i+'"'+(veiled(i)?' data-veil="1"':'')+'><em>'+(i+1)+'</em><span>'+(veiled(i)?'<i class="veil">Hidden stop · tap to reveal</i>':esc(s.title))+'<small>'+(inP(s)?'':'Outside '+esc(profName())+' · ')+esc(chapter(s))+(S.notes[s.id]?' · ✎ '+esc(S.notes[s.id].replace(/\s+/g,' ').slice(0,60)):'')+'</small></span><b>'+(S.later[s.id]?'↺':S.st[s.id]==='d'?'✓':S.marks[s.id]?'◆':i===current?'●':'›')+'</b></button>';
    const group=()=>library.map((p,i)=>p.group===mode?i:-1).filter(i=>i>=0);
    function display(){
      const query=normalize(input.value.trim());
      const terms=query.split(/\s+/);
      dialog.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
      let html='';
      if (reading) {
        if (!library) return;
        if (S.page!=null && library[S.page]?.group===mode && !query) html='<button class="resume" data-page="'+S.page+'">Continue · '+esc(library[S.page].title)+'</button>';
        // a page whose title answers the search comes before one that only mentions it: title from its first word, title anywhere,
        // its region, and last the text (those say so)
        const found=[];
        for(const i of group()){
          const p=library[i];
          if (query && !terms.every(t=>(p.search??=normalize([p.title,p.region,...p.body].join(' '))).includes(t))) continue;
          const ti=normalize(p.title), re=normalize(p.region||'');
          found.push([!query?0:ti.startsWith(query)?0:terms.every(t=>ti.includes(t))?1:terms.every(t=>(ti+' '+re).includes(t))?2:3,i]);
        }
        found.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
        for(const [rank,i] of found){ const p=library[i];
          html+='<button class="result" data-page="'+i+'" data-rank="'+rank+'"><span>'+esc(p.title)+'<small>'+esc(p.region||p.group)+(rank===3?' · mentioned in the text':'')+'</small></span><b>›</b></button>';
        }
      } else if(mode==='Chapters' && !query) {
        const first=ROUTE.findIndex(s=>S.st[s.id]!=='d'&&inP(s));
        if(first>=0) html='<button class="resume" data-go="'+first+'">First unfinished · '+(first+1)+(veiled(first)?'':' · '+esc(ROUTE[first].title))+'</button>';
        const back=ROUTE.filter(s=>S.later[s.id]).length;
        if(back) html+='<button class="resume" data-mode="Later">Return visits · '+back+'</button>';
        html='<button class="resume" data-prog="1">Progress · '+walkedTxt()+' walked · areas, gear and trackers</button>'+html;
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
        const hay=veiled(i)?normalize(chapter(s)):S.notes[s.id]?index[i]+' '+normalize(S.notes[s.id]):index[i];   // your own notes are searched too; a hidden stop only by its chapter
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
      if (b.dataset.veil) { revealed.add('s'+b.dataset.go); const y=results.scrollTop; display(); results.scrollTop=y; return; }
      if (b.hasAttribute('data-go')) go(+b.dataset.go);
      if (b.hasAttribute('data-prog')) return openProgress();
      if (b.hasAttribute('data-plan')) { dialog.close(); S.tab='route'; keptTab=null; showOpen=false; showProg=false; planBack=false; showPlan=true; save(); render(); $('#pane').scrollTop=0; }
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
    if (showProg) return renderProgress();
    if (showPlan) return renderPlan();
    if (showOpen) return renderOpen();
    const pane = $('#pane'), s = currentStep(), total = ROUTE.length, dn = doneCount(), ptotal = profTotal() || 1;
    if (!s) { stepLayer.clearLayers(); pathLayer.clearLayers(); markerOf.clear(); spot.clearLayers(); pane.innerHTML = `${toolbar(null)}<div class="listhead"><h1>Route complete</h1></div><div class="list"><p class="lead">Every step is done.</p>${S.hist.length ? '<button class="link wide" id="undo">&#8630; Undo the last step</button>' : ''}</div>`;
      wireTools(null); const u = $('#undo', pane); if (u) u.onclick = () => { const id = S.hist.pop(); delete S.st[id]; save(); renderRoute(); const c = currentStep(); if (c) drawStep(c, true); }; return; }
    const keep = $('.body', pane) ? $('.body', pane).scrollTop : 0;
    const pos = ROUTE.indexOf(s) + 1, grab = grabOf(s), extra = extraOf(s), nx = nextAfter(s), open = grab.filter(isOpen).length, dueP = dueOf(s), openP = holdOf(s).filter(isOpen).length;
    // what the step is about, and what merely lies close to its path
    const own = new Set(s.m), here = grab.filter(m => own.has(m.i)), onway = grab.filter(m => !own.has(m.i)), got = l => l.filter(m => S.got[m.i]).length, due = l => l.filter(m => !S.skip[m.i] || S.got[m.i]).length;
    const twins = new Map(); for (const m of grab) { if (!twins.has(m.title)) twins.set(m.title, []); twins.get(m.title).push(m); }
    const twin = m => { const l = twins.get(m.title); if (!l || l.length < 2) return ''; return new Set(l.map(x => x.label)).size === l.length ? m.label : (m.label ? m.label + ' · ' : '') + (l.indexOf(m) + 1) + ' of ' + l.length + ' here'; };
    const para = s.text.length ? s.text : ['Explore this place and pick up everything listed below.'];
    // long wiki text: s.show = [from, to) is shown, the paragraphs before and after it are folded, never left out
    const show = s.show || [0, para.length], paras = l => l.map(p => p.startsWith('## ') ? `<h3>${esc(p.slice(3))}</h3>` : `<p>${esc(p)}</p>`).join('');
    const fold = (a, b, label) => b > a ? `<details class="guide wfold"><summary>${label} &middot; ${b - a} paragraph${b - a > 1 ? 's' : ''}</summary>${paras(para.slice(a, b))}</details>` : '';
    const back = nearbyLeft(s), openAll = leftOpen().length, buyAll = toBuy().length;
    /* point of no return: the earlier stops that close once this step is done (route.json "closes"). They all lie
       before the step shown, so their names are never veiled; a warning that names a boss ahead still is. */
    const closing = (s.closes || []).map(id => ROUTE.findIndex(x => x.id === id)).filter(i => i >= 0), unsafe = closing.filter(i => S.st[ROUTE[i].id] !== 'd');
    /* "Next:" is where Done leads. When that is not the stop right after this one (you went back, or stops in between are done), it says so. */
    const nxAt = nx ? ROUTE.indexOf(nx) : -1, nxLab = nxAt === pos ? 'Next:' : 'Next open &middot; step ' + (nxAt + 1) + ':';
    const noReturn = closing.length ? `<details class="guide noreturn"${unsafe.length ? ' open' : ''}><summary>Point of no return &middot; ${closing.length - unsafe.length} of ${closing.length} secured</summary><p class="soldnote">${unsafe.length ? 'These stops close once you do this step. Finish them first, or go on knowingly.' : 'Every stop that closes here is done.'}</p>${unsafe.map(i => `<button class="nr" data-nr="${i}"><em>${i + 1}</em><span>${esc(ROUTE[i].title)}<small>${txHTML(unSubj(ROUTE[i].title, ROUTE[i].miss || ''), 'Hidden note')}</small></span><b>&rsaquo;</b></button>`).join('')}</details>` : '';
    pane.innerHTML = `
      ${toolbar(s)}<div class="head">
        <div class="steprow${openAll && buyAll ? ' two' : ''}"><span class="over gold">Step ${pos} of ${total}${s.journey===2?' · NG+':''}</span><span style="display:flex;align-items:center">${openAll ? `<button class="chip" id="openb" aria-label="${openAll} things left open on stops you passed">${openAll} open</button>` : ''}${buyAll ? `<button class="chip buy" id="buyb" aria-label="${buyAll} things still to buy from merchants you have been to">${buyAll} to buy</button>` : ''}<span class="meta">${walkedTxt()}<span class="wk"> walked</span></span></span></div>
        <div class="bar"><i style="width:${walkedShare() * 100}%;min-width:${walkedShare() ? 3 : 0}px"></i></div>
        <h1 class="title">${esc(s.title)}</h1>
        <div class="regrow">${s.region ? `<div class="reg">${esc(s.region)}${areaNew(s) ? ' &middot; '+esc(s.area) : ''}</div>` : '<span></span>'}${S.profile === 'comp' ? '' : `<button class="ptag${inP(s) ? '' : ' out'}" id="ptag" aria-label="${esc(profName())} profile: ${inP(s) ? dn + ' of ' + profTotal() + ' stops walked' : 'this stop is outside the profile'}. Open the settings">${inP(s) ? esc(profName()) : 'outside the profile'}</button>`}</div>
        </div><div class="body">
        ${s.advice ? `<aside><strong>${s.journey===2?'Journey 2':'Route note'}</strong>${esc(s.advice)}</aside>` : ''}
        ${noReturn}
        ${s.id==='rm:w49-6'||s.id==='rm:d20-64'||s.id==='rm:w15-72'?'<button class="link wide" id="hold">Roundtable checklist ›</button>':''}
        ${s.journey===2||/^(Endings|New Game Plus Preparation)$/.test(s.region)?'<button class="link wide" id="j2plan">Journey 2 plan ›</button>':''}
        ${dmapBtn(s)}
        ${s.travel ? `<div class="travel">Nearest grace · <b>${esc(s.travel)}</b></div>` : ''}
        <div class="sechead"><span class="over">Walkthrough</span>${dueP.length ? `<button class="link" id="jump">To do &middot; ${got(dueP)} of ${due(dueP)} &darr;</button>` : ''}</div>
        <div class="dir">${shot(s.imgs[0], 'lead')}${s.card != null && cardOf(M[s.card]) && cardOf(M[s.card]).img ? `<img class="shot lead cardlead${cardOf(M[s.card]).boss ? '' : ' item'}" data-card="${s.card}" loading="lazy" src="cards/${esc(cardOf(M[s.card]).img)}?v=${CARDS.v || 1}" alt="">` : ''}${fold(0, show[0], 'The way here')}${paras(para.slice(show[0], show[1]))}${fold(show[1], para.length, 'More from the wiki')}${s.imgs.length > 1 ? `<div class="strip">${s.imgs.slice(1).map(f => shot(f, 'thumb')).join('')}</div>` : ''}</div>
        ${s.place && (s.place.walk.length || s.place.notes.length || s.place.img) ? `<div class="over sechead">${esc(s.place.title)} in detail</div><div class="dir">${shot(s.place.img, 'lead')}${s.place.walk.map(p => p.startsWith('## ') ? `<h3>${esc(p.slice(3))}</h3>` : `<p>${esc(p)}</p>`).join('')}${s.place.notes.length ? `<h3>Notes</h3><ul>${s.place.notes.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>` : ''}
        ${(s.guide || []).map(g => `<details class="guide"><summary>Wiki walkthrough: ${esc(g.title)}</summary><div class="dir">${g.text.map(p => `<p>${esc(p)}</p>`).join('')}</div></details>`).join('')}
        ${(s.tips || []).length ? `<details class="guide"><summary>Completion sheet notes &middot; ${s.tips.length}</summary><div class="dir">${s.tips.map(g => `<h3>${esc(g.title)}</h3>${g.text.map(p => `<p>${esc(p)}</p>`).join('')}`).join('')}</div></details>` : ''}
        ${(s.links || []).length ? `<div class="steplinks">${s.links.map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.t)} &rsaquo;</a>`).join('')}</div>` : ''}
        ${s.miss ? `<div class="miss"><b>Missable:</b> ${esc(s.miss)}</div>` : ''}
        ${grab.length ? `<div class="sechead" id="todo"><span class="over">Here &middot; ${got(here)} of ${due(here)}</span>${grab.length > 1 ? `<button class="link" id="allb">${open ? 'Tick all' : 'Untick all'}</button>` : ''}</div>
        ${here.map(m => checkHTML(m, twin(m))).join('')}` : ''}
        ${onway.length ? `<div class="sechead"><span class="over">Nearby &middot; ${got(onway)} of ${due(onway)}</span></div>${onway.map(m => checkHTML(m, twin(m))).join('')}` : ''}
        ${(s.sell || []).length ? `<details class="guide sold"${S.soldOpen ? ' open' : ''}><summary>Sold here &middot; ${s.sell.filter(i => S.got[i]).length} of ${s.sell.length} bought</summary><p class="soldnote">Buy these when you can afford them. They do not hold the step open.</p>${s.sell.map(i => checkHTML(M[i], M[i].desc.replace(/^Sold by .*? for /, '').replace(/.$/, ''))).join('')}</details>` : ''}
${(s.farm || []).length ? `<details class="guide farm"${S.farmOpen ? ' open' : ''}><summary>Found or farmed around here &middot; ${s.farm.filter(i => S.got[i]).length} of ${s.farm.length}</summary><p class="soldnote">Mostly drops from ordinary enemies and class starting gear. They do not hold the step open.</p>${s.farm.map(i => checkHTML(M[i], M[i].desc.length > 70 ? M[i].desc.slice(0, 68).replace(/\s+\S*$/, '') + ' ...' : M[i].desc)).join('')}</details>` : ''}
        ${back.length ? `<div class="sechead"><span class="over warn">Left open nearby &middot; ${back.length}</span></div>${back.map(m => checkHTML(m, 'from ' + ROUTE[stepOf.get(m.i)].title)).join('')}` : ''}
        ${extra.length ? `<button class="link wide" id="xt">${S.extras ? 'Hide' : 'Show'} ${extra.length} nearby materials</button>${S.extras ? extra.map(checkHTML).join('') : ''}` : ''}
        <details class="guide note" id="noted"${noteFor === s.id || S.notes[s.id] ? ' open' : ''}><summary>Your note${S.notes[s.id] ? ' &middot; saved' : ''}</summary><textarea id="note" rows="3" maxlength="2000" aria-label="Your note for this step" placeholder="Anything to remember about this stop">${esc(S.notes[s.id] || '')}</textarea></details>
      </div>
      <div class="foot">
        <div class="go"><button class="later" id="later" aria-pressed="${!!S.later[s.id]}" aria-label="${S.later[s.id] ? 'Marked as a return visit. Tap to unmark' : 'Come back later'}"><img src="icons/tab-later.png" alt="">Later</button><button class="done">${openP ? `Next step<small>${openP} left open</small>` : 'Done'}</button></div>
        <div class="undo"><span class="next">${nx ? (veiled(ROUTE.indexOf(nx)) ? `${nxLab} <button class="veil" id="nxveil">hidden &middot; tap to reveal</button>` : `${nxLab} <b>${esc(nx.title)}</b>${nx.boss ? '<em>Boss</em>' : ''}`) : Object.values(S.st).some(v => v === 'l' || v === 's') ? 'Next: what you left open' : 'Last step'}</span>${S.hist.length ? '<button id="undo"><img src="icons/tab-undo.png" alt="">Undo</button>' : ''}</div>
      </div>`;
    wireProg(); noteRecent(s); afterStep(s);
    if ($('#hold')) $('#hold').onclick=()=>{S.tab='collection';openCat='@hold';save();render();};
    if ($('#j2plan')) $('#j2plan').onclick=()=>{planBack=false;showPlan=true;renderRoute();$('#pane').scrollTop=0;};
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
    if ($('#nxveil')) $('#nxveil').onclick = () => { revealed.add('s' + ROUTE.indexOf(nx)); renderRoute(); };
    const ob = $('#openb', pane); if (ob) ob.onclick = () => { showOpen = true; renderRoute(); };
    const bb = $('#buyb', pane); if (bb) bb.onclick = () => { showOpen = 'buy'; renderRoute(); };
    const jump = $('#jump', pane); if (jump) jump.onclick = () => $('#todo', pane).scrollIntoView({ behavior: 'smooth', block: 'start' });
    pane.querySelectorAll('.shot:not(.cardlead)').forEach(im => im.onclick = () => zoomPicture(im.src));
    $('.done', pane).onclick = () => finish(s, openP ? 'l' : 'd');
    // what the profile does not ask for is shown, only quieter; in Absolute 100% the shop and farm lists count
    if (S.profile !== 'comp') { const dueSet = new Set(dueP.map(m => m.i)); pane.querySelectorAll('#todo ~ .chk, .body > .chk').forEach(r => { if (!r.closest('details') && !dueSet.has(+r.dataset.i) && M[+r.dataset.i].kind === 'g') r.classList.add('nodue'); });
      if (S.profile === 'abs') pane.querySelectorAll('.soldnote').forEach(p => p.textContent = p.textContent.replace('They do not hold the step open.', 'They do not hold the step open. What you have not bought waits under “to buy”.')); }
    const pt = $('#ptag', pane); if (pt) pt.onclick = () => { S.tab = 'settings'; save(); render(); };
    // "Later": a return visit. Nothing is ticked or completed; the step waits under Jump to > Later.
    $('#later', pane).onclick = () => { if (S.later[s.id]) { delete S.later[s.id]; save(); renderRoute(); return; } S.later[s.id] = 1; const i = ROUTE.indexOf(s); if (ROUTE[i + 1]) go(i + 1); else { save(); renderRoute(); } };
    const nt = $('#note', pane), nd = $('#noted', pane);
    nt.oninput = () => { if (nt.value.trim()) S.notes[s.id] = nt.value; else delete S.notes[s.id]; $('summary', nd).textContent = 'Your note' + (S.notes[s.id] ? ' · saved' : ''); clearTimeout(noteTimer); noteTimer = setTimeout(() => { noteTimer = 0; save(); }, 400); };
    nt.onblur = () => { clearTimeout(noteTimer); noteTimer = 0; save(); };
    nd.ontoggle = () => { noteFor = nd.open ? s.id : null; };
    const u = $('#undo', pane); if (u) u.onclick = () => { const id = S.hist.pop(); delete S.st[id]; S.cursor=id; peek = null; openInfo = null; save(); renderRoute(); drawStep(currentStep(), true); };
  }
  function finish(s, how) {
    questBack = null; if (S.intro === 0) S.intro = 1;
    $('#pane').scrollTop = 0;
    if (peek != null) { history.replaceState(history.state,'',location.pathname); keptTab=null; }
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
      ${back ? `<div class="fchips" id="fchips">${FILTERS.filter(f => S.cf[f[0]] || list.some(m => chipHas(f[0], m))).map(f => `<button class="fchip" data-f="${f[0]}" aria-pressed="${!!S.cf[f[0]]}">${f[1]}</button>`).join('')}</div>` : ''}`);
    if (back) { $('select', head).value = S.cfs; head.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const k = b.dataset.f; if (S.cf[k]) delete S.cf[k]; else { S.cf[k] = 1; if (k === 'base') delete S.cf.dlc; if (k === 'dlc') delete S.cf.base; }
      head.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', !!S.cf[x.dataset.f])); save(); paint(true); }); }
    const results=$('.list');
    const locationOf=m=>stepOf.get(owner(m.i));
    const hid=m=>hidM(m);   /* spoilers: a boss not yet reached, and what is named after one */
    const sameName = new Map(); for (const m of list) { if (!sameName.has(m.title)) sameName.set(m.title, []); sameName.get(m.title).push(m); }
    const placeOf = m => { const s = ROUTE[locationOf(m)]; return s ? chapter(s).replace(/\s*\(.*\)$/, '') : MAPNAME[m.map] || ''; };
    const fullName = m => { const l = sameName.get(m.title); if (l.length < 2) return m.title; const w = placeOf(m), k = locationOf(m); return m.title + ' (' + [w, l.filter(x => placeOf(x) === w).length > 1 && k != null ? 'step ' + (k + 1) : ''].filter(Boolean).join(', ') + ')'; };
    function paint(reset) {
      const term=normalize($('input',head).value);
      const status=$('select',head).value, world=$('#world').value, category=$('#category')?.value;
      const visible=list.filter(m=>{
        const s=ROUTE[locationOf(m)];
        return (!world||world===m.map) && (!category||category===m.cat) && (!back||passes(m))
          && (status==='all'||(status==='done')===!!S.got[m.i])
          && normalize((hid(m)?'':m.title)+' '+(s?.region||'')).includes(term);
      });
      if ($('#order').value==='name') visible.sort((a,b)=>a.title.localeCompare(b.title));
      else visible.sort((a,b)=>(locationOf(a)??1e6)-(locationOf(b)??1e6));
      $('#cnt').textContent=count(list)+' complete · '+visible.length+' shown';
      const y=reset?0:results.scrollTop;
      results.innerHTML=(back?'<button class="back">‹ '+(progBack&&S.tab==='collection'?'Back to Progress':'All categories')+'</button>':'')+(visible.map(m=>{
        const k=locationOf(m), s=ROUTE[k];
        const info=s?'Step '+(k+1)+' · '+chapter(s):MAPNAME[m.map]||(MK.hold.includes(m.i)?'Roundtable Hold':'Starting inventory');
        if (hid(m)) return '<button class="veilrow" data-reveal="m'+m.i+'"><b>Hidden '+(m.cat==='Bosses'?'boss':'item')+'</b><small>'+esc(info)+' · tap to reveal</small></button>';
        return rowHTML(m,info+(m.src==='farm'?' · Farm':m.src==='sold'?' · Shop':''),sameName.get(m.title).length>1?fullName(m):null);
      }).join('')||'<p>No matches for these filters.</p>');
      if(back) $('.back').onclick=back;
      wireRows(results);
      results.querySelectorAll('[data-reveal]').forEach(b=>b.onclick=()=>{ revealed.add(b.dataset.reveal); paint(false); });
      results.scrollTop=y;
    }
    head.oninput=()=>{ if (back && S.cfs!==$('select',head).value) { S.cfs=$('select',head).value; save(); } paint(true); };
    refreshCounts=()=>paint(false);
    paint(true);
  }
  function renderBosses() { catalogue('Bosses',BOSSES); }
  // ---------- checklists that are not on the map (from Redmaw's sheets: questlines, achievements, New Game Plus) ----------
  const lineHTML = l => `<button class="chk ql${S.chk[l.id] ? ' got' : ''}" data-q="${esc(l.id)}" style="padding-left:${(l.d || 0) * 18}px"><span class="cn">${l.opt ? '<em class="tag">Optional</em> ' : ''}${l.name ? `<b>${esc(l.name)}</b>: ` : ''}${S.chk[l.id] ? esc(l.text) : txHTML(l.text, 'Hidden line')}${l.miss ? `<small class="qmiss">Missable${l.miss === 'Missable' ? '' : ': ' + (S.chk[l.id] ? esc(l.miss) : txHTML(l.miss, 'hidden'))}</small>` : ''}</span><span class="box" aria-hidden="true"></span></button>`;
  const doneOf = sec => sec.lines.filter(l => S.chk[l.id]).length, doneAll = list => list.reduce((n, s) => n + doneOf(s), 0), sizeAll = list => list.reduce((n, s) => n + s.lines.length, 0);
  function wireChecks(root, again) { root.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const id = b.dataset.q; if (S.chk[id]) delete S.chk[id]; else S.chk[id] = 1; save(); const list = $('.list'), y = list ? list.scrollTop : 0; again(); if ($('.list')) $('.list').scrollTop = y; }); }
  function checklistPage(title, list, back, lead) {
    listPage(title, `${doneAll(list)} of ${sizeAll(list)} done`, `<button class="back">&lsaquo; ${back}</button>${lead ? `<p class="lead">${lead}</p>` : ''}` + list.map(sec => `<div class="over sec qh"><span>${esc(sec.name)}</span><span>${doneOf(sec)} of ${sec.lines.length}</span></div>` + sec.lines.map(lineHTML).join('')).join(''));
    wireChecks($('#pane'), () => { checklistPage(title, list, back, lead); $('.back').onclick = goBack; }); }
  let goBack = () => {};
  // the open group is kept in the save, so a reload comes back to it
  let openCat = typeof S.ocat === 'string' && (S.ocat[0] === '@' ? ['@hold', '@farm', '@search', '@achievements', '@ngplus'].includes(S.ocat) : !!MK.cats[S.ocat]) ? S.ocat : null;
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
      return `<div class="over sec qh"><span>${txHTML(name, 'Hidden boss')}</span><span>${count(items)}</span></div>
        <p class="credit">${copy?'Journey 1 · Duplicate '+(copy===2?'twice':'once'):'One reward per journey'}</p>`+
        items.map((m,i)=>rowHTML(m,copy?'Journey 1':'Journey '+(i+1))).join('');
    }).join('');
    listPage('Roundtable Hold',remaining+' of 51 remembrance rewards missing',
      '<button class="back">‹ Collection</button><details class="guide"><summary>How to spend ten duplications</summary>'+
      (S.spoil && !revealed.has('xdup') ? '<p>' + vHTML('This names bosses', 'xdup') + '</p></details>' + '<details hidden>' : '') +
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
    if ((S.ocat || null) !== (openCat || null)) { S.ocat = openCat; save(); }
    const cats = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'g' && !['Bosses', 'NPCs', 'NPC Invaders'].includes(c));
    const all = M.filter(m => m.alias==null && cats.includes(m.cat));
    if(openCat==='@hold') return roundtable();
    if(openCat==='@farm') { if (READY.farm) return farming(); listPage('Farming', 'Loading…', '<button class="back">&lsaquo; All categories</button><p class="lead" id="fwait">Loading the farming list…</p>'); $('.back').onclick = () => { openCat = null; renderCollection(); }; return; }
    if (openCat) {
      if (openCat === '@achievements' || openCat === '@ngplus') { const ach = openCat === '@achievements'; goBack = () => { openCat = null; renderCollection(); };
        checklistPage(ach ? 'Achievements' : 'New Game Plus', ach ? EXTRA.achievements : EXTRA.ngplus, 'All categories', ach ? 'Every achievement and how to earn it.' : 'What is worth doing again in a later cycle, for the things one playthrough gives only once.'); $('.back').onclick = goBack; refreshCounts = () => {}; return; }
      const search=openCat==='@search';
      return catalogue(search?'Find gear & items':openCat,search?all:all.filter(m=>m.cat===openCat),()=>{openCat=null; if (progBack) { progBack=false; return openProgress(); } renderCollection();});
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
  // ---------- quest tracking (tables: tools/build-quests.mjs) ----------
  // A stage is ticked for the player only when one action says so beyond doubt: the reward that one stage alone gives was
  // ticked, or the step holding that one conversation was completed. Looking at a person's pin never ticks anything.
  const QD = n => (QUESTS.quests || {})[n] || {}, qLine = (q, l) => (QD(q.name).lines || {})[l.id] || {};
  const routeIx = new Map(ROUTE.map((s, k) => [s.id, k]));
  const QST = { active: 'Active', new: 'Not started', done: 'Finished', late: 'Deadline passed', closed: 'Closed' };
  const qInit = () => { S.qf ??= 'all'; S.qchoice ??= {}; S.qhist ??= []; S.qoff ??= {}; S.qfail ??= {}; };
  const qChoiceOf = (q, optId) => (QD(q.name).choices || []).find(c => c.options.some(o => o.id === optId));
  const qKey = c => c.options[0].id, qNote = l => /^note\b/i.test(l.text);
  const qUntaken = (q, l) => { const o = qLine(q, l).opt; if (!o) return false; const c = qChoiceOf(q, o), pick = c && S.qchoice[qKey(c)]; return !!pick && pick !== o; };
  function qNext(q) { for (const l of q.lines) { if (l.opt || qNote(l) || S.chk[l.id]) continue; const o = qLine(q, l).opt; if (!o) return { line: l }; const c = qChoiceOf(q, o), pick = S.qchoice[qKey(c)]; if (!pick) return { choice: c }; if (pick === o) return { line: l }; } return null; }
  function qStages(q) { let all = 0, done = 0; const seen = new Set();
    for (const l of q.lines) { if (l.opt || qNote(l)) continue; const o = qLine(q, l).opt;
      if (o) { const k = qKey(qChoiceOf(q, o)), pick = S.qchoice[k]; if (!pick) { if (!seen.has(k)) { seen.add(k); all++; } continue; } if (pick !== o) continue; }
      all++; if (S.chk[l.id]) done++; }
    return { all, done }; }
  const qPoints = q => (QD(q.name).closes || []).filter(c => routeIx.has(c.at));
  const qAhead = q => qPoints(q).filter(c => S.st[c.at] !== 'd').sort((a, b) => routeIx.get(a.at) - routeIx.get(b.at));
  const qMissed = q => qPoints(q).filter(c => S.st[c.at] === 'd' && (c.by || []).some(id => routeIx.has(id) && S.st[id] !== 'd'));
  function qStatus(q) { if (S.qfail[q.name]) return 'closed'; const touched = q.lines.some(l => S.chk[l.id]); if (touched && !qNext(q)) return 'done'; if (qMissed(q).length) return 'late'; return touched ? 'active' : 'new'; }
  function qLog(q, id, on, how, extra) { S.qhist.push({ q: q.name, id, on, how, t: Date.now(), ...extra }); if (S.qhist.length > 300) S.qhist.splice(0, S.qhist.length - 300); }
  function qSync() { qInit(); let changed = 0;
    for (const q of EXTRA.quests) { const talks = new Map();
      for (const l of q.lines) { const a = qLine(q, l).at; if (a != null && stepOf.has(a)) talks.set(stepOf.get(a), (talks.get(stepOf.get(a)) || 0) + 1); }
      for (const l of q.lines) { if (S.chk[l.id] || S.qoff[l.id]) continue; const R = qLine(q, l); let how = null;
        if (R.auto != null && S.got[R.auto]) how = 'reward';
        else if (R.at != null && !R.opt && stepOf.has(R.at) && talks.get(stepOf.get(R.at)) === 1 && S.st[ROUTE[stepOf.get(R.at)].id] === 'd') how = 'step';
        if (!how) continue; const extra = { m: how === 'reward' ? R.auto : R.at };
        if (R.opt) { const k = qKey(qChoiceOf(q, R.opt)); if (S.qchoice[k] && S.qchoice[k] !== R.opt) continue; if (!S.qchoice[k]) { extra.c = [k, null]; S.qchoice[k] = R.opt; } }
        S.chk[l.id] = 1; qLog(q, l.id, 1, how, extra); changed++; } }
    if (changed) save(); }
  function qChoose(q, c, optId, l) { const k = qKey(c), prev = S.qchoice[k] || null, un = [];
    if (prev && prev !== optId) for (const o of c.options) if (o.id !== optId) for (const id of [o.id, ...o.lines]) if (S.chk[id]) { delete S.chk[id]; un.push(id); }
    S.qchoice[k] = optId; const set = [...new Set([optId, l ? l.id : optId])].filter(id => !S.chk[id]); for (const id of set) { S.chk[id] = 1; delete S.qoff[id]; }
    qLog(q, optId, 1, 'choice', { c: [k, prev], un, set }); }
  function qTap(q, l) { const R = qLine(q, l);
    if (S.chk[l.id]) { delete S.chk[l.id]; if (R.auto != null || R.at != null) S.qoff[l.id] = 1; qLog(q, l.id, 0, 'tap'); return true; }
    if (R.opt) { const c = qChoiceOf(q, R.opt); if (S.qchoice[qKey(c)] !== R.opt) { qAsk(q, c, R.opt, l); return false; } }
    S.chk[l.id] = 1; delete S.qoff[l.id]; qLog(q, l.id, 1, 'tap'); return true; }
  function qUndo(q) { const e = [...S.qhist].reverse().find(x => x.q === q.name && !x.u); if (!e) return; e.u = 1;
    const back = c => { if (!c) return; if (c[1]) S.qchoice[c[0]] = c[1]; else delete S.qchoice[c[0]]; };
    if (e.how === 'closed') delete S.qfail[q.name]; else if (e.how === 'reopen') S.qfail[q.name] = 1;
    else if (e.how === 'choice') { for (const id of e.set || []) delete S.chk[id]; for (const id of e.un || []) S.chk[id] = 1; back(e.c); }
    else { if (e.on) { delete S.chk[e.id]; if (e.how !== 'tap') S.qoff[e.id] = 1; } else S.chk[e.id] = 1; back(e.c); } }
  const qThings = ids => { const g = new Map(); for (const i of ids || []) { if (!M[i]) continue; const n = baseName(M[i].title); g.set(n, g.get(n) || !!S.got[i]); } return [...g].map(([n, has]) => '<span class="q2it' + (has ? ' has' : '') + '">' + (has ? '&#10003; ' + esc(n) : txHTML(n, 'Hidden')) + '</span>').join(''); };
  const qStepBtn = k => '<button class="q2btn" data-qstep="' + k + '">Step ' + (k + 1) + ' &rsaquo;</button>';
  let qShown = null, qHistOpen = null;
  function qCard(q) { const D = QD(q.name), st = qStatus(q), n = qNext(q), sg = qStages(q), byId = new Map(q.lines.map(l => [l.id, l])), text = id => byId.has(id) ? byId.get(id).text.replace(/:$/, '') : '';
    const of = ids => ids.flatMap(id => (D.lines || {})[id] || []);
    let h = '<div class="q2top"><b class="q2tag q2-' + st + '">' + QST[st] + '</b><span>' + sg.done + ' of ' + sg.all + ' stages done</span></div>';
    for (const c of D.choices || []) { const pick = S.qchoice[qKey(c)]; if (pick) h += '<p class="q2p"><em>You chose</em>' + esc(text(pick)) + '</p>'; }
    const vt = t => txHTML(t, 'Hidden line');
    const cur = n && (n.line || byId.get(n.choice.ask) || byId.get(n.choice.options[0].id));
    if (n && n.line) h += '<p class="q2p q2next"><em>Next</em>' + vt(n.line.text) + '</p>';
    if (n && n.choice) { h += '<p class="q2p q2next"><em>Your choice</em>' + vt(text(n.choice.ask) || 'Pick how this ends.') + '</p>';
      for (const o of n.choice.options) { const R = of([o.id, ...o.lines]), gives = qThings(R.flatMap(r => r.gives || [])), needs = qThings(R.flatMap(r => r.needs || []));
        h += '<button class="q2opt" data-qopt="' + esc(o.id) + '"><b>' + vt(text(o.id)) + '</b>' + (gives ? '<small>Gives: ' + gives + '</small>' : '') + (needs ? '<small>Needs: ' + needs + '</small>' : '') + '</button>'; } }
    if (cur) { let w = null; for (let j = q.lines.indexOf(cur); j >= 0 && !w; j--) { const a = qLine(q, q.lines[j]).at; if (a != null && M[a]) w = { m: M[a], here: q.lines[j] === cur, near: [...new Set((qLine(q, q.lines[j]).place || []).filter(i => M[i]).map(i => baseName(M[i].title)))].slice(0, 2).join(', ') }; }
      const wh0 = q.where || (QUESTS.quests[q.name] || {}).where;
      /* nothing on the map up to this stage and no place by name either: the next stage that has a point on the map, said as such */
      if (!w && !(wh0 && wh0.text)) for (let j = q.lines.indexOf(cur) + 1; j < q.lines.length && !w; j++) { const a = qLine(q, q.lines[j]).at; if (a != null && M[a]) w = { m: M[a], here: false, later: true, near: '' }; }
      if (w) h += '<p class="q2p"><em>' + (w.here ? 'Where they are' : w.later ? 'Next place on the map' : 'Last place named') + '</em>' + esc(w.m.title) + (w.near ? ' &middot; ' + esc(w.near) : '') + (w.m.map ? ' &middot; ' + esc(MAPNAME[w.m.map] || '') : '') + '<br><button class="q2btn" data-qmap="' + w.m.i + '">Show on map</button>' + (stepOf.has(w.m.i) ? qStepBtn(stepOf.get(w.m.i)) : '') + '</p>';
      else { const wh = q.where || (QUESTS.quests[q.name] || {}).where;   /* a person with no point on the map (Roundtable Hold): the place by name, and why there is no map button */
        if (wh && wh.text) h += '<p class="q2p" data-qwhere><em>Where they are</em>' + esc(wh.text) + (wh.offMap ? '<small class="q2off">' + esc(wh.text) + ' is not on the map: it is reached by fast travel only.</small>' : '') + '</p>'; } }
    if (n && n.line) { const R = qLine(q, n.line), needs = qThings(R.needs), boss = qThings(R.boss) + (R.bossn || []).map(b => '<span class="q2it">' + txHTML(b, 'Hidden boss') + '</span>').join(''), gives = qThings(R.gives);
      if (needs) h += '<p class="q2p"><em>Needs</em>' + needs + '</p>'; if (boss) h += '<p class="q2p"><em>Bosses named</em>' + boss + '</p>'; if (gives) h += '<p class="q2p"><em>Gives</em>' + gives + '</p>'; }
    if (st !== 'done') { for (const c of qMissed(q)) h += '<p class="q2p q2dead"><em>Passed with a part left open</em>' + stHTML(routeIx.get(c.at)) + qSubj(c) + '<small>' + txHTML(c.why || '', 'Hidden note') + '</small></p>';
      for (const c of qAhead(q).slice(0, 3)) h += '<p class="q2p q2dead"><em>Closes at</em>' + stHTML(routeIx.get(c.at)) + qSubj(c) + '<small>' + (veiled(routeIx.get(c.at)) ? '' : txHTML(c.why || '', 'Hidden note')) + '</small>' + qStepBtn(routeIx.get(c.at)) + '</p>'; }
    const j2 = (D.j2 || []).filter(id => routeIx.has(id)).slice(0, 4);
    if (j2.length) h += '<p class="q2p"><em>Also on the Journey 2 route</em>' + j2.map(id => stHTML(routeIx.get(id)) + ' ' + qStepBtn(routeIx.get(id))).join('<br>') + '</p>';
    const hist = S.qhist.filter(e => e.q === q.name), live = hist.filter(e => !e.u);
    const say = e => { const t = text(e.id), m = e.m != null && M[e.m] ? M[e.m].title : ''; return e.how === 'closed' ? 'Marked closed' : e.how === 'reopen' ? 'Reopened' : e.how === 'choice' ? 'Chose: ' + t : e.how === 'reward' ? 'Synced, you ticked ' + m + ': ' + t : e.how === 'step' ? 'Synced, the step with ' + m + ' is done: ' + t : (e.on ? 'Ticked: ' : 'Unticked: ') + t; };
    h += '<div class="q2acts"><button class="q2btn" data-qundo' + (live.length ? '' : ' disabled') + '>Undo last change</button><button class="q2btn" data-qfail>' + (S.qfail[q.name] ? 'Reopen quest' : 'Mark closed') + '</button>' + (hist.length ? '<button class="q2btn" data-qhist aria-expanded="' + (qHistOpen === q.name) + '">History' + (live.length ? ' &middot; ' + live.length : '') + '</button>' : '') + '</div>';
    if (hist.length && qHistOpen === q.name) h += '<ol class="q2hist">' + hist.slice(-12).reverse().map(e => '<li' + (e.u ? ' class="u"' : '') + '>' + esc(say(e)) + (e.u ? ' (undone)' : '') + '</li>').join('') + '</ol>';
    return '<div class="q2card">' + h + '</div>'; }
  function qAsk(q, c, optId, l) { const byId = new Map(q.lines.map(x => [x.id, x])), o = c.options.find(x => x.id === optId), prev = S.qchoice[qKey(c)], ask = byId.get(c.ask);
    const gives = qThings([o.id, ...o.lines].flatMap(id => ((QD(q.name).lines || {})[id] || {}).gives || []));
    dialog.classList.add('q2dlg');
    dialog.innerHTML = '<header><h2>Confirm your choice</h2><button id="close" aria-label="Close">×</button></header><p class="q2ask">' + esc(q.name) + (ask ? ': ' + esc(ask.text) : '') + '</p><p class="q2pick">' + esc(byId.get(optId).text.replace(/:$/, '')) + '</p>' + (gives ? '<p class="q2p"><em>Gives</em>' + gives + '</p>' : '') + '<p class="credit">' + (prev ? 'This replaces your earlier choice. Its ticked lines are cleared.' : 'The other options are then shown as not taken.') + ' You can undo this.</p><div class="modes"><button id="q2no">Cancel</button><button id="q2yes" aria-pressed="true">Yes, I chose this</button></div>';
    const shut = () => { dialog.classList.remove('q2dlg'); dialog.close(); };
    dialog.addEventListener('close', () => dialog.classList.remove('q2dlg'), { once: true });
    dialog.querySelector('#close').onclick = dialog.querySelector('#q2no').onclick = shut;
    dialog.querySelector('#q2yes').onclick = () => { qChoose(q, c, optId, l); save(); shut(); const y = $('.list').scrollTop; renderQuests(true); $('.list').scrollTop = y; };
    dialog.showModal(); }
  function qOrder() { const rank = { active: 0, new: 1, late: 2, done: 3, closed: 4 }, due = q => { const a = qAhead(q)[0]; return a ? routeIx.get(a.at) : 1e9; };
    const f = S.qf, pass = st => f === 'all' || (f === 'closed' ? st === 'closed' || st === 'late' : st === f);
    return EXTRA.quests.map((q, k) => ({ q, k, st: qStatus(q) })).filter(x => pass(x.st)).sort((a, b) => rank[a.st] - rank[b.st] || (a.st === 'active' ? due(a.q) - due(b.q) : 0) || a.k - b.k).map(x => x.q.name); }
  let openQuest = null, questBack = null;   // questBack: the quest whose "Step N" link brought you to the route; Back (and a button on the step) returns to it
  function renderQuests(keep) {
    qSync(); if (keep !== true || !qShown) qShown = qOrder();
    // characters move as their story goes on: the wiki map has one marker per place, shown here in route order
    const people = M.filter(m => m.cat === 'NPCs' || m.cat === 'NPC Invaders'), groups = new Map();
    for (const m of people) { const k = baseName(m.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    const names = [...groups.keys()].sort((a, b) => a.localeCompare(b));
    const html = names.map(k => { const l = groups.get(k).sort(routeOrder), met = l.filter(m => m.cat==='NPCs').length;
      return `<div class="over sec qh"><span>${esc(k)}</span><span>${met ? l.length+' locations' : count(l)}</span></div>` + l.map((m, j) => { const where = (m.title.match(/\(([^)]*)\)\s*$/) || [])[1], st = stepOf.has(m.i) ? ROUTE[stepOf.get(m.i)] : null; const k = st ? stepOf.get(m.i) : -1, n = l.length > 1 ? (j + 1) + '. ' : ''; return rowHTML(m, st && veiled(k) || hidText(m.desc || '') ? m.label : m.desc || m.label, n + (where || (st ? st.title : MAPNAME[m.map])), st && veiled(k) ? esc(n) + stHTML(k) : null); }).join(''); }).join('');
    const byName = new Map(EXTRA.quests.map(q => [q.name, q])), stOf = new Map(EXTRA.quests.map(q => [q.name, qStatus(q)])), tally = f => EXTRA.quests.filter(q => { const st = stOf.get(q.name); return f === 'all' || (f === 'closed' ? st === 'closed' || st === 'late' : st === f); }).length;
    const chips = '<div class="fchips q2f">' + [['all', 'All'], ['active', 'Active'], ['new', 'Not started'], ['done', 'Finished'], ['closed', 'Failed or closed']].map(([f, t]) => '<button class="fchip" data-qf="' + f + '" aria-pressed="' + (S.qf === f) + '">' + t + ' ' + tally(f) + '</button>').join('') + '</div>';
    const lines = chips + (qShown.map(n => byName.get(n)).filter(Boolean).map(q => { const st = stOf.get(q.name), due = st === 'done' || st === 'closed' ? null : qAhead(q)[0]; return `<details class="guide qline"${openQuest === q.name ? ' open' : ''} data-n="${esc(q.name)}"><summary>${esc(q.name)} &middot; ${doneOf(q)} of ${q.lines.length} lines${st === 'new' ? '' : `<b class="q2tag q2-${st}">${QST[st]}</b>`}${due ? `<span class="q2due">Closes at ${stHTML(routeIx.get(due.at))}</span>` : ''}</summary>${openQuest === q.name ? qCard(q) : ''}${q.lines.map(lineHTML).join('')}</details>`; }).join('') || '<p class="lead q2none">No quest in this list.</p>');
    listPage('Quests', `${EXTRA.quests.length} questlines &middot; ${doneAll(EXTRA.quests)} of ${sizeAll(EXTRA.quests)} lines ticked`, (lines ? `<p class="lead">Each person's quest, step by step. Open one to see where it stands, then tick as you go. Active quests come first, the nearest deadline on top.</p>${lines}<div class="over sec qh" style="margin-top:24px"><span>Where they stand on the map</span><span>${count(people)}</span></div><p class="lead">NPC locations are map references. Track conversations above. Invaders can be marked defeated.</p>` : '') + html);
    const again = () => { const y = $('.list').scrollTop, was = qShown.join('|'); renderQuests(qOrder().join('|') === was); if (qShown.join('|') === was) $('.list').scrollTop = y; else { const d = openQuest && [...document.querySelectorAll('#pane .qline')].find(x => x.dataset.n === openQuest); if (d) d.scrollIntoView({ block: 'start' }); else $('.list').scrollTop = y; } }, pane = $('#pane'), questOf = el => byName.get(el.closest('.qline').dataset.n);
    pane.querySelectorAll('.qline').forEach(d => d.ontoggle = () => { if (d.open) { if (openQuest !== d.dataset.n) { openQuest = d.dataset.n; again(); } } else if (openQuest === d.dataset.n) { openQuest = null; again(); } });
    for (const q of EXTRA.quests) for (const l of q.lines) if (qUntaken(q, l)) { const b = pane.querySelector('.qline [data-q="' + l.id + '"]'); if (b) b.classList.add('q2off'); }
    pane.querySelectorAll('.qline [data-q]').forEach(b => b.onclick = () => { const q = questOf(b), l = q.lines.find(x => x.id === b.dataset.q); if (l && qTap(q, l)) { save(); again(); } });
    pane.querySelectorAll('[data-qf]').forEach(b => b.onclick = () => { S.qf = b.dataset.qf; save(); renderQuests(); });
    pane.querySelectorAll('[data-qmap]').forEach(b => b.onclick = () => { openListMap(); showSpot(M[+b.dataset.qmap], true); });
    pane.querySelectorAll('[data-qstep]').forEach(b => b.onclick = () => { const from = openQuest; go(+b.dataset.qstep); questBack = from; afterStep(currentStep()); });
    pane.querySelectorAll('[data-qopt]').forEach(b => b.onclick = () => { const q = questOf(b); qAsk(q, qChoiceOf(q, b.dataset.qopt), b.dataset.qopt, null); });
    pane.querySelectorAll('[data-qundo]').forEach(b => b.onclick = () => { qUndo(questOf(b)); save(); again(); });
    pane.querySelectorAll('[data-qfail]').forEach(b => b.onclick = () => { const q = questOf(b); if (S.qfail[q.name]) { delete S.qfail[q.name]; qLog(q, null, 0, 'reopen'); } else { S.qfail[q.name] = 1; qLog(q, null, 1, 'closed'); } save(); again(); });
    pane.querySelectorAll('[data-qhist]').forEach(b => b.onclick = () => { const n = questOf(b).name; qHistOpen = qHistOpen === n ? null : n; again(); });
    refreshCounts = () => { if (S.tab === 'quests') again(); };
  }

  // ---------- Farming: which enemy drops what is still missing (data/farm.json, tools/build-farm.mjs) ----------
  if (!Array.isArray(S.fsess)) S.fsess = []; if (!['', 'base', 'dlc'].includes(S.fgame)) S.fgame = ''; S.fdisc = Math.round(+S.fdisc) || 100;
  const FTHING = new Map(); FARM.enemies.forEach(e => e.things.forEach(t => FTHING.set(t.i, t)));
  let fPicking = false;   // choosing enemies for a session: the full list stays until "Show session"
  function farming() {
    const F = FARM.formula, disc = F ? Math.min(F.max, Math.max(F.min, S.fdisc)) : 100, pOf = b => F ? b * (disc / 100) / (1 - b + b * (disc / 100)) : b;
    const odds = t => { if (t.pick) return 'Picked up, not a drop'; if (!t.rate) return 'Drop rate not stated on the wiki'; const p = pOf(t.rate), pc = x => (x * 100).toFixed(x < 0.1 ? 1 : 0).replace(/\.0$/, '') + '%';
      return pc(p) + ' a kill' + (F && disc !== 100 ? ' at ' + disc + ' discovery' : F ? '' : ' at base discovery') + ' \u00b7 about ' + Math.round(1 / p) + ' kills on average, ' + Math.ceil(Math.log(0.1) / Math.log(1 - p)) + ' for a 9 in 10 chance'; };
    const live = e => e.things.filter(t => M[t.i] && stepOf.has(t.i) && (!S.fgame || ROUTE[stepOf.get(t.i)].game === S.fgame));
    const session = S.fsess.filter(n => FARM.enemies.some(e => e.name === n));
    let cards = FARM.enemies.map(e => ({ e, things: live(e) })).filter(c => c.things.length);
    const total = cards.flatMap(c => c.things), missing = total.filter(t => !S.got[t.i]).length;
    if (session.length && !fPicking) cards = cards.filter(c => session.includes(c.e.name)); else if (!S.fall) cards = cards.filter(c => c.things.some(t => !S.got[t.i]));
    // who else can be farmed at the same stop: one trip, several drops
    const atStop = new Map(); FARM.enemies.forEach(e => live(e).forEach(t => { if (S.got[t.i]) return; const k = stepOf.get(t.i); if (!atStop.has(k)) atStop.set(k, new Map()); atStop.get(k).set(e.name, (atStop.get(k).get(e.name) || 0) + 1); }));
    const card = ({ e, things }) => { const open = things.filter(t => !S.got[t.i]), stops = [...new Set(things.map(t => stepOf.get(t.i)))].sort((a, b) => a - b), unknown = e.name === 'Unknown enemy', inS = S.fsess.includes(e.name);
      return '<section class="fcard' + (open.length ? '' : ' fdone') + '" data-e="' + esc(e.name) + '"><div class="fhead"><h2>' + txHTML(unknown ? (things.every(t => t.pick) ? 'Not a drop: picked up, says the wiki' : 'Enemy not named on the wiki') : e.name, 'Hidden enemy') + '</h2><button class="fchip fsess" aria-pressed="' + inS + '" data-sess="' + esc(e.name) + '">' + (inS ? 'In session \u2713' : 'Add to session') + '</button></div>'
        + '<div class="meta">' + (things.length - open.length) + ' of ' + things.length + ' owned' + (open.length > 1 && !unknown ? ' \u00b7 ' + open.length + ' still drop from this enemy' : '') + '</div>'
        + stops.map(k => { const s = ROUTE[k], here = things.filter(t => stepOf.get(t.i) === k).sort((a, b) => !!S.got[a.i] - !!S.got[b.i]), grace = s.travel || (markers(s).map(i => M[i]).find(m => m.cat === 'Sites of Grace') || {}).title;
            const also = [...(atStop.get(k) || [])].filter(([n]) => n !== e.name);
            return '<div class="fplace"><span><b>' + (veiled(k) ? vHTML('Hidden stop', 's' + k) : esc(s.title.split(' \u00b7 ')[0])) + '</b><small>' + esc(s.region.split(' \u00b7 meeting')[0]) + (grace && !veiled(k) && !hidText(baseName(grace)) ? ' \u00b7 Grace: ' + esc(baseName(grace)) : '') + '</small></span><button class="link" data-fstep="' + k + '">Step ' + (k + 1) + ' \u203a</button></div>'
              + (also.length ? '<p class="falso">Same stop: ' + also.map(([n, c]) => txHTML(n === 'Unknown enemy' ? 'other drops' : n) + ' (' + c + ' missing)').join(', ') + '</p>' : '')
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
  const MATDROP = new Set();   // MAT (materials.json) is late data: filled in startLate
  const MATS = M.filter(m => m.kind === 'x' && !MATDROP.has(m.i)), matName0 = m => { let t = m.title, p; do { p = t; t = baseName(t).replace(/\s+[A-Z]$/, '').trim(); } while (t !== p); return t; }, matName = m => MAT.name[m.i] ?? matName0(m), matQty = m => MAT.qty[m.i] ?? +((m.title.match(/(\d+)x\b/) || [])[1] || 1), matCatOf = m => MAT.cat[m.i] || m.cat;
  let matCat = typeof S.mcat === 'string' && (S.mcat === '@reference' || MK.cats[S.mcat] && MK.cats[S.mcat].kind === 'x') ? S.mcat : null, matOpen = matCat && matCat !== '@reference' && typeof S.mopen === 'string' ? S.mopen : null;
  function renderMaterials() {
    if (!READY.mat) return listPage('Materials', 'Loading…', '<p class="lead" id="mwait">Loading the materials list…</p>');
    if (matOpen && !MATS.some(m => matCatOf(m) === matCat && matName(m) === matOpen)) matOpen = null;
    if ((S.mcat || null) !== (matCat || null) || (S.mopen || null) !== (matOpen || null)) { S.mcat = matCat; S.mopen = matOpen; save(); }
    const cats = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'x');
    if (matOpen) {
      const l = MATS.filter(m => matCatOf(m) === matCat && matName(m) === matOpen).sort(routeOrder);
      listPage(matOpen, `${l.length} ${l.length === 1 ? 'place' : 'places'} &middot; ${l.reduce((a, m) => a + matQty(m), 0)} pieces`, `<button class="back">&lsaquo; ${esc(matCat)}</button><p class="lead">In the order the route passes them. Tap a row to see the spot on the map, tap the picture once you have it.</p>` +
        l.map(m => { const st = stepOf.has(m.i) ? ROUTE[stepOf.get(m.i)] : null; const k = st ? stepOf.get(m.i) : -1; return rowHTML(m, st && veiled(k) || hidText(m.desc || '') ? MAPNAME[m.map] : m.desc || MAPNAME[m.map], (matQty(m) > 1 ? matQty(m) + 'x \u00b7 ' : '') + (st ? st.title : MAPNAME[m.map]), st && veiled(k) ? esc(matQty(m) > 1 ? matQty(m) + 'x \u00b7 ' : '') + stHTML(k) : null); }).join(''));
      $('.back').onclick = () => { matOpen = null; renderMaterials(); }; return;
    }
    if (matCat && matCat !== '@reference') {
      const g = new Map(); for (const m of MATS) if (matCatOf(m) === matCat) { const k = matName(m); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
      const names = [...g.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      listPage(matCat, `${names.length} different materials`, `<button class="back">&lsaquo; All materials</button>` + names.map(k => `<button class="group" data-k="${esc(k)}"><span><img src="icons/${MK.cats[matCat].f}.png" alt="">${esc(k)}</span><span class="meta">${g.get(k).length} ${g.get(k).length === 1 ? 'place' : 'places'}</span></button>`).join(''));
      $('.back').onclick = () => { matCat = null; renderMaterials(); };
      document.querySelectorAll('.group').forEach(b => b.onclick = () => { matOpen = b.dataset.k; renderMaterials(); }); return;
    }
    if (matCat === '@reference') { listPage('Reference tables', 'Soft caps, upgrade materials, runes', `<button class="back">&lsaquo; All materials</button>` + EXTRA.reference.map(sec => `<h3 class="refh">${esc(sec.title)}</h3>` + sec.blocks.map(b => b.rows ? `<div class="reft"><table>${b.rows.map((r, k) => `<tr>${r.map(c => k ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</table></div>` : `<p class="lead">${esc(b.text)}</p>`).join('')).join('')); $('.back').onclick = () => { matCat = null; renderMaterials(); }; return; }
    listPage('Materials', `${MATS.length} places on the map`, `<p class="lead">Every place the wiki's map marks for a material, grouped by material.</p>` + cats.map(c => `<button class="group" data-c="${esc(c)}"><span><img src="icons/${MK.cats[c].f}.png" alt="">${esc(c)}</span><span class="meta">${new Set(MATS.filter(m => matCatOf(m) === c).map(matName)).size}</span></button>`).join('') + (EXTRA.reference.length ? `<button class="group" data-c="@reference"><span><img src="icons/upgrade.png" alt="">Reference tables</span><span class="meta">${EXTRA.reference.length}</span></button>` : ''));
    document.querySelectorAll('.group').forEach(b => b.onclick = () => { matCat = b.dataset.c; renderMaterials(); });
  }

  // ---------- characters and automatic backups (Settings) ----------
  const activeChar = () => CHARS.list.find(c => c.id === CHARS.active);
  // what a new save keeps: how this device shows things and which profile is walked, nothing of the progress
  const freshSave = () => ({ size: S.size, all: S.all, spoil: S.spoil, profile: S.profile, pcats: S.pcats, pcPaint: 1 });
  const stampActive = () => { const c = activeChar(); c.last = Date.now(); c.profile = profName(); c.pct = Math.round(doneCount() / Math.max(1, profTotal()) * 100); return c; };
  const parkActive = () => { save(); stampActive(); localStorage.setItem(CKEY + CHARS.active, localStorage.getItem(KEY)); saveChars(); };
  // Starting the page again (another character, a restored save): the history entries of the layers that are open
  // (legend, full-screen map, a dialog) are walked back first, so none is left over under the fresh page.
  const goFresh = () => { const go = () => location.replace(location.pathname); if (leaving) return; leaving = true;
    if (hDepth > 0) { addEventListener('popstate', go, { once: true }); setTimeout(go, 700); history.go(-hDepth); } else go(); };
  const enterChar = (id, data) => { CHARS.swap = id; saveChars(); localStorage.setItem(KEY, data); CHARS.active = id; delete CHARS.swap; saveChars(); goFresh(); };
  const switchChar = id => { if (!pull()) return; const c = CHARS.list.find(c => c.id === id), t = lsGet(CKEY + id); if (!c) return;
    if (t == null || !readSave(t)) return notice('The save of “' + c.name + '” on this device is damaged and cannot be opened. Nothing was changed; you are still playing “' + activeChar().name + '”.', [['OK']]);
    parkActive(); enterChar(id, t); };
  const newId = () => 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  const addChar = (name, note) => { if (!pull()) return; parkActive(); const id = newId(), data = JSON.stringify(freshSave()); CHARS.list.push({ id, name, note, last: Date.now(), profile: profName(), pct: 0 }); localStorage.setItem(CKEY + id, data); enterChar(id, data); };
  const copyChar = id => { if (!pull()) return; if (id === CHARS.active) parkActive(); const src = CHARS.list.find(c => c.id === id), data = lsGet(CKEY + id); if (!src || data == null) return; const nid = newId(); localStorage.setItem(CKEY + nid, data); CHARS.list.splice(CHARS.list.indexOf(src) + 1, 0, { ...src, id: nid, name: (src.name + ' copy').slice(0, 30), last: Date.now() }); saveChars(); };
  const downloadJSON = (name, obj) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const charState = id => { if (id === CHARS.active) { save(); return stored(); } try { return JSON.parse(lsGet(CKEY + id)); } catch { return null; } };
  const fileName = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
  let charEdit = null, charNew = false, charGone = null, charArm = null;   // which row is open, the "new" form, the last deleted character (undo until the page is left)
  const when = t => t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'not played yet';
  function charsHTML() { stampActive();
    return `<div class="chars" id="chars">${CHARS.list.map(c => { const on = c.id === CHARS.active, open = charEdit === c.id;
      return `<div class="char${on ? ' on' : ''}" data-id="${esc(c.id)}"><div class="chead"><button class="cmain" data-edit="${esc(c.id)}" aria-expanded="${open}"><b>${esc(c.name)}</b><small>${c.note ? esc(c.note) + ' · ' : ''}${esc(c.profile || 'Completionist')} · ${c.pct || 0}% · ${on ? 'playing now' : when(c.last)}</small></button>${on ? '<span class="ctag">Playing</span>' : `<button class="btn csw" data-switch="${esc(c.id)}">Switch</button>`}</div>
        ${open ? `<div class="cedit"><input class="cin" id="cname" maxlength="30" value="${esc(c.name)}" aria-label="Name"><input class="cin" id="cnote" maxlength="60" value="${esc(c.note || '')}" placeholder="Note, for example the build" aria-label="Note">
          <div class="cbtns"><button class="btn" data-savec="${esc(c.id)}">Save name</button><button class="btn" data-copy="${esc(c.id)}">Duplicate</button><button class="btn" data-dl="${esc(c.id)}">Download save</button>${on ? '' : `<button class="btn danger" data-del="${esc(c.id)}">${charArm === c.id ? 'Tap again to delete' : 'Delete'}</button>`}</div>
          ${on ? '<p class="credit">To delete this character, switch to another one first.</p>' : charArm === c.id ? '<p class="credit">Deleting cannot be undone once you leave the app. Download the save first if in doubt.</p>' : ''}</div>` : ''}</div>`; }).join('')}
      ${charGone ? `<button class="btn" id="cundo">Undo: bring back “${esc(charGone.meta.name)}”</button>` : ''}
      ${charNew ? `<div class="cedit new"><input class="cin" id="nname" maxlength="30" placeholder="Name of the new character" aria-label="Name"><input class="cin" id="nnote" maxlength="60" placeholder="Note, for example the build" aria-label="Note"><div class="cbtns"><button class="btn gold" id="ncreate">Create and start at step 1</button><button class="btn" id="ncancel">Cancel</button></div></div>` : `<div class="cbtns"><button class="btn" id="cadd">New character</button>${CHARS.list.length > 1 ? '<button class="btn" id="call">Download all characters</button>' : ''}</div>`}
      ${lsGet(UNDO_ALL) ? '<div class="cbtns"><button class="btn" id="cback">Bring back the characters from before the last restore</button></div>' : ''}
      <p class="credit">Each character has its own ticks, notes, pins, position and profile. Switching reloads the app with that character.</p></div>`; }
  // every character in one file (the download, and the safety copy a restore of such a file takes first)
  const allChars = () => { parkActive(); const saves = {}; for (const c of CHARS.list) saves[c.id] = charState(c.id); return { app: KEY + '-all', t: Date.now(), chars: { active: CHARS.active, list: CHARS.list }, saves }; };
  // Replace every character with the ones of a file. Entries without an id, a name or a readable save are left out
  // and counted; what is on the device is kept first as one copy (UNDO_ALL). Backups of characters that are gone
  // are cleared only after everything was written.
  function restoreAll(chars, saves, ask) { if (!pull()) return; if (!isObj(chars) || !Array.isArray(chars.list) || !isObj(saves)) throw Error();
    const seen = new Set(), good = [], ok = {}; let skipped = 0;
    for (const c of chars.list) { const fine = isObj(c) && typeof c.id === 'string' && /^[\w-]{1,40}$/.test(c.id) && !seen.has(c.id) && typeof c.name === 'string' && c.name.trim() && isObj(saves[c.id]), sv = fine ? readSave(JSON.stringify(saves[c.id])) : null;
      if (!sv) { skipped++; continue; } seen.add(c.id); ok[c.id] = sv; good.push({ id: c.id, name: c.name.trim().slice(0, 30), note: typeof c.note === 'string' ? c.note.slice(0, 60) : '', last: +c.last || 0, profile: typeof c.profile === 'string' ? c.profile : 'Completionist', pct: +c.pct || 0 }); }
    if (!good.length) throw Error();
    if (!confirm((ask || 'Replace every character on this device with the ' + good.length + ' in this file?') + (skipped ? ' ' + skipped + (skipped === 1 ? ' entry' : ' entries') + ' in it cannot be read and will be left out.' : '') + ' The characters you have now are kept as one safety copy.')) return;
    const before = allChars(); if (dead) return; autoBackup('before a restore');
    let kept = true; try { localStorage.setItem(UNDO_ALL, JSON.stringify(before)); } catch { kept = false; }
    if (!kept && !confirm('There is no room on this device for the safety copy. Replace the characters anyway?')) return;
    const act = good.some(c => c.id === chars.active) ? chars.active : good[0].id;
    // All or nothing. Everything is first written under temporary names and read back; only then the real names are replaced, one by
    // one, each temporary copy given up just before (so no more room is needed than the restore itself takes). If a write fails half
    // way, what stood there before is put back and the restore is called off.
    const plan = new Map(); for (const c of good) plan.set(CKEY + c.id, JSON.stringify(ok[c.id])); plan.set(KEY, JSON.stringify(ok[act])); plan.set(CHARS_KEY, JSON.stringify({ active: act, list: good }));
    const old = new Map(); for (const k of plan.keys()) old.set(k, lsGet(k));
    const dropTmp = () => { try { for (const k of plan.keys()) localStorage.removeItem(TMP + k); } catch {} };
    try { for (const [k, v] of plan) { localStorage.setItem(TMP + k, v); if (localStorage.getItem(TMP + k) !== v) throw Error(); } }
    catch { dropTmp(); notice('The restore was not done: this device has no room for it. Nothing was changed.'); return; }
    try { for (const [k, v] of plan) { localStorage.removeItem(TMP + k); localStorage.setItem(k, v); if (localStorage.getItem(k) !== v) throw Error(); } }
    catch { dropTmp(); let back = true; try { for (const [k, v] of old) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } } catch { back = false; }
      notice(back ? 'The restore could not be finished, so everything was put back as it stood. Nothing was changed.' : 'The restore could not be finished, and not everything could be put back. Reload, then use Settings > Characters > “Bring back the characters from before the last restore”.'); if (!back) dead = true; return; }
    try { const gone = []; for (let n = 0; n < localStorage.length; n++) { const k = localStorage.key(n); for (const pre of [CKEY, AKEY]) if (k.startsWith(pre) && !seen.has(k.slice(pre.length))) gone.push(k); } gone.forEach(k => localStorage.removeItem(k)); } catch {}
    try { sessionStorage.setItem(MSG, good.length + (good.length === 1 ? ' character was' : ' characters were') + ' restored.' + (skipped ? ' ' + skipped + (skipped === 1 ? ' entry' : ' entries') + ' of the file could not be read and ' + (skipped === 1 ? 'was' : 'were') + ' left out.' : '') + (kept ? ' The characters from before are kept: Settings > Characters > “Bring back the characters from before the last restore”.' : '')); } catch {}
    dead = true; goFresh(); }
  function autosHTML() { const a = autosOf(CHARS.active).slice().reverse();
    return `<div class="opt">Automatic backups</div>${a.length ? `<div class="autos" id="autos">${a.map(x => { let st = 0; try { st = Object.values(JSON.parse(x.data).st || {}).filter(v => v === 'd').length; } catch {}
      return `<button class="btn" data-auto="${x.t}"><b>${esc(new Date(x.t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b><small>${st} stops done${x.why ? ' · ' + esc(x.why) : ''} · restore</small></button>`; }).join('')}</div>` : ''}<p class="credit">On each day you play, the save as it stood before is kept on this device; the last five per character. They are gone if the browser's site data is cleared, so download a save now and then.</p>`; }
  function wireChars() { const again = () => { const y = $('.list').scrollTop; renderSettings(); $('.list').scrollTop = y; }, q = s => document.querySelectorAll('#chars ' + s);
    q('[data-edit]').forEach(b => b.onclick = () => { charEdit = charEdit === b.dataset.edit ? null : b.dataset.edit; charArm = null; again(); });
    q('[data-switch]').forEach(b => b.onclick = () => switchChar(b.dataset.switch));
    q('[data-savec]').forEach(b => b.onclick = () => { if (!pull()) return; const c = CHARS.list.find(c => c.id === b.dataset.savec), n = $('#cname').value.trim(); if (n) c.name = n; c.note = $('#cnote').value.trim(); saveChars(); charEdit = null; again(); });
    q('[data-copy]').forEach(b => b.onclick = () => { copyChar(b.dataset.copy); charEdit = null; again(); });
    q('[data-dl]').forEach(b => b.onclick = () => { const c = CHARS.list.find(c => c.id === b.dataset.dl), state = charState(c.id); if (state) downloadJSON('tarnished-route-' + fileName(c.name) + '.json', { app: KEY, state }); });
    q('[data-del]').forEach(b => b.onclick = () => { const id = b.dataset.del; if (!pull() || id === CHARS.active || !CHARS.list.some(c => c.id === id)) return; if (charArm !== id) { charArm = id; return again(); }
      const meta = CHARS.list.find(c => c.id === id); charGone = { meta, at: CHARS.list.indexOf(meta), data: lsGet(CKEY + id), autos: lsGet(AKEY + id) }; CHARS.list.splice(charGone.at, 1); saveChars(); localStorage.removeItem(CKEY + id); localStorage.removeItem(AKEY + id); charArm = charEdit = null; again(); });
    if ($('#cundo')) $('#cundo').onclick = () => { if (!pull()) return; const g = charGone; charGone = null; if (g.data != null) localStorage.setItem(CKEY + g.meta.id, g.data); if (g.autos != null) localStorage.setItem(AKEY + g.meta.id, g.autos); CHARS.list.splice(Math.min(g.at, CHARS.list.length), 0, g.meta); saveChars(); again(); };
    if ($('#cadd')) $('#cadd').onclick = () => { charNew = true; again(); $('#nname').focus(); };
    if ($('#ncancel')) $('#ncancel').onclick = () => { charNew = false; again(); };
    if ($('#ncreate')) $('#ncreate').onclick = () => addChar($('#nname').value.trim() || 'Character ' + (CHARS.list.length + 1), $('#nnote').value.trim());
    if ($('#call')) $('#call').onclick = () => { if (!pull()) return; downloadJSON('tarnished-route-all-characters.json', allChars()); };
    if ($('#cback')) $('#cback').onclick = () => { let f = null; try { f = JSON.parse(lsGet(UNDO_ALL)); } catch {} try { if (!f) throw Error(); restoreAll(f.chars, f.saves, 'Bring back the characters as they stood before the last restore (' + new Date(f.t).toLocaleString() + ')?'); } catch { notice('That copy can no longer be read.', [['OK']]); } };
    document.querySelectorAll('#autos [data-auto]').forEach(b => b.onclick = () => { const x = autosOf(CHARS.active).find(x => String(x.t) === b.dataset.auto); if (!x) return;
      if (confirm('Put “' + activeChar().name + '” back to how it stood on ' + new Date(x.t).toLocaleString() + '? What you did since is kept as another automatic backup.')) { if (!pull()) return; save(); autoBackup('before going back'); localStorage.setItem(KEY, x.data); goFresh(); } });
  }

  // ---------- Settings tab ----------
  function renderSettings() {
    const seg = (id, opts, cur) => `<div class="seg" id="${id}">${opts.map(o => `<button class="btn${o[0] === cur ? ' on' : ''}" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`;
    $('#pane').innerHTML = `<div class="listhead"><h1>Settings</h1></div><div class="list set">
      <div class="opt">Characters</div>${charsHTML()}
      <div class="opt">Progress backup &middot; ${esc(activeChar().name)}</div><div class="modes"><button id="export">Download save</button><button id="import">Restore save</button></div><input type="file" accept=".json" id="file" hidden><p class="credit" id="notice">Includes step position, collection, checklists, bookmarks, notes, pins and return visits. A backup restores into the character you are playing.</p>
      ${autosHTML()}
      <button class="btn danger" id="reset">Start new playthrough</button>
      <p class="credit" style="margin-top:8px">Clears every tick, note, pin and return visit of this character and puts the route back to step 1. A copy is kept under Automatic backups.</p>
      <div class="opt">Completion profile</div><div class="profs" id="pf">${PROFILES.map(p => `<button class="btn${p[0] === S.profile ? ' on' : ''}" data-v="${p[0]}"><b>${p[1]}</b><small>${p[2]}</small></button>`).join('')}</div>
      ${S.profile === 'custom' ? `<div class="pcats" id="pc">${GCATS.map(c => `<button class="fchip" data-c="${esc(c)}" aria-pressed="${S.pcats.includes(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <p class="credit" id="pfnote">${doneCount()} of ${profTotal()} stops done in this profile. Switching keeps every tick, note and bookmark; stops outside the profile are skipped, not removed.</p>
      <div class="opt">Help</div><div class="modes"><button class="btn" id="howto">How this works</button></div>
      <div class="opt">Text size</div>${seg('ts', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large']], LOOK.text)}
      <div class="opt">Background</div>${seg('ol', [[0, 'Charcoal'], [1, 'Black (OLED)']], LOOK.oled ? 1 : 0)}
      <p class="credit" id="looknote">Text size and background are set for this device and stay the same for every character.</p>
      <div class="opt">Spoilers</div>${seg('sp', [[0, 'Show everything'], [1, 'Hide what lies ahead']], S.spoil ? 1 : 0)}
      <p class="credit" id="spnote">Spoilers are set per character, so a new character can hide what a finished one shows.</p>
      <div class="opt">Markers on the map</div>${seg('al', [[0, 'This step only'], [1, 'Everything']], S.all ? 1 : 0)}
      <p class="credit">The route adapts <a href="https://eldenring.redmaw.dev/" target="_blank" rel="noopener">Redmaw's Elden Ring Completion Sheets</a>, with a custom DLC and NG+ sequence. Guides include Fextralife’s Walkthrough, Game Progress Route and individual location pages. Map images, marker positions and descriptions come from the <a href="https://eldenring.wiki.fextralife.com/" target="_blank" rel="noopener">Fextralife Elden Ring Wiki</a>. Elden Ring is a trademark of its owners; this is a personal fan tool.</p></div>`;
    document.querySelectorAll('#pf .btn').forEach(b => b.onclick = () => { setProfile(b.dataset.v); renderSettings(); const c = currentStep(); if (c) drawStep(c, true); });
    document.querySelectorAll('#pc .fchip').forEach(b => b.onclick = () => { const c = b.dataset.c, l = S.pcats.includes(c) ? S.pcats.filter(x => x !== c) : [...S.pcats, c]; const y = $('.list').scrollTop; setProfile('custom', l); renderSettings(); $('.list').scrollTop = y; });
    document.querySelectorAll('#ts .btn').forEach(b => b.onclick = () => { LOOK.text = b.dataset.v; applyLook(); saveLook(); renderSettings(); });
    document.querySelectorAll('#ol .btn').forEach(b => b.onclick = () => { LOOK.oled = !!+b.dataset.v; applyLook(); saveLook(); renderSettings(); });
    document.querySelectorAll('#sp .btn').forEach(b => b.onclick = () => { S.spoil = !!+b.dataset.v; revealed.clear(); save(); renderSettings(); });
    wireChars(); $('#howto').onclick = openIntro;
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
        const {app,state,chars,saves}=JSON.parse(await file.text());
        if (app===KEY+'-all') { restoreAll(chars, saves); return; }
        if(app!==KEY || state.gotV!==3 || !Array.isArray(state.hist) ||
          !['st','got','skip','chk','marks'].every(k=>state[k] && typeof state[k]==='object' && !Array.isArray(state[k]))) throw Error();
        if(confirm('Replace the progress of “'+activeChar().name+'” with the selected backup?')){
          if (!pull()) return; save(); autoBackup('before a restore'); localStorage.setItem(KEY,JSON.stringify(state)); goFresh();
        }
      }catch { $('#notice').textContent='Could not restore this file. Choose a Tarnished Route backup.'; }
    };
    let armed = false; $('#reset').onclick = e => { if (!armed) { armed = true; e.target.textContent = 'Tap again to erase all progress'; return; }
      if (!pull()) return; save(); autoBackup('before a new playthrough'); localStorage.setItem(KEY, JSON.stringify(freshSave())); goFresh(); };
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
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => { const same = S.tab === b.dataset.t; S.tab = b.dataset.t; keptTab = null; showProg = showPlan = showOpen = false; progBack = planBack = false; questBack = null;
      if (same) { if (S.tab === 'collection') openCat = null; if (S.tab === 'materials') matCat = matOpen = null; } save(); render(); $('#pane').scrollTop = 0; });
    refreshCounts = () => {};
    if ((S.ocat || null) !== (openCat || null)) { S.ocat = openCat; save(); }
    ({ route: renderRoute, bosses: renderBosses, collection: renderCollection, quests: renderQuests, materials: renderMaterials, settings: renderSettings }[S.tab] || renderRoute)();
    applyListMap(); placeMapButton();
    const s = currentStep(); if (s && (S.tab === 'route' || !mapName)) drawStep(s, true);
  }
  // ---------- notices: something the player must be told once, above everything ----------
  function notice(text, btns, cls) { let box = $('#notices'); if (!box) { box = document.createElement('div'); box.id = 'notices'; document.body.appendChild(box); }
    const n = document.createElement('div'); n.className = 'notice' + (cls ? ' ' + cls : ''); n.setAttribute('role', 'alert'); n.innerHTML = '<p>' + esc(text) + '</p><div class="cbtns"></div>';
    for (const [label, fn] of btns && btns.length ? btns : [['OK']]) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = label; b.onclick = () => { n.remove(); if (fn) fn(); }; $('.cbtns', n).appendChild(b); }
    box.appendChild(n); return n; }
  // a veiled name anywhere (data-rv): one tap shows it, and the screen is drawn again where it stood
  document.addEventListener('click', e => { const v = e.target.closest ? e.target.closest('[data-rv]') : null; if (!v) return; e.preventDefault(); e.stopPropagation(); revealed.add(v.dataset.rv);
    if (v.closest('#sheet')) { const sh = $('#sheet'), cm = M[+sh.dataset.card]; if (cm && !sh.hidden) openCard(cm); return; }   /* a note revealed inside an open card: the card is drawn again */
    if (v.closest('.leaflet-popup')) { map.closePopup(); const s = currentStep(); if (s) drawStep(s, false); if (S.all) drawAll(); return; }
    const box = () => $('#pane .list') || $('#pane .body'), y = box() ? box().scrollTop : 0, opened = [...document.querySelectorAll('#pane details')].map(d => d.open);
    if (S.tab === 'quests') renderQuests(true); else ({ route: renderRoute, bosses: renderBosses, collection: renderCollection, materials: renderMaterials, settings: renderSettings }[S.tab] || renderRoute)();
    document.querySelectorAll('#pane details').forEach((d, n) => { if (opened[n] != null && d.open !== opened[n]) d.open = opened[n]; }); if (box()) box().scrollTop = y; }, true);
  // ---------- the Back button (browser, Android) ----------
  // Back closes what is open on top, one layer at a time, and leaves the app only from a tab's own first level.
  // What is open is read from the page itself (layersNow), never recorded: after anything that may have opened or
  // closed a layer the history is brought in line with it (one entry per open layer, hSync). A layer closed by its
  // own button gives its entry back, so entries never pile up; Back (popstate) closes layers down to the entry's depth.
  const layersNow = () => { const l = [];
    if (S.tab === 'route') { if (questBack) l.push('qback'); if (showProg) l.push('prog'); if (showPlan) { if (planBack) l.push('prog'); l.push('plan'); } if (showOpen) l.push('open'); }
    else if (S.tab === 'collection') { if (openCat) { if (progBack) l.push('prog'); l.push('cat'); } }
    else if (S.tab === 'materials') { if (matCat) l.push('mat'); if (matOpen) l.push('matopen'); }
    else if (S.tab === 'quests') { if (openQuest) l.push('quest'); }
    if (legendOpen) l.push('legend'); if ($('#app').classList.contains('mapfull')) l.push('full'); if (dialog.open) l.push('dialog'); if (!$('#sheet').hidden) l.push('sheet');
    return l; };
  const toStep = () => { renderRoute(); const s = currentStep(); if (s) drawStep(s, true); };
  const closeTop = () => { const t = layersNow().at(-1);
    if (t === 'sheet') { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; } else if (t === 'dialog') dialog.close(); else if (t === 'full') setFull(false); else if (t === 'legend') { legendOpen = false; drawLegend(); }
    else if (t === 'open') { showOpen = false; toStep(); } else if (t === 'prog') { showProg = false; toStep(); }
    else if (t === 'plan') { showPlan = false; if (planBack) { planBack = false; openProgress(); } else toStep(); }
    else if (t === 'cat') { openCat = null; if (progBack) { progBack = false; openProgress(); } else renderCollection(); }
    else if (t === 'matopen') { matOpen = null; renderMaterials(); } else if (t === 'mat') { matCat = null; renderMaterials(); }
    else if (t === 'quest') { openQuest = null; renderQuests(); } else if (t === 'qback') backToQuest(); };
  let hDepth = history.state && history.state.tr || 0, hSkip = 0, hT1 = 0, hT2 = 0, hGuard = 0, leaving = false;
  const hSync = () => { if (hSkip || leaving) return; const want = layersNow().length;
    if (want > hDepth) while (hDepth < want) history.pushState({ tr: ++hDepth }, '');
    else if (want < hDepth) { const n = hDepth - want; hDepth = want; hSkip = 1; clearTimeout(hGuard); hGuard = setTimeout(() => { hSkip = 0; hSync(); }, 600); history.go(-n); } };
  addEventListener('popstate', e => { if (leaving) return; const d = e.state && e.state.tr || 0;
    if (hSkip) { hSkip = 0; clearTimeout(hGuard); hDepth = d; return hSync(); }   /* our own step back after a layer was closed by its button */
    hDepth = d; for (let n = 0; n < 12 && layersNow().length > d; n++) closeTop(); hSync(); });
  const hLater = () => { clearTimeout(hT1); clearTimeout(hT2); hT1 = setTimeout(hSync, 0); hT2 = setTimeout(hSync, 350); };
  document.addEventListener('click', hLater, true); document.addEventListener('keydown', hLater, true); dialog.addEventListener('close', hLater); document.addEventListener('toggle', hLater, true);
  // ---------- late data: asked for after the first screen, drawn in when it arrives ----------
  const cardWait = [];
  const redrawKeep = () => { const a = document.activeElement; if (a && a.closest && a.closest('#pane') && a.matches('input,textarea,select')) return;
    if (S.tab === 'route' && !showProg && !showPlan && !showOpen) return renderRoute();
    const box = () => $('#pane .list') || $('#pane .body'), y = box() ? box().scrollTop : 0, opened = [...document.querySelectorAll('#pane details')].map(d => d.open);
    if (S.tab === 'route') renderRoute(); else if (S.tab === 'quests') renderQuests(true); else if (S.tab === 'bosses' || S.tab === 'collection' && openCat) refreshCounts(); else if (S.tab === 'collection') renderCollection();
    document.querySelectorAll('#pane details').forEach((d, n) => { if (opened[n] != null && d.open !== opened[n]) d.open = opened[n]; }); if (box()) box().scrollTop = y; };
  function startLate() {
    json('data/cards.json', null).then(v => { if (v) Object.assign(CARDS, v); READY.cards = 1; redrawKeep(); cardWait.splice(0).forEach(f => f()); });
    json('data/trackers.json', null).then(v => { if (v) Object.assign(TRACK, v); READY.track = 1; if (S.tab === 'route' && showProg) redrawKeep(); });
    json('data/farm.json', null).then(v => { if (v && Array.isArray(v.enemies)) Object.assign(FARM, v); FARM.enemies.forEach(e => e.things.forEach(t => FTHING.set(t.i, t))); READY.farm = 1; if (S.tab === 'collection' && (!openCat || openCat === '@farm')) renderCollection(); });
    json('data/materials.json', null).then(v => { if (v) Object.assign(MAT, v); MATDROP.clear(); for (const i of MAT.drop || []) MATDROP.add(i); MATS.splice(0, MATS.length, ...M.filter(m => m.kind === 'x' && !MATDROP.has(m.i))); READY.mat = 1; if (S.tab === 'materials') renderMaterials(); });
  }
  // ---------- toasts: a short word about something that just happened, gone by itself ----------
  let toastEl = null, toastT = 0;
  function toast(text, btns) { if (toastEl) toastEl.remove(); clearTimeout(toastT); const n = toastEl = notice(text, btns, 'toast'); toastT = setTimeout(() => { n.remove(); if (toastEl === n) toastEl = null; }, 8000); return n; }
  // A boss and its drops are ticked as one. When a tap changes more than the row that was tapped, say what else changed and offer to take it back.
  function linkedNote(m, t, was) { const others = [t, ...dropOf.keys()].filter(i => i !== m.i && M[i] && M[i].alias == null && owner(i) === t);
    if (!others.length) return;
    const name = i => hidM(M[i]) ? (M[i].cat === 'Bosses' ? 'a hidden boss' : 'a hidden item') : M[i].title, list = others.slice(0, 3).map(name).join(', ') + (others.length > 3 ? ' and ' + (others.length - 3) + ' more' : '');
    toast((was ? 'Also unticked: ' : 'Also ticked: ') + list + '. A boss and its drops are ticked together.', [['Undo', () => { toggle(m, true); markerOf.get(t)?.setIcon(symIcon(M[t])); if (S.tab === 'route') renderRoute(); else refreshCounts(); }], ['OK']]).dataset.toast = 'linked'; }
  // ---------- which map, and which markers: two controls ----------
  // The map button names the map and lets you look at another one; the markers button says what is drawn on it. Looking at another
  // map by hand never moves the step: the next step you open (or the re-centre button) brings the map back to the route.
  const layersB = document.createElement('button'); layersB.id = 'layersb'; layersB.setAttribute('aria-label', 'Markers shown on the map'); $('#layer').after(layersB); layersB.onclick = openLayers;
  function layersLabel() { const b = $('#layersb'); if (b) { b.textContent = 'Markers: ' + (S.all ? (S.layer || 'all nearby') : 'this step') + '  ▾'; b.classList.toggle('on', !!S.all); } }
  function placeLayers() { const b = $('#layersb'); if (!b) return; const r = $('#layer').getBoundingClientRect(), a = $('#app').getBoundingClientRect(); b.style.left = (r.left - a.left) + 'px'; b.style.top = (r.bottom - a.top + 6) + 'px'; b.style.maxWidth = $('#layer').style.maxWidth;
    const lg = $('#legend'); if (lg.style.width === '') { lg.style.top = (r.bottom - a.top + 6 + (b.offsetHeight || 28) + 8) + 'px'; lg.style.maxHeight = Math.max(80, $('#map').getBoundingClientRect().height - 100) + 'px'; } }
  function lookAt(name) { const s = currentStep(); openListMap();
    if (s && s.map === name) return drawStep(s, true);
    stepLayer.clearLayers(); pathLayer.clearLayers(); markerOf.clear(); spot.clearLayers(); map.closePopup(); setMap(name);
    map.invalidateSize(); map.fitBounds(L.latLngBounds(ll(0.02, 0.02), ll(0.98, 0.98)), { animate: false }); drawAll(); }
  function openMaps() { const s = currentStep(); dialog.className = '';
    dialog.innerHTML = '<header><h2>Which map</h2><button id="close" aria-label="Close">×</button></header><div id="results"><p>Look at another map. The route stays where it is: the next step you open, or the re-centre button, brings the map back to it.</p>' +
      MK.maps.map(k => '<button class="result" data-map="' + esc(k) + '"><span>' + esc(MAPNAME[k] || k) + (s && s.map === k ? '<small>This step is on this map</small>' : '') + '</span><b>' + (mapName === k ? '✓' : '') + '</b></button>').join('') + '</div>';
    dialog.onclick = null; $('#close').onclick = () => dialog.close();
    dialog.querySelectorAll('[data-map]').forEach(b => b.onclick = () => { dialog.close(); lookAt(b.dataset.map); });
    dialog.showModal(); }
  $('#layer').setAttribute('aria-label', 'Choose the map'); $('#layer').onclick = openMaps;
  // ---------- the fit keeps clear of the controls ----------
  // After a step is fitted: its own things must not lie under a button, nor may the previous / next stop where it is on screen. The view
  // is moved by the smallest shift that clears them all; if no shift does, it zooms out a notch and tries again.
  function ctrlRects() { const mr = $('#map').getBoundingClientRect(); return ['#layer', '#layersb', '#full', '#legendb', '#addpin', '#zin', '#zout', '#recentre', '#maphandle', '#mapoff'].map(q => $(q)).filter(b => b && !b.hidden && b.offsetWidth).map(b => { const r = b.getBoundingClientRect(); return { l: r.left - mr.left - 3, t: r.top - mr.top - 3, r: r.right - mr.left + 3, b: r.bottom - mr.top + 3 }; }); }
  function clearControls(pts) { const half = SIZE / 2 + 2, step = map.options.zoomSnap || 1;
    for (let tries = 0; tries < 4; tries++) { const rects = ctrlRects(), sz = map.getSize(), P = pts.map(p => map.latLngToContainerPoint(p)), stops = [];
      pathLayer.eachLayer(k => { if (k.options && k.options.stop && k.getLatLng) { const q = map.latLngToContainerPoint(k.getLatLng()); if (q.x > -14 && q.y > -14 && q.x < sz.x + 14 && q.y < sz.y + 14) stops.push(q); } });
      const hit = (q, dx, dy, h) => rects.some(r => q.x + dx + h > r.l && q.x + dx - h < r.r && q.y + dy + h > r.t && q.y + dy - h < r.b);
      const bad = (dx, dy) => P.some(q => hit(q, dx, dy, half) || q.x + dx < half || q.y + dy < half || q.x + dx > sz.x - half || q.y + dy > sz.y - half) || stops.some(q => { const x = q.x + dx, y = q.y + dy; return x > -14 && y > -14 && x < sz.x + 14 && y < sz.y + 14 && hit(q, dx, dy, 14); });
      if (!bad(0, 0)) return; let best = null;
      for (let r = 6; r <= 120 && !best; r += 6) for (const [ux, uy] of [[-1, 0], [0, 1], [1, 0], [0, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]]) if (!bad(ux * r, uy * r)) { best = [ux * r, uy * r]; break; }
      if (best) return void map.panBy([-best[0], -best[1]], { animate: false });
      if (map.getZoom() - step < map.getMinZoom()) return; map.setZoom(map.getZoom() - step, { animate: false }); } }
  // ---------- phones: on the list tabs the map can be put away, so the list has the room (kept for this device) ----------
  const mapHandle = document.createElement('button'); mapHandle.id = 'maphandle'; mapHandle.hidden = true; $('#app').appendChild(mapHandle);
  let isStacked = false;
  const listMapShut = () => isStacked && S.tab !== 'route' && !$('#app').classList.contains('mapfull') && LOOK.listmap !== 'open';
  function applyListMap(again) { const app = $('#app'); app.style.gridTemplateRows = ''; app.classList.remove('mapshut');
    const m = $('#map').getBoundingClientRect(), p = $('#pane').getBoundingClientRect(); isStacked = p.top >= m.bottom - 2 && p.left < m.right - 2;
    if (listMapShut()) { const rows = getComputedStyle(app).gridTemplateRows.split(' '); app.classList.add('mapshut'); if (rows.length === 3) app.style.gridTemplateRows = '40px minmax(0,1fr) ' + rows[2]; }
    map.invalidateSize({ animate: false }); if (again) placeMapButton(); }
  function placeHandle() { const h = $('#maphandle'); if (!h) return; const app = $('#app'), shut = app.classList.contains('mapshut'), on = isStacked && S.tab !== 'route' && !app.classList.contains('mapfull'); h.hidden = !on; if (!on) return;
    const r = $('#map').getBoundingClientRect(), a = app.getBoundingClientRect(); h.classList.toggle('bar', shut); h.style.top = (shut ? 0 : r.bottom - a.top - 42) + 'px'; h.setAttribute('aria-expanded', !shut);
    h.innerHTML = '<img src="icons/tab-' + (shut ? 'full' : 'unfull') + '.png" alt="">' + (shut ? 'Show the map' : 'Hide the map'); }
  mapHandle.onclick = () => { LOOK.listmap = listMapShut() ? 'open' : 'shut'; saveLook(); applyListMap(true); };
  function openListMap() { if (listMapShut()) { LOOK.listmap = 'open'; saveLook(); applyListMap(true); } }
  addEventListener('resize', () => applyListMap(true));
  // ---------- small helpers of the lists ----------
  function chipHas(k, m) { const f = factsOf(); return k === 'base' ? !f.dlc.has(m.i) : !!f[k] && f[k].has(m.i); }   // would this filter chip show this thing
  // a warning that already opens with the name it stands under ("Crimson Hood: ...") is shown without that opening
  function unSubj(title, text) { const t = String(text || ''); for (const n of [title, ...title.split(' · ')]) { const k = n.replace(/ \+\d+$/, '').trim(); if (k.length > 3 && t.toLowerCase().startsWith(k.toLowerCase())) { const m = t.slice(k.length).match(/^\s*[:—–-]\s+/); if (m) return t.slice(k.length + m[0].length); } } return t; }
  // a quest deadline says what it is that closes (the stop and its step), unless the warning names it already
  function qSubj(c) { const why = normalize(c.why || ''), l = (c.by || []).map(id => routeIx.get(id)).filter(k => k != null && !why.includes(normalize(ROUTE[k].title.split(' · ').pop().replace(/^Boss: /, '').replace(/ \+\d+$/, ''))));
    return l.length ? '<small class="q2subj">What closes: ' + l.slice(0, 3).map(k => stHTML(k) + ' &middot; step ' + (k + 1)).join('; ') + '</small>' : ''; }
  function backToQuest() { const n = questBack; questBack = null; if (!n) return; S.tab = 'quests'; openQuest = n; save(); render(); const d = [...document.querySelectorAll('#pane .qline')].find(x => x.dataset.n === n); if (d) d.scrollIntoView({ block: 'start' }); }
  // ---------- first run: how this works (a new save only; again from Settings) ----------
  const TMP = 'tarnished-route-tmp:'; try { const gone = []; for (let n = 0; n < localStorage.length; n++) { const k = localStorage.key(n); if (k.startsWith(TMP)) gone.push(k); } gone.forEach(k => localStorage.removeItem(k)); } catch {}
  if (rawSave == null && CHARS.list.length === 1 && S.intro == null && !Object.keys(S.st).length) S.intro = 0;   // 0: not seen yet; set to 1 by "Got it" or the first Done
  const introHTML = () => '<ul class="introl"><li><b>Tick what you pick up.</b> Tap a name for its picture and where it is.</li>' +
    '<li><b>Done moves on.</b> With something unticked the stop is “left open”: it waits under the “open” chip and at the end of the route.</li>' +
    '<li><b>Later</b> marks a stop to come back to. <b>Jump to</b> opens any chapter or step.</li>' +
    '<li><b>Settings:</b> profiles (Story, Achievements, Completionist), spoilers, and backups. Progress is kept on this device only.</li></ul>';
  function openIntro() { dialog.className = 'small'; dialog.onclick = null; dialog.innerHTML = '<header><h2>How this works</h2><button type="button" id="close" aria-label="Close">×</button></header><div id="results" class="introd">' + introHTML() + '</div>'; $('#close').onclick = () => dialog.close(); if (!dialog.open) dialog.showModal(); }
  // what a step shows on top of its own text: the way back to a quest, and the first-run card
  function afterStep(s) { const pane = $('#pane'), head = $('.head', pane), body = $('.body', pane); if (!head || !body) return;
    const was = $('#qback', pane); if (was) was.remove();
    if (questBack) { const b = document.createElement('button'); b.className = 'qbackb'; b.id = 'qback'; b.textContent = '‹ Back to the quest · ' + questBack; b.onclick = backToQuest; head.prepend(b); }
    if (S.intro === 0 && !$('#intro', body)) { body.insertAdjacentHTML('afterbegin', '<aside class="intro" id="intro"><strong>How this works</strong>' + introHTML() + '<button class="btn" id="introok">Got it</button></aside>');
      $('#introok', body).onclick = () => { S.intro = 1; save(); $('#intro', body).remove(); }; } }
  booted = true; render(); hSync(); startLate();
  for (const [text, btns, cls] of startNotes) notice(text, btns && btns.length ? [...btns, ['OK']] : null, cls);
  // a note typed just before the app is closed or put away is written at once
  const flushNote = () => { if (noteTimer) { clearTimeout(noteTimer); noteTimer = 0; save(); } };
  addEventListener('pagehide', flushNote); document.addEventListener('visibilitychange', () => { if (document.hidden) flushNote(); });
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
      const files = ['data/cards.json', 'tiles/meta.json', ...TABS.map(t => `icons/tab-${t[0]}.png`), 'icons/tab-recentre.png', ...['pin', 'legend', 'full', 'unfull', 'plus', 'minus', 'jump', 'guides', 'bookmark', 'later', 'undo'].map(n => `icons/tab-${n}.png`), ...Object.values(MK.cats).map(c => `icons/${c.f}.png`)];
      files.forEach(u => fetch(u).catch(() => {})); }, 2500));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker) reload(); });   // a new worker took over
  }
  /* ---- Dungeon floor maps: the wiki's own floor pictures (data/dmaps.json, built by tools/build-dungeon-maps.mjs; pictures in dmaps/). ----
     A dungeon belongs to a step when the step's area or place title matches its pattern, else when the step's region is one of its regions.
     The viewer lives in #sheet, so Back, Escape and the layer history treat it like the picture zoom. Nothing here is kept in the save. */
  function dmapOf(s) { if (!s || !DMAPS.dungeons || !DMAPS.dungeons.length) return null; const t = [s.area, s.place && s.place.title].filter(Boolean);
    return DMAPS.dungeons.find(d => d.area && t.some(x => (d._re || (d._re = new RegExp(d.area))).test(x))) || DMAPS.dungeons.find(d => d.regions.includes(s.region) && (!d.at || (s.map === d.at.map && Math.hypot(s.x - d.at.x, s.y - d.at.y) <= d.at.r)) && !(d.except && t.some(x => (d._ex || (d._ex = new RegExp(d.except))).test(x)))) || null; }
  function dmapBtn(s) { const d = dmapOf(s); if (!d) return '';   /* only the stop on screen offers its dungeon's map, and that stop is never a veiled one */
    return '<button class="link wide dmapb" data-dmap="' + esc(d.key) + '">Dungeon map · ' + esc(d.name) + (d.images.length > 1 ? ' · ' + d.images.length + ' maps' : '') + ' ›</button>'; }
  function openDmap(key) { const d = (DMAPS.dungeons || []).find(x => x.key === key); if (!d) return; const sh = $('#sheet'); sh.onclick = null; sh.hidden = false;
    sh.innerHTML = '<div class="dmv" role="dialog" aria-label="Dungeon map"><header><div><b>' + esc(d.name) + '</b><small id="dmcap"></small></div><button id="dmclose" aria-label="Close">×</button></header>' +
      (d.images.length > 1 ? '<div class="dmtabs">' + d.images.map((im, i) => '<button data-i="' + i + '">' + esc(im.caption) + '</button>').join('') + '</div>' : '') +
      '<div class="dmstage"><img id="dmimg" data-np="1" alt="" draggable="false"><p id="dmmsg" hidden></p></div>' +
      '<footer><span>Source: ' + (d.source ? '<a href="' + esc(d.source) + '" target="_blank" rel="noopener">Fextralife wiki</a>' : 'Fextralife wiki') + '</span><span class="dmz"><button id="dmout" aria-label="Zoom out">−</button><button id="dmfit">Fit</button><button id="dmin" aria-label="Zoom in">+</button></span></footer></div>';
    const st = $('.dmstage', sh), img = $('#dmimg', sh), msg = $('#dmmsg', sh); let im, z = 1, x = 0, y = 0, fit = 1;
    const box = () => st.getBoundingClientRect();
    const put = () => { const b = box(), w = im.w * z, h = im.h * z; x = w <= b.width ? (b.width - w) / 2 : Math.min(0, Math.max(b.width - w, x)); y = h <= b.height ? (b.height - h) / 2 : Math.min(0, Math.max(b.height - h, y));
      img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')'; st.dataset.z = (z / fit).toFixed(2); };
    const zoomAt = (nz, px, py) => { const b = box(); if (px == null) { px = b.width / 2; py = b.height / 2; } nz = Math.min(Math.max(nz, fit), Math.max(fit * 6, 2)); x = px - (px - x) * nz / z; y = py - (py - y) * nz / z; z = nz; put(); };
    const toFit = () => { const b = box(); fit = Math.min(b.width / im.w, b.height / im.h); z = fit; put(); };
    const show = i => { i = Math.min(Math.max(i, 0), d.images.length - 1); d._i = i; im = d.images[i]; msg.hidden = true; img.hidden = false; img.style.width = im.w + 'px'; img.style.height = im.h + 'px';
      img.src = 'dmaps/' + im.file; $('#dmcap', sh).textContent = d.images.length > 1 ? im.caption + ' · ' + (i + 1) + ' of ' + d.images.length : ''; sh.querySelectorAll('.dmtabs button').forEach(b => { const on = +b.dataset.i === i; b.setAttribute('aria-pressed', on); if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' }); }); toFit(); };
    img.onerror = () => { img.hidden = true; msg.hidden = false; msg.textContent = navigator.onLine === false ? 'This map is not saved for offline. Open it once with a connection and it stays on this device.' : 'This map could not be loaded.'; };
    sh.querySelectorAll('.dmtabs button').forEach(b => b.onclick = () => show(+b.dataset.i));
    $('#dmclose', sh).onclick = () => { sh.hidden = true; sh.innerHTML = ''; };
    $('#dmin', sh).onclick = () => zoomAt(z * 1.5); $('#dmout', sh).onclick = () => zoomAt(z / 1.5); $('#dmfit', sh).onclick = toFit;
    st.addEventListener('wheel', e => { e.preventDefault(); const b = box(); zoomAt(z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
    st.addEventListener('dblclick', e => { const b = box(); if (z > fit * 1.05) toFit(); else zoomAt(fit * 2.5, e.clientX - b.left, e.clientY - b.top); });
    const pts = new Map(); let d0 = 0, z0 = 1;
    const two = () => { const [a, b] = [...pts.values()]; return { len: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
    st.addEventListener('pointerdown', e => { if (e.target.closest('a,button')) return; try { st.setPointerCapture(e.pointerId); } catch {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { d0 = two().len || 1; z0 = z; } });
    st.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) { x += dx; y += dy; put(); } else if (pts.size === 2) { const t = two(), b = box(); x += dx / 2; y += dy / 2; zoomAt(z0 * t.len / d0, t.mx - b.left, t.my - b.top); } });
    const up = e => { pts.delete(e.pointerId); if (pts.size === 1) { d0 = 0; } };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    show(d._i || 0); }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-dmap]'); if (b) openDmap(b.dataset.dmap); });
  addEventListener('resize', () => { const f = document.querySelector('#sheet:not([hidden]) #dmfit'); if (f) f.click(); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  checkVersion(); setInterval(checkVersion, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
})();
