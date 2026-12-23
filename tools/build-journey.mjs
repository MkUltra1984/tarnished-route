// Builds the route the app shows: app/data/route.json and app/data/markers.json.
//
//   node tools/walk-image-places.mjs    which paragraph each wiki picture sits at (data/walk-image-places.json)
//   node tools/build-route.mjs          wiki map markers, boss drops, the wiki-ordered route (data/route-fextra.json)
//   node tools/build-route-redmaw.mjs   the completion sheet's order -> data/route-redmaw.json, data/markers-base.json
//   node tools/build-journey.mjs        this file
//
// What happens here, in order:
//   1. tools/journey.cjs: the two-journey plan (Shadow of the Erdtree right after Mohg, eleven second-journey stops),
//      the hand corrections, and "local" objectives (nothing listed in a step lies more than 112 map px from it).
//   2. Chapters rebuilt Fextralife-led (PILOT below): the wiki walkthrough gives the stops and their order, the
//      completion sheet decides which objectives belong to the chapter, the map says where each one is.
//   3. The files are written. The app does no route work of its own any more.
//
// Saved ticks are named by a marker's position. Markers this build moves keep their old name in markers.json "key".
import fs from 'node:fs';
import { headingJudge } from './headings.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { planJourney, radius } = require('./journey.cjs');
const { progressPage, sentencesOf } = require('./progress-page.cjs');
import { scrub, scrubList, spaces, sentences, plainName, paraKey } from './debris.mjs';
// does a text say the walk reaches this grace? "... the Stagefront site of grace" yes; a sentence about a fight that
// unlocks it ("upon killing the Dancing Lion, you can activate the ... Site of Grace") no: that grace comes with the boss
export const reachesGrace = (text, g) => sentences(text).some(t => { const w = t.toLowerCase(); return (w.includes(g + ' site of grace') || w.includes(g + ' grace')) && !new RegExp('\\b(below|beneath|under|above)\\s+(the\\s+)?' + g.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).test(w) && !/\b(defeat|defeated|defeating|kill|killed|killing|unlock|unlocked|unlocks|beating|beaten)\b/.test(w); });

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const steps = read('data/route-redmaw.json'), MK = read('data/markers-base.json'), FX = read('data/route-fextra.json');
const L = MK.list, before = L.map(a => a.slice(0, 3).join('_'));
// Paintings are a category of their own (owner's wish). The three "... Painting Solution" markers are the places the shadow paintings show, nothing
// to collect: Locations. MK.wasCat keeps the category a saved tick was written under.
{ if (!MK.cats.Paintings) MK.cats = Object.fromEntries(Object.entries(MK.cats).flatMap(e => e[0] === 'Key Items' ? [e, ['Paintings', { f: 'painting', label: 'Painting', kind: 'g' }]] : [e]));
  MK.wasCat = {}; let n = 0; L.forEach((a, i) => { const to = /Painting Solution$/.test(a[4]) ? 'Locations' : /\bPainting"?$/.test(a[4]) ? 'Paintings' : null; if (!to) return; if (!['Key Items', to].includes(a[3])) throw Error(a[4] + ' is of the category ' + a[3]); a[3] = to; MK.wasCat[i] = 'Key Items'; n++; });
  if (n !== 13) throw Error(n + ' paintings and solutions instead of 13'); }
// Hand corrections of the sheet's matches (data/sheet-fixes.json). The sheet's lines are matched to markers by name;
// a name that stands for several markers, or for none, can put a step at the wrong place: Mohg's Shackle of the sewers
// stood in Castle Sol, the sewers' Frenzied Flame Proscription was the copy on the Ashen Capital map. Each row repairs
// one such match and says which saved text it was read from. A row that no longer fits stops the build.
const carried = [];   // [id of a dropped step, the marker whose stop carries that id]
{ const FIX = read('data/sheet-fixes.json').rows, bad = (r, m) => { throw new Error('data/sheet-fixes.json, ' + r.op + ' ' + JSON.stringify(r.marker || r.step) + ': ' + m); };
  const find = (r, q) => { const l = L.flatMap((a, i) => a[4] === q.title && (!q.cat || a[3] === q.cat) && (!q.map || MK.maps[a[0]] === q.map) ? [i] : []); if (l.length !== 1) bad(r, JSON.stringify(q) + ' names ' + l.length + ' markers'); return l[0]; };
  const st = (r, id) => steps.find(s => s.id === id) || bad(r, 'no step ' + id);
  const isGoal = i => MK.cats[L[i][3]].kind === 'g';
  const settle = s => { if (s.card != null && !s.m.includes(s.card)) s.card = s.m.find(isGoal) ?? null; const lead = s.card ?? s.m.find(isGoal) ?? s.m[0]; if (lead != null) { s.map = MK.maps[L[lead][0]]; s.x = L[lead][1]; s.y = L[lead][2]; } };
  const lose = (s, i) => { for (const k of ['m', 'n']) s[k] = s[k].filter(j => j !== i); const line = L[i][5] ? ': ' + String(L[i][5]).slice(0, 40) : null; if (line) s.text = s.text.filter(p => !p.includes(line)); for (const e of s.missBy || []) e.m = e.m.filter(j => j !== i); };
  const nearest = (r, i, not) => { const rx = r.toRegion ? new RegExp(r.toRegion) : null, pool = steps.filter(t => t !== not && t.map === MK.maps[L[i][0]] && (!rx || rx.test(t.region))); if (!pool.length) bad(r, 'no step to take the marker'); return pool.reduce((a, b) => Math.hypot(b.x - L[i][1], b.y - L[i][2]) < Math.hypot(a.x - L[i][1], a.y - L[i][2]) ? b : a); };
  const apply = r => {
    if (r.op === 'give') { const i = find(r, r.marker), s = st(r, r.from); if (!s.m.includes(i) && !s.n.includes(i)) bad(r, 'the step does not hold the marker'); lose(s, i); settle(s); const to = r.to ? st(r, r.to) : nearest(r, i, s); to[r.as || 'n'].push(i); if (to.card == null && r.as === 'm' && isGoal(i) && !to.hand) to.card = i; }
    else if (r.op === 'place') { const i = find(r, r.marker), a = find(r, r.at), s = st(r, r.step); if (!s.m.includes(i)) bad(r, 'the step does not hold the marker'); L[i][0] = L[a][0]; L[i][1] = +(L[a][1] + 0.0007).toFixed(5); L[i][2] = +(L[a][2] + 0.0004).toFixed(5); settle(s); }
    else if (r.op === 'swap') { const i = find(r, r.marker), j = find(r, r.for), s = st(r, r.step); if (!s.m.includes(i)) bad(r, 'the step does not hold the marker'); for (const t of steps) if (t !== s && (t.m.includes(j) || t.n.includes(j))) { lose(t, j); settle(t); } s.m = s.m.map(k => k === i ? j : k); if (s.card === i) s.card = j; for (const e of s.missBy || []) e.m = e.m.map(k => k === i ? j : k); settle(s); if (r.toRegion) nearest(r, i, s).m.push(i); }
    else if (r.op === 'drop') { const s = st(r, r.step); if (s.m.length) bad(r, 'the step still holds ' + s.m.map(i => L[i][4]).join(', ')); for (const i of s.n) nearest(r, i, s).n.push(i); steps.splice(steps.indexOf(s), 1); carried.push([s.id, find(r, r.carry)]); }
    else if (r.op === 'chapter') { const s = st(r, r.step); steps.splice(steps.indexOf(s), 1); s.region = r.region; if (r.hand) s.hand = true; steps.splice(r.before ? steps.indexOf(st(r, r.before)) : steps.indexOf(st(r, r.after)) + 1, 0, s); }
    else bad(r, 'unknown operation'); };
  for (const r of FIX) if (r.when !== 'planned') apply(r);
  var applyPlanned = () => { for (const r of FIX) if (r.when === 'planned') apply(r); }; }
// The Battle Hammer is no drop of the Grave Warden Duelist any more. raw/cards/battle-hammer.html: "Dropped randomly by hammer-wielding Duelists
// near the colosseum in Leyndell Royal Capital ... Prior to patch 1.03 was dropped by Grave Warden Duelist in Murkwater Catacombs."
// (found by the owner). It belongs to the sheet's step that farms those two Duelists.
const HAMMER = L.findIndex(a => a[4] === 'Battle Hammer' && a[3] === 'Weapons');
{ const axe = L.findIndex(a => a[4] === 'Duelist Greataxe'), s = steps.find(t => t.id === 'rm:w4-27'), e = steps.find(t => t.id === 'rm:w35-118'); if (HAMMER < 0 || axe < 0 || !s || !e || !e.m.includes(axe)) throw Error('the Battle Hammer or its steps changed');
  for (const k of ['m', 'n']) s[k] = s[k].filter(i => i !== HAMMER); s.text = s.text.filter(p => !/^Battle Hammer: /.test(p)); e.m = e.m.filter(i => i !== HAMMER);   // listed at the finished stop below: here it would change how the Leyndell stops are cut
  for (const m of e.missBy) if (m.m.includes(axe) && !m.m.includes(HAMMER)) m.m.push(HAMMER);
  Object.assign(L[HAMMER], { 0: L[axe][0], 1: +(L[axe][1] + 0.0007).toFixed(5), 2: +(L[axe][2] + 0.0004).toFixed(5), 5: 'Random drop from the hammer-wielding Duelists near the colosseum in Leyndell, Royal Capital (4% at 100 discovery). Before patch 1.03 the Grave Warden Duelist in Murkwater Catacombs dropped it.' });
  for (const b in MK.drops) { MK.drops[b] = MK.drops[b].filter(i => i !== HAMMER); if (!MK.drops[b].length) delete MK.drops[b]; } }
// "Unobtainable without the Flightless Bird Painting" is about the painting's reward, not about the other incantation of the step
{ const s = steps.find(t => t.id === 'rm:w35-134'), sin = L.findIndex(a => a[4] === "Fire's Deadly Sin"); for (const e of s.missBy || []) if (/Flightless Bird/.test(e.t) && e.m.includes(sin)) e.m = [sin]; }
// Names as the saved wiki writes them. The map has two bosses titled "Golden Hippopotamus"; the one in the Fog Rift
// Catacombs is, by its own line, "the lesser Golden Hippopotamus", and under the shared name it showed the Shadow Keep
// boss's card (200,000 runes, Aspects of the Crucible: Thorns). The walkthrough writes "Charo's Hidden Grave" throughout.
const wikiName = t => typeof t === 'string' ? t.replace(/Charon['’]s Hidden Grave/g, "Charo's Hidden Grave") : t;
for (const a of L) { a[4] = wikiName(a[4]); a[5] = wikiName(a[5]); if (a[3] === 'Bosses' && !/^Lesser /.test(a[4]) && (a[5] || '').toLowerCase().includes('the lesser ' + a[4].toLowerCase())) a[4] = 'Lesser ' + a[4]; }
for (const s of steps) { s.title = wikiName(s.title); s.region = wikiName(s.region); s.text = s.text.map(wikiName); if (s.miss) s.miss = wikiName(s.miss); for (const e of s.missBy || []) e.t = wikiName(e.t); }
const SHEET = steps.filter(s => s.missBy);   // the sheet's steps that carry a warning, and which things each warning is about
// A warning says what it is about. The sheet writes them under the thing's own line ("Must be obtained before burning
// the Erdtree"), so shown at a stop with other things, or on a quest's card, "it" was anyone's guess. A warning that
// does not name its thing is given the name in front: "Curtsy: Must be obtained before ...".
{ const nm = i => L[i][4].replace(/\s*\((?!Gesture)[^)]*\)\s*$/, '').replace(/\s*\(Gesture\)\s*$/, '').replace(/\s+-\s+.*$/, '').replace(/\s+[A-Z]$/, '').trim(); let n = 0;
  for (const x of SHEET) { for (const e of x.missBy) { const low = e.t.toLowerCase(), things = [...new Set(e.m.filter(i => MK.cats[L[i][3]].kind === 'g' || L[i][3] === 'NPCs').map(nm))];
      const subject = things.length ? (things.some(t => low.includes(t.toLowerCase())) ? null : things.slice(0, 2).join(' and ') + (things.length > 2 ? ' (and ' + (things.length - 2) + ' more)' : '')) : (low.includes(x.title.toLowerCase()) ? null : x.title);
      if (subject && !/[:.]$/.test(subject)) { e.t = subject + ': ' + e.t; n++; } }
    x.miss = x.missBy.map(e => e.t).join(' '); }
  var namedWarnings = n; }
const SHEETM = new Set(steps.flatMap(s => s.m));   // what the sheet itself lists as a step's own thing (before the journey plan moves anything)
const report = [];

const refs = planJourney(steps, MK);
applyPlanned();
report.push(namedWarnings + ' warnings of the sheet that did not say what they are about now name their thing');
// what the map's own line calls a chance drop is something to farm, not a pickup (found by tools/reconcile.mjs)
{ let n = 0; for (const s of steps) { if (s.journey) continue; for (const k of ['m', 'n']) for (const i of [...s[k]]) if (MK.cats[L[i][3]].kind === 'g' && /\b(chance to drop|may drop this|chance of dropping)\b/i.test(L[i][5] || '') && !/boss|invader/i.test(L[i][5])) { s[k] = s[k].filter(j => j !== i); (s.farm ??= []).push(i); n++; }
    if (!s.m.length && s.n.some(i => MK.cats[L[i][3]].kind === 'g')) { const g = s.n.find(i => MK.cats[L[i][3]].kind === 'g'); s.m = [g]; s.n = s.n.filter(i => i !== g); }
    if (s.card != null && !s.m.includes(s.card)) { if (s.m.length) s.card = s.m[0]; else delete s.card; } }
  report.push(n + ' chance drops listed as pickups are now things to farm'); }

// ---------- 2. Fextralife-led chapters ----------
// PILOT: which chapters of the sheet are replaced, by which sections of the wiki walkthrough, and where they go.
const PILOT = [{
  name: 'Gravesite Plain',
  sheet: /Gravesite Plain/,                       // the sheet's chapters that give up their objectives
  wiki: /^Gravesite Plain \((Central|Western|Eastern)\)/,   // the wiki walkthrough's sections that become the stops
  keep: ['arrival:shadow'],                       // steps that stay exactly as they are, in front
  // the wiki walks Belurat between the western and the eastern plain; the sheet's Belurat chapter moves there
  between: { after: 'Gravesite Plain (Western)', sheet: /^Belurat, Tower Settlement/ },
},
// The other chapters of the expansion keep the sheet's place in the journey; inside, the wiki's order.
// Not rebuilt: Belurat and Ellac River (no wiki chapter of their own), Jagged Peak (one wiki section),
// Enir-Ilim (the end of the quests is ordered by hand in journey.cjs).
{ name: 'Castle Ensis', sheet: /^Castle Ensis/, wiki: /^Castle Ensis/ },
{ name: 'Scadu Altus', sheet: /^(West|East) Scadu Altus/, wiki: /^Scadu Altus/ },
{ name: 'Rauh Base', sheet: /^Rauh Base/, wiki: /^Rauh Base/ },
{ name: 'Cerulean Coast', sheet: /^(Cerulean Coast|Stone Coffin Fissure)/, wiki: /^Cerulean Coast/ },
{ name: "Charo's Hidden Grave", sheet: /^Charo's Hidden Grave/, wiki: /^(Dragon's Pit Path|Finger Ruins of Rhia)/ },
{ name: 'Scaduview', sheet: /^Scaduview/, wiki: /^(Scaduview|Hinterlands)/ },
{ name: 'Shadow Keep', sheet: /^(Shadow Keep|Church District|Recluses' River)/, wiki: /^Shadow Keep/ },
{ name: 'Abyss', sheet: /^(Abyssal Woods|Midra's Manse)/, wiki: /^Abyss/ },
{ name: 'Ancient Ruins of Rauh', sheet: /^Ancient Ruins of Rauh/, wiki: /^Ancient Ruins of Rauh/ },
// Belurat: from the Dancing Lion on (the boss, what lies behind it, the Grandam's reward) the sheet's order stays. Enir-Ilim: only the climb; from the fight with Leda's
// company on, the order is the quests' (journey.cjs) and stays.
{ name: 'Belurat', sheet: /^Belurat, Tower Settlement/, wiki: /^Belurat Tower Settlement/, region: 'Belurat, Tower Settlement', until: 'rm:d3-50' },
{ name: 'Enir-Ilim', sheet: /^Enir-Ilim/, wiki: /^Enir-Ilim/, until: 'rm:d20-46' },
];
// Tried and left in the sheet's order: Jagged Peak (the wiki's one section names Bayle in its first lines, so the
// boss came before the climb) and Ellac River (no wiki chapter; its things are named in passing in other chapters).
const px = (ax, ay, bx, by) => 8192 * Math.hypot(ax - bx, ay - by);
const kindOf = i => MK.cats[L[i][3]].kind;
const base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
const KEYS = ['m', 'n', 'sell', 'farm'];
const LOCS = L.flatMap((a, i) => a[3] === 'Locations' && !/Duplication Coffin/.test(a[4]) ? [i] : []);
const CAP = 6;       // a stop with more objectives than this gives those the wiki text does not name back to the sheet's own steps
const WALKAT = fs.existsSync('data/walk-image-places.json') ? read('data/walk-image-places.json') : {};   // tools/walk-image-places.mjs
const nrm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
const SHOW = 1500, FOLD = 2200;   // a stop with more wiki text than FOLD characters shows about SHOW of it; the rest is folded, never dropped
const REACH = 160;   // an objective the wiki text does not place joins a stop only this close to it (map px)

// The base game: every chapter of the sheet stays where it is and keeps its name and its things. Inside, the stops and
// their order come from whichever sections of the wiki walkthrough speak of those things. A chapter the journey visits
// twice (Carian Study Hall, Leyndell) is two runs, each rebuilt on its own.
const chapterOf = s => s.region.split(' · meeting')[0];
// Carian Study Hall is Ranni's quest, step by step: the wiki sections that name its things walk other places.
const SKIP = /^(Starting Out|Endings|New Game Plus Preparation|Dung Eater · Seluvis's Potion|Stormveil revisited|Carian Study Hall|Roundtable Hold)$/;
// Ranni hands over the Carian Inverted Statue in the step that says so (the sheet had its marker on the Nepheli puppet step)
{ const i = L.findIndex(a => a[4] === 'Carian Inverted Statue' && a[3] === 'Key Items'), to = steps.find(s => s.id === 'rm:w23-45');
  if (i >= 0 && to) { for (const s of steps) for (const k of ['m', 'n']) if (s[k].includes(i)) { s[k] = s[k].filter(j => j !== i); if (s.card === i) { if (s.m.length) s.card = s.m[0]; else delete s.card; } }
    steps.splice(steps.indexOf(to) + 1, 0, { id: 'rm:w23-45:statue', game: to.game, region: to.region, title: "Ranni's Rise · Carian Inverted Statue", map: MK.maps[L[i][0]], x: L[i][1], y: L[i][2], text: to.text.filter(p => /Inverted Statue/.test(p)), miss: null, boss: false, m: [i], n: [], imgs: [], place: null, card: i, was: [to.id], hand: true }); } }
// ---------- 1b. the base game in the order of the wiki's Game Progress Route (data/stages.json) ----------
// The owner's decision: every boss is fought in the stage the wiki's Game Progress Route puts its place in; only
// Shadow of the Erdtree keeps its place right after Mohg. The completion sheet had other ideas: two opening tours
// through Limgrave, Liurnia and Caelid for early flasks and gear, Greyoll at step 83 for her runes, a detour into
// Leyndell from Liurnia, Rykard after Morgott, Dragonbarrow after the Mountaintops. Here:
//  - advice to boost runes, overlevel or cheese a fight is taken out of every text (the pickups themselves stay);
//  - every step of the two tours goes to the chapter its place belongs to (data/stages.json "steps");
//  - a boss the page's own words put in another stage than its chapter moves there, with the steps at its spot;
//  - the chapters are put in the page's order. Inside a chapter the order is the wiki walkthrough's, as before (2.).
// data/boss-order.json (written at the end) says for every boss which stage it belongs to and why;
// tools/validate-route.mjs fails if the bosses of the first journey do not come in that order.
const STG = read('data/stages.json'), PAGE = progressPage(STG.page), stageOfChapter = new Map(), bossStage = new Map(), bossWhy = new Map();
STG.stages.forEach((st, n) => { st.section = PAGE.find(p => p.name === st.heading && p.nth === st.nth); if (!st.section) throw Error('data/stages.json: the page has no section "' + st.heading + '" #' + st.nth); for (const c of st.chapters) stageOfChapter.set(c, n); });
const ADVICE = STG.advice.map(p => new RegExp(p, 'i')), boost = t => ADVICE.some(r => r.test(t)), strippedAdvice = [];
const TREE_SENTINEL = 'Fight him now, at level 1. Whoever skips the Tree Sentinel at level 1 is a pussy.';
{ const J1 = s => s.game === 'base' && !s.journey, byId = id => steps.find(s => s.id === id), stageIx = k => { const n = STG.stages.findIndex(s => s.key === k); if (n < 0) throw Error('data/stages.json: no stage ' + k); return n; };
  const qn = t => t.replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  // --- advice out: whole lines of the sheet, single sentences of the wiki's paragraphs
  for (const s of steps) { const keep = s.text.filter(p => !boost(p)); if (keep.length !== s.text.length) { strippedAdvice.push(...s.text.filter(boost).map(p => s.id + ' | ' + p)); s.text = keep; }
    if (s.links) { const l = s.links.filter(x => !boost(x.t || '')); if (l.length !== s.links.length) { strippedAdvice.push(...s.links.filter(x => boost(x.t || '')).map(x => s.id + ' | link: ' + x.t)); if (l.length) s.links = l; else delete s.links; } } }
  for (const f of FX) f.text = f.text.map(p => { if (p.startsWith('## ') || !boost(p)) return p; const ss = sentences(p), keep = ss.filter(x => !boost(x)); strippedAdvice.push(...ss.filter(boost).map(x => f.id + ' | ' + x)); return keep.join(' '); }).filter(Boolean);
  // a saved place page can carry a whole guide to it ("Rune Farming Guide" at Fort Faroth): from its heading to the end of the notes
  const GUIDE = (STG.adviceBlocks || []).map(p => new RegExp(p, 'i'));
  for (const f of [...FX, ...steps]) if (f.place) for (const k of ['walk', 'notes']) { let l = f.place[k]; if (!Array.isArray(l)) continue; const at = l.findIndex(p => GUIDE.some(r => r.test(p))); if (at >= 0) { strippedAdvice.push(...l.slice(at).map(p => f.id + ' | place ' + k + ': ' + p)); l = l.slice(0, at); }
    f.place[k] = l.map(p => { if (!boost(p)) return p; const ss = sentences(p), keep = ss.filter(x => !boost(x)); strippedAdvice.push(...ss.filter(boost).map(x => f.id + ' | place ' + k + ': ' + x)); return keep.join(' '); }).filter(Boolean); }
  // Greyoll: the sheet's Sellia chapter walks to Fort Faroth and kills her there; its lines about the fight go with the fight
  { const fort = byId('rm:w20-58'), grey = byId('rm:w3-91'), heart = L.findIndex(a => a[4] === 'Dragon Heart (Elder Dragon Greyoll)'); if (!fort || !grey || heart < 0 || !fort.m.includes(heart)) throw Error('Fort Faroth or Greyoll changed in the sheet');
    const hers = fort.text.filter(p => /Greyoll|^Dragon Heart: /.test(p)); fort.text = fort.text.filter(p => !hers.includes(p)); grey.text.unshift(...hers.map(p => p.replace(/^Return to the grace and kill/, 'Kill')));
    if (px(grey.x, grey.y, L[heart][1], L[heart][2]) > radius) throw Error('the Dragon Heart is out of reach of Greyoll'); fort.m = fort.m.filter(i => i !== heart); grey.m.push(heart); }
  for (const id of Object.keys(STG.drop)) { const s = byId(id); if (!s) throw Error('data/stages.json drop: no step ' + id); if (KEYS.some(k => (s[k] || []).length)) throw Error('data/stages.json drop: ' + id + ' holds things'); steps.splice(steps.indexOf(s), 1); }
  for (const s of steps) if (s.region === 'Seluvis · Leyndell detour') s.region = "Dung Eater · Seluvis's Potion";
  // --- the rows of data/stages.json "bosses": one boss each, their quote stands in the page's section
  const baseBoss = i => L[i][3] === 'Bosses' && MK.maps[L[i][0]] !== 'shadow', over = new Map();
  for (const b of STG.bosses) { const l = L.flatMap((a, i) => baseBoss(i) && a[4] === b.title ? [i] : []); if (l.length !== 1) throw Error('data/stages.json bosses: "' + b.title + '" names ' + l.length + ' bosses');
    const st = STG.stages[stageIx(b.stage)]; if (b.quote) { const line = st.section.lines.find(x => qn(x).includes(qn(b.quote))); if (!line) throw Error('data/stages.json bosses: the section "' + st.heading + '" does not say "' + b.quote + '"'); } else if (!b.source) throw Error('data/stages.json bosses: "' + b.title + '" has neither quote nor source');
    over.set(l[0], b); }
  // a boss marker that only changes its step (Patches: fought in Murkwater Cave, killed at the very end)
  for (const [i, b] of over) if (b.marker) { const to = byId(b.marker), from = steps.find(s => J1(s) && s.m.includes(i)); if (!to || !from) throw Error('data/stages.json bosses: ' + b.title + ' cannot move to ' + b.marker);
    if (to.map !== MK.maps[L[i][0]] || px(to.x, to.y, L[i][1], L[i][2]) > radius) throw Error('data/stages.json bosses: ' + b.title + ' is out of reach of ' + b.marker);
    from.m = from.m.filter(j => j !== i); if (from.card === i) { if (from.m.length) from.card = from.m[0]; else delete from.card; } from.boss = from.m.some(j => L[j][3] === 'Bosses'); to.m.push(i); report.push('boss order: the marker ' + b.title + ' is listed at "' + to.title + '" (' + to.region + '), not at "' + from.title + '"'); }
  // --- the steps the table names
  // A row names the chapter, or "@stage": the chapter of that stage whose own things lie nearest (the sheet's trip from Liurnia up to the Altus Plateau and Mt. Gelmir).
  const placed = new Map();   // step -> 'head' | 'tail'
  const anchors = []; for (const s of steps) if (J1(s) && !SKIP.test(chapterOf(s)) && !STG.steps[s.id]) for (const i of s.m) anchors.push([L[i][0], L[i][1], L[i][2], chapterOf(s)]);
  const nearestChapter = (n, map, x, y) => { const list = STG.stages[n].chapters.filter(c => !SKIP.test(c)), a = anchors.filter(a => MK.maps[a[0]] === map && list.includes(a[3])).reduce((a, c) => !a || px(c[1], c[2], x, y) < px(a[1], a[2], x, y) ? c : a, null); return a ? a[3] : null; };
  for (const [id, row] of Object.entries(STG.steps)) { const s = byId(id); if (!s) throw Error('data/stages.json steps: no step ' + id);
    const c = row.chapter[0] === '@' ? nearestChapter(stageIx(row.chapter.slice(1)), s.map, s.x, s.y) : row.chapter; if (!c || !stageOfChapter.has(c)) throw Error('data/stages.json steps: no chapter ' + row.chapter + ' for ' + id);
    if (row.chapter[0] === '@') report.push('page order: "' + s.title + '" (' + id + ') goes to "' + c + '"'); s.region = c; if (SKIP.test(c)) s.hand = true; placed.set(s, SKIP.test(c) ? 'tail' : 'head'); }
  const tour = steps.filter(s => J1(s) && /^(First steps in Limgrave|Early Liurnia and Caelid)$/.test(chapterOf(s))); if (tour.length) throw Error('data/stages.json steps: no chapter for ' + tour.map(s => s.id).join(', '));
  // --- bosses the page puts in another stage than their chapter: the step moves, and the steps of its chapter at the same spot
  for (const s of steps.filter(J1)) for (const i of s.m) { const b = over.get(i); if (!b || b.marker) continue; const want = stageIx(b.stage), have = stageOfChapter.get(chapterOf(s)); if (have == null) throw Error('no stage for the chapter ' + chapterOf(s));
    if (b.chapter ? b.chapter === chapterOf(s) : have === want) continue;
    const list = STG.stages[want].chapters.filter(c => !SKIP.test(c)), target = b.chapter || nearestChapter(want, MK.maps[L[i][0]], L[i][1], L[i][2]) || list[want > have ? 0 : list.length - 1], from = chapterOf(s);
    const group = steps.filter(t => t === s || J1(t) && !placed.has(t) && chapterOf(t) === from && !t.advice && t.map === s.map && px(t.x, t.y, L[i][1], L[i][2]) <= 60 && !t.m.some(j => j !== i && over.has(j)));
    for (const t of group) { t.region = target; if (!SKIP.test(target)) delete t.hand; placed.set(t, want > have ? 'head' : 'tail'); }
    report.push('boss order: ' + L[i][4] + ' moves from "' + from + '" to "' + target + '" (' + STG.stages[want].name + ') with ' + (group.length - 1) + ' more steps at its spot: ' + group.filter(t => t !== s).map(t => t.title).join('; ')); }
  // --- the chapters in the page's order. A step of the expansion or of the second journey stays behind the step it follows.
  const chap = new Map(), heads = new Map(), tails = new Map(); let unit = null; const lead = [];
  for (const s of steps) { if (!J1(s)) { (unit || lead).push(s); continue; } const c = chapterOf(s); if (!stageOfChapter.has(c)) throw Error('data/stages.json: the chapter "' + c + '" is in no stage (' + s.id + ')');
    unit = [s]; const where = placed.get(s), m = where === 'head' ? heads : where === 'tail' ? tails : chap; if (!m.has(c)) m.set(c, []); m.get(c).push(unit); }
  // the table's own order for the steps it places
  const rank = new Map(Object.keys(STG.steps).map((id, k) => [id, k])), byRank = l => l.sort((a, b) => (rank.get(a[0].id) ?? 1e9) - (rank.get(b[0].id) ?? 1e9));
  const next = [...lead]; for (const st of STG.stages) for (const c of st.chapters) for (const u of [...byRank(heads.get(c) || []), ...(chap.get(c) || []), ...byRank(tails.get(c) || [])]) next.push(...u);
  if (next.length !== steps.length || new Set(next).size !== steps.length) throw Error('the page order lost or doubled a step');
  steps.length = 0; steps.push(...next);
  for (const [id, row] of Object.entries(STG.steps)) if (row.before) { const s = byId(id), to = byId(row.before); if (!to || chapterOf(to) !== chapterOf(s)) throw Error('data/stages.json steps: ' + id + ' cannot stand before ' + row.before); steps.splice(steps.indexOf(s), 1); steps.splice(steps.indexOf(to), 0, s); }
  // --- every boss of the first journey: its stage, and the words of the page (or the region) it rests on
  const hintOf = i => { const m = L[i][4].match(/\s+-\s+(.+)$/) || L[i][4].match(/\(([^)]+)\)\s*$/); return m ? m[1].trim() : null; };
  const GENERIC = /^(Minor Erdtree.*|Walking Mausoleum|Enemy Caravan.*|Limgrave|Liurnia.*|Caelid.*|Altus Plateau|Leyndell.*|Stormhill|Weeping Peninsula|Dragonbarrow.*|.*Mountaintops.*|Consecrated Snowfield|Forbidden Lands|Capital Outskirts|Mt\.? Gelmir.*|Volcano Manor|Stormveil Castle|Crumbling Farum Azula|Subterranean Shunning-Grounds|Tutorial|Bossfight|Twinblade|Golden Shade|Ring Blade|Trio.*|2x.*)$/;
  const placeOf = i => { let b = null, d = 70; for (const j of LOCS) { if (L[j][0] !== L[i][0]) continue; const e = px(L[j][1], L[j][2], L[i][1], L[i][2]); if (e < d) { d = e; b = j; } } return b == null ? null : base(L[b][4]); };
  for (const s of steps.filter(J1)) for (const i of KEYS.flatMap(k => s[k] || [])) { if (!baseBoss(i)) continue; const b = over.get(i), n = b ? stageIx(b.stage) : stageOfChapter.get(chapterOf(s)), st = STG.stages[n]; bossStage.set(i, n);
    if (b) { bossWhy.set(i, b.quote ? { page: 'Game Progress Route, "' + st.heading + '"', line: sentencesOf(st.section.lines.find(x => qn(x).includes(qn(b.quote)))).find(x => qn(x).includes(qn(b.quote).slice(0, 40))) || b.quote, ...(b.note ? { note: b.note } : {}) } : { source: b.source }); continue; }
    const names = [base(L[i][4]), placeOf(i), hintOf(i)].filter(x => x && x.length > 5 && !GENERIC.test(x)); let hit = null;
    for (const nm of names) { for (const l of st.section.lines) { const x = sentencesOf(l).find(x => qn(x).toLowerCase().includes(qn(nm).toLowerCase())); if (x) { hit = x; break; } } if (hit) break; }
    bossWhy.set(i, hit ? { page: 'Game Progress Route, "' + st.heading + '"', line: hit } : { source: 'region of its location: the sheet\'s chapter "' + chapterOf(s) + '" belongs to the page\'s "' + st.name + '"' }); }
  // --- the opening: the Tree Sentinel is fought right after the Church of Elleh
  { const ts = byId('rm:w5-1'), elleh = byId('rm:w2-6'); if (!ts || !elleh || steps.indexOf(ts) !== steps.indexOf(elleh) + 1) throw Error('the Tree Sentinel does not follow the Church of Elleh');
    ts.hand = true; ts.advice = TREE_SENTINEL; ts.tips = [{ title: 'Boss order', text: [TREE_SENTINEL] }]; ts.text = ts.text.map(p => p.replace(/^Travel to The First Step and kill/, 'From the Church of Elleh go back towards The First Step and kill')); }
  // --- the Hold's steps read as visits of their own (the sheet wrote them as part of its tour)
  { const p = byId('rm:w2-52'); p.text = p.text.map(x => x.replace(/^Rest at the Bestial Sanctum grace and accept Melina's invitation to Roundtable Hold\. \(This earns an achievement\.\)$/, "Accept Melina's invitation to Roundtable Hold at a grace. (This earns an achievement.)")); p.title = 'Roundtable Hold · Prayer';
    const g = byId('rm:w2-48'); g.text = g.text.filter(x => !/^Optional: Talk to Melina at the grace|^Follow the river outside the church|^Use the sending gate hidden in a bush/.test(x)); g.text.unshift('Rest at the Bestial Sanctum grace.');
    const r = byId('rm:w3-88'); r.title = 'Roundtable Hold · Roderika and Hewg';
    // the matcher took a namesake's map line for two of the Hold's visits (Iji at Ranni's Rise, Fia's later place): the lines are not about the Hold
    { const d = byId('rm:w2-55'); d.title = 'Roundtable Hold · D, Diallos and Hewg'; d.text = d.text.filter(x => !/^Smithing Master Iji:/.test(x));
      const fia = byId('rm:w2-56'); fia.title = 'Roundtable Hold · Talk to Fia'; fia.text = fia.text.filter(x => !/^Fia \(Second Location\):/.test(x));
      byId('rm:w2-58').title = 'Roundtable Hold · What Do You Want?'; } for (const id of ['rm:w2-52', 'rm:w2-55', 'rm:w2-56', 'rm:w2-58', 'rm:w3-88']) byId(id).hand = true;
    byId('rm:w23-40').text.unshift('With both halves of the Dectus Medallion ride the Grand Lift of Dectus up to the Altus Plateau and follow the road to the Altus Highway Junction. No boss stands in the way; everything else up here waits for its own chapter.');
    byId('rm:w3-90').text.unshift('The Grand Lift of Dectus needs both halves of the medallion. The left half is the one from Fort Haight; the right half lies here. With both, ride the lift up for the Amber Starlight: no boss stands in the way.');
    const k = byId('rm:w15-54'); if (!k || !/Dung Eater Puppet and Magic Scorpion Charm/.test(k.advice || '')) throw Error('the route note of rm:w15-54 changed'); k.advice = k.advice.replace('until you own the Dung Eater Puppet and Magic Scorpion Charm', 'until you own the Magic Scorpion Charm. The Dung Eater Puppet needs a trip out of the boss order: see the stop "Before the Fingerslayer Blade"'); }
  // --- the Dung Eater Puppet. raw/npc/seluvis.html: "After giving the Fingerslayer Blade to Ranni, Seluvis can then be found at Seluvis's Rise, dead; thus ending his questline."
  // The page ("Liurnia of the Lakes West", second visit): "If you want to do Seluvis' questline, Or if you want to give his potion to Dung Eater, you should hold off on
  // delivering the Fingerslayer Blade until this is completed." and ("Liurnia of the Lakes West"): "Dung Eater can only be given the potion when you've progressed his quest to
  // just before the end." The Dung Eater sits in Leyndell, four stages later. Boss order wins: the stops stay with Leyndell, the blade's stop says what closes, a stop in front of it says how to keep it.
  { const blade = byId('rm:w23-45'), potion = byId('rm:w15-63'), puppet = byId('rm:w15-64'); if (!blade || !potion || !puppet) throw Error('the Dung Eater Puppet steps are gone');
    const CLOSED = "Only while Seluvis lives: he is found dead once you have finished giving Ranni the Fingerslayer Blade, and the Dung Eater is in Leyndell, which the boss order reaches long after that. See the stop \"Before the Fingerslayer Blade\".";
    potion.miss = [potion.miss, 'Seluvis\'s Potion for the Dung Eater: ' + CLOSED].filter(Boolean).join(' '); puppet.miss = [puppet.miss, 'Dung Eater Puppet: ' + CLOSED].filter(Boolean).join(' ');
    puppet.text = puppet.text.filter(x => !/Do not give Ranni the blade yet/.test(x)).map(x => x.replace(/\s*Do not give Ranni the blade yet\.?/, ''));
    steps.splice(steps.indexOf(blade), 0, { id: 'warn:dung-eater-puppet', game: 'base', region: blade.region, title: 'Before the Fingerslayer Blade · Dung Eater Puppet', map: blade.map, x: blade.x, y: blade.y, miss: null, boss: false, m: [], n: [], imgs: [], place: null, hand: true,
      advice: 'Out-of-order trip or another journey: handing Ranni the Fingerslayer Blade closes the Dung Eater Puppet.',
      text: ['Giving Ranni the Fingerslayer Blade ends Seluvis: he is found dead in his rise. The Magic Scorpion Charm (the stop before this one) must be yours by now. The Dung Eater Puppet needs him alive too, and his potion given to the Dung Eater, who waits in the sewers of Leyndell. In the boss order of this route Leyndell comes after the Altus Plateau, Dragonbarrow and Mt. Gelmir.',
        'To get the puppet in this journey you have to leave the order once. Either go to Leyndell now: reach the Altus Plateau, hold two Great Runes, defeat the Draconic Tree Sentinel in front of the capital, then do the stops "Free the Dung Eater" to "Dung Eater Puppet" (they stand with Leyndell in this route) and come back. Or keep the blade and do everything of Ranni\'s behind it (Nokstella, the Lake of Rot, Astel, the Moonlight Altar) after Leyndell.',
        'If you would rather keep the order, hand over the blade and go on. The stops for the potion and the puppet are then closed for this journey; the Nepheli Loux Puppet of Journey 2 uses the same single potion, so the Dung Eater Puppet would take a third journey.'] }); }
}
{ const runs = []; for (const s of steps) { if (s.game !== 'base' || s.journey) continue; const l = chapterOf(s), r = runs.at(-1); if (r && r.name === l && steps.indexOf(s) === steps.indexOf(r.steps.at(-1)) + 1) r.steps.push(s); else runs.push({ name: l, steps: [s] }); }
  const seen = {}; for (const r of runs) { const n = seen[r.name] = (seen[r.name] || 0) + 1; if (!SKIP.test(r.name)) PILOT.push({ name: r.name + (n > 1 ? ' (' + n + ')' : ''), game: 'base', region: r.name, steps: r.steps, key: r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + (n > 1 ? n : '') }); } }

for (const P of PILOT) {
  const stop = P.until ? steps.findIndex(s => s.id === P.until) : -1;
  const mine = s => P.steps ? P.steps.includes(s) : !s.journey && s.game === 'dlc' && P.sheet.test(s.region) && !(P.keep || []).includes(s.id) && (stop < 0 || steps.indexOf(s) < stop);
  const regionOf = f => P.region || chapterOf(f), GAME = P.game || 'dlc';
  // steps ordered or rewritten by hand (journey.cjs) stay whole; the others give their things to the wiki's stops
  // In the base game so do the steps that carry a route note (they are the points where something closes), and the
  // boss a chapter ends with stays its end.
  const whole = steps.filter(mine), endBoss = P.steps && whole.at(-1).boss ? whole.at(-1) : null;
  const hand = whole.filter(s => s.hand || P.steps && (s.advice || s === endBoss)), pool = whole.filter(s => !hand.includes(s)), first = steps.findIndex(mine);
  if (!pool.length) { report.push(P.name + ': nothing to rebuild'); continue; }
  const from = new Map();   // marker -> [the sheet's step, which list it was in]
  for (const s of pool) for (const k of KEYS) for (const i of s[k] || []) from.set(i, [s, k]);

  // something to do: an objective, or a person the sheet has you talk to (people are not ticked; the stop keeps the sheet's lines)
  const keyOf = i => from.get(i)[1], talk = i => L[i][3] === 'NPCs' && keyOf(i) === 'm' && /^rm:/.test(from.get(i)[0].id), goal = i => kindOf(i) === 'g' || talk(i);
  // the wiki's sections, cut into stops: one paragraph that names something = one activity
  const stops = [], opened = new Map();   // opened: what a dungeon's opening section held without naming it -> that section
  // what a dungeon's table of contents lists is a thing to do there, wherever the map puts it
  const POI = new Set(); { const names = new Set(FX.filter(f => f.game === GAME && f.toc).flatMap(f => f.toc.map(t => t.toLowerCase()))); for (const i of from.keys()) if (names.has(L[i][4].toLowerCase()) || /^(Bosses|Sites of Grace|NPCs)$/.test(L[i][3]) && names.has(base(L[i][4]).toLowerCase())) POI.add(i);
    for (const f of FX) if (f.game === GAME) for (const i of f.m) if (from.has(i)) POI.add(i); }   // and so is what any section's own links name
  for (const f of FX.filter(f => f.game === GAME && (!P.wiki || P.wiki.test(f.region)))) {
    let claim = [...f.m, ...f.n].filter(i => from.has(i));
    // the section that opens a legacy dungeon (infobox, table of contents, one paragraph about the place) is not where
    // the dungeon's things are: it keeps only what its own words name. The rest goes to the stop it lies at (below).
    if (f.intro) { const low = f.text.filter(p => !p.startsWith('## ')).join(' ').toLowerCase(), all = claim; claim = claim.filter(i => { const n = base(L[i][4]).toLowerCase(); return n.length > 5 && low.includes(n); }); for (const i of all) if (!claim.includes(i) && !opened.has(i)) opened.set(i, f); }
    if (!claim.length) { if (P.wiki) report.push(`wiki section without anything of this chapter, left out: ${f.title}`); continue; }
    const paras = f.text.filter(p => !p.startsWith('## ')), parts = paras.map(p => ({ text: [p], ids: [] })), low = paras.map(p => p.toLowerCase());
    const loose = [];
    for (const i of claim) { const n = base(L[i][4]).toLowerCase(); let at = f.m.includes(i) ? low.findIndex((p, k) => p.includes(n) && !parts[k].ids.some(j => base(L[j][4]).toLowerCase() === n)) : -1; if (at < 0 && f.m.includes(i)) at = low.findIndex(p => p.includes(n)); if (at < 0) loose.push(i); else parts[at].ids.push(i); }
    // paragraphs that name nothing to tick belong to the activity they lead up to (or, at the end, the one before)
    // in the base game a section can serve two chapters: a paragraph about another chapter's things is not shown here
    const others = P.steps ? f.m.filter(i => !from.has(i)).map(i => base(L[i][4]).toLowerCase()).filter(n => n.length > 5) : [];
    // nothing else is dropped: "core" remembers the paragraphs that name the stop's things, for folding long text in the app
    const acts = [], skipped = []; let lead = [];
    for (const p of parts) { if (!p.ids.length && others.some(n => p.text[0].toLowerCase().includes(n))) { skipped.push(nrm(p.text[0])); continue; } if (p.ids.some(i => kindOf(i) === 'g' || L[i][3] === 'NPCs' && from.get(i)[1] === 'm')) { acts.push({ text: [...lead, ...p.text], ids: p.ids, core: [...p.text] }); lead = []; } else { lead.push(...p.text); if (p.ids.length) (acts.at(-1) || (acts[0] = { text: [], ids: [], core: [] })).ids.push(...p.ids); } }
    if (!acts.length) acts.push({ text: [], ids: [], core: [] });
    acts.at(-1).text.push(...lead);
    // activities at one spot are one stop
    const spot = a => { const g = a.ids.filter(i => kindOf(i) === 'g'), l = g.length ? g : a.ids; return l.length ? [l.reduce((n, i) => n + L[i][1], 0) / l.length, l.reduce((n, i) => n + L[i][2], 0) / l.length] : [f.x, f.y]; };
    const merged = [];
    // ... as long as the stop stays small enough to read: a dungeon is walked paragraph by paragraph
    const size = a => a.ids.filter(i => goal(i) && !['sell', 'farm'].includes(keyOf(i))).length, len = a => a.text.join('').length;
    for (const a of acts) { const b = merged.at(-1); if (b && px(...spot(a), ...spot(b)) < radius * 0.6 && size(a) + size(b) <= CAP && len(a) + len(b) <= 1500) { b.text.push(...a.text); b.ids.push(...a.ids); b.core.push(...a.core); } else merged.push(a); }
    merged.forEach(a => a.att = []);   // what the text does not name and only lies nearby
    for (const i of loose) { const [x, y] = [L[i][1], L[i][2]], a = merged.reduce((a, b) => px(x, y, ...spot(a)) <= px(x, y, ...spot(b)) ? a : b); a.ids.push(i); a.att.push(i); }
    // the section's pictures: each goes to the stop that holds the paragraph it sits at on the wiki page (or the next
    // one, for a picture that opens a section); only if that is not known, to the stop that speaks of what the file is named after
    const words = n => n.toLowerCase().replace(/\.\w+$/, '').split(/[^a-z]+/).filter(w => w.length > 3 && !/^(elden|ring|wiki|guide|visualaid|shadow|erdtree|skip|place|location|walkthrough|sote|eldenring)$/.test(w));
    merged.forEach(a => a.imgs = []);
    const has = (a, t) => { const n = nrm(t); if (n.length < 20) return false; const k1 = n.slice(0, 50), k2 = n.slice(-50); return a.some(p => p.includes(k1) || p.includes(k2)); };
    const texts = merged.map(a => a.text.map(nrm));
    for (const im of f.imgs || []) { const at = (WALKAT[GAME] || {})[im];
      if (at) { let k = texts.findIndex(a => has(a, at.prev)); if (k < 0 && !has(skipped, at.prev)) k = texts.findIndex(a => has(a, at.next)); if (k >= 0) { merged[k].imgs.push(im); continue; } if (has(skipped, at.prev) || has(skipped, at.next)) continue; }
      const w = words(im); let best = merged[0], top = 1; for (const a of merged) { const hay = (a.text.join(' ') + ' ' + a.ids.map(i => L[i][4]).join(' ')).toLowerCase(), n = w.filter(x => hay.includes(x)).length; if (n > top) { top = n; best = a; } } best.imgs.push(im); }
    // the first picture is the one a reader sees large: a picture that sits at a paragraph naming the stop's own things
    // comes before one that sits at a paragraph of the way there or of a note on something else
    merged.forEach(a => { const core = a.core.map(nrm), tied = im => { const at = (WALKAT[GAME] || {})[im]; return at && (has(core, at.prev) || has(core, at.next)) ? 0 : 1; }; a.imgs = a.imgs.map((im, k) => [tied(im), k, im]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]); });
    merged.forEach((a, k) => stops.push({ f, k, of: merged.length, ...a, spot: spot(a) }));
  }

  if (!stops.length) { report.push(P.name + ': no wiki section speaks of this chapter, left as it is'); continue; }
  // a boss, invader or person the wiki lists on the side (no walkthrough text of its own) was placed by the map alone:
  // it follows the stop whose text names it (of several, the nearest on the map), so a dungeon's boss does not come
  // before its gate. Only ever later: an early mention ("the boss of this castle is ...") must not pull it forward.
  { const side = s => /(^|:)side:/.test(s.f.id), moved = [];
    for (const s of stops.filter(side)) { const names = s.ids.filter(goal).map(i => base(L[i][4]).toLowerCase()).filter(n => n.length > 5); if (!names.length) continue;
      const host = stops.filter(t => !side(t) && names.some(n => t.text.join(' ').toLowerCase().includes(n))).reduce((a, b) => !a || px(...b.spot, ...s.spot) <= px(...a.spot, ...s.spot) ? b : a, null);
      if (host && stops.indexOf(host) > stops.indexOf(s)) { stops.splice(stops.indexOf(s), 1); let at = stops.indexOf(host) + 1; while (moved.includes(stops[at])) at++; stops.splice(at, 0, s); moved.push(s); } }
    if (moved.length) report.push(`${P.name}: ${moved.length} side entries moved behind the stop that names them: ${moved.map(s => s.f.title).join(', ')}`); }
  const fxAt = f => FX.indexOf(f);
  const dist = (i, s) => Math.min(px(L[i][1], L[i][2], ...s.spot), ...s.ids.filter(j => L[j][0] === L[i][0]).map(j => px(L[i][1], L[i][2], L[j][1], L[j][2])));
  // a grace is rested at where the walk first reaches it: if an earlier stop, no further from it than a stop's reach,
  // says "... <name> site of grace", the grace is listed there and not at the later stop whose section it was filed under
  { let n = 0; const which = [], BOSSN = L.filter(a => a[3] === 'Bosses').map(a => base(a[4]).toLowerCase()).filter(n => n.length > 5); const graceName = i => base(L[i][4]).replace(/\s*Site of Grace$/i, '').replace(/\.$/, '').toLowerCase();
    stops.forEach((t, b) => { for (const i of [...t.ids]) { if (L[i][3] !== 'Sites of Grace') continue; const g = graceName(i); if (g.length < 8 || BOSSN.some(n => n.startsWith(g) || g.startsWith(n))) continue;   // a boss's own grace appears with the boss
      const e = stops.slice(0, b).find(e => !/(^|:)side:/.test(e.f.id) && e.f.map === MK.maps[L[i][0]] && px(L[i][1], L[i][2], ...e.spot) <= radius && reachesGrace(e.text.join(' '), g));
      if (!e) continue; t.ids = t.ids.filter(j => j !== i); if (t.att) t.att = t.att.filter(j => j !== i); e.ids.push(i); n++; which.push(L[i][4] + ' (' + t.f.title + ' -> ' + e.f.title + ')'); } });
    if (n) report.push(P.name + ': ' + n + ' graces listed at the earlier stop that speaks of them: ' + which.join('; ')); }
  // what the wiki sections did not claim: the nearest stop if it is really close, otherwise the sheet's own step stays
  const taken = new Set(stops.flatMap(s => s.ids)), left = new Map();
  // what a dungeon's opening section held without naming it goes to the stop whose own words name it (of several, the
  // nearest): the Stormveil Main Gate grace belongs to "The Castle's Entrance", which says so, not to a stop ten rooms on
  for (const i of opened.keys()) { if (taken.has(i) || !goal(i)) continue; const n = base(L[i][4]).toLowerCase(); if (n.length <= 5) continue;
    const host = stops.filter(t => !/(^|:)side:/.test(t.f.id) && !t.f.intro && MK.maps[L[i][0]] === t.f.map && t.text.join(' ').toLowerCase().includes(n)).reduce((a, b) => !a || dist(i, b) < dist(i, a) ? b : a, null);
    if (host && dist(i, host) <= 2 * REACH) { host.ids.push(i); taken.add(i); } }
  for (const [i, [s]] of from) { if (taken.has(i)) continue;
    const near = stops.filter(t => MK.maps[L[i][0]] === t.f.map).reduce((a, b) => !a || dist(i, b) < dist(i, a) ? b : a, null);
    if (near && dist(i, near) <= REACH) { near.ids.push(i); near.att.push(i); taken.add(i); }
    // far from every stop, but the dungeon's opening section held it: it stays with that opening (a stop of its own behind it), as the wiki has it
    else if (opened.has(i) && goal(i)) { const f = opened.get(i); let o = stops.find(t => t.f === f);
      if (!o) { o = { f, k: 0, of: 1, text: f.text.filter(p => !p.startsWith('## ')), ids: [], core: [], att: [], imgs: [], spot: [f.x, f.y] }; let at = stops.findIndex(t => !/(^|:)side:/.test(t.f.id) && fxAt(t.f) > fxAt(f)); if (at < 0) at = stops.length; stops.splice(at, 0, o); }
      o.ids.push(i); o.att.push(i); taken.add(i); }
    else { if (!left.has(s)) left.set(s, []); left.get(s).push(i); } }

  // build the steps. A stop holds what lies within reach of its main thing; what the same paragraph names further
  // away becomes a stop of its own right behind it, with the sheet's line for it.
  const out = [], title1 = s => /[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(The|Of|And|To|A)\b/g, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase());
  const pick = l => l.find(i => L[i][3] === 'Bosses' && keyOf(i) === 'm') ?? l.find(i => keyOf(i) === 'm' && L[i][3] !== 'Sites of Grace') ?? l.find(i => !['sell', 'farm'].includes(keyOf(i)) && L[i][3] !== 'Sites of Grace') ?? l[0];
  const d2 = (i, j) => L[i][0] === L[j][0] ? px(L[i][1], L[i][2], L[j][1], L[j][2]) : Infinity;
  function make(st, ids, lead, text, sub) {
    const own = ids.filter(i => goal(i) && !['sell', 'farm'].includes(keyOf(i)));
    const names = [...new Set([...own.filter(i => L[i][3] === 'Bosses'), ...own.filter(i => L[i][3] !== 'Bosses' && L[i][3] !== 'Sites of Grace')].map(i => (L[i][3] === 'Bosses' ? 'Boss: ' : L[i][3] === 'NPCs' ? 'Talk to ' : '') + base(L[i][4])))];
    const place = i => { const m = L[i][4].match(/\s+-\s+(.*)$/) || L[i][4].match(/\(([^)]*)\)\s*$/); return m ? m[1] : null; };
    const one = names.length === 1 && own.filter(i => L[i][3] !== 'Sites of Grace').length === 1 ? own.find(i => L[i][3] !== 'Sites of Grace') : null;
    // the title says where you go first, then what for: the named location on the map at this spot, else the grace
    // of the stop, else the wiki's heading
    const said = nrm(st.f.title + ' ' + st.f.text.join(' '));   // a location only if the wiki speaks of it here: maps lie on top of each other
    const loc = LOCS.filter(i => L[i][0] === L[lead][0] && d2(i, lead) <= radius && said.includes(nrm(base(L[i][4])))).reduce((a, b) => a == null || d2(b, lead) < d2(a, lead) ? b : a, null);
    const grace = own.find(i => L[i][3] === 'Sites of Grace');
    const where = loc != null ? base(L[loc][4]) : grace != null ? base(L[grace][4]) : title1(st.f.title);
    // a stop with nothing but things an enemy drops or a merchant sells says so
    const trade = names.length ? [] : ids.filter(i => goal(i) && ['sell', 'farm'].includes(keyOf(i)));
    const what = names.length ? names[0] + (names.length > 1 ? ' +' + (names.length - 1) : '') : trade.length ? (keyOf(trade[0]) === 'farm' ? 'Farm: ' : 'Buy: ') + base(L[trade[0]][4]) + (trade.length > 1 ? ' +' + (trade.length - 1) : '') : null;
    // a long heading that is a sentence, not a place ("Patches, a Crystal Tear, a Church, and More Items!") stays in the line below the title
    const named = what ? (nrm(what).includes(nrm(where)) || loc == null && grace == null && where.length > 32 ? what : where + ' · ' + what) : own.length ? base(L[own[0]][4]) : ids.length ? base(L[ids[0]][4]) : null;
    const src = [...new Set(ids.map(i => from.get(i)[0]))].filter(s => /^rm:|^altar:/.test(s.id));
    const whole = !sub && st.of === 1;
    // The wiki's heading titles a stop only where it is about this stop. It is not when the stop shows the sheet's lines
    // because the section has no text for it, or when the heading names a place the stop is not at (one section can
    // serve two chapters). Then the stop is named like the others: its grace or place, and what it is for.
    const headN = nrm(st.f.title);
    const headLocs = LOCS.filter(i => { const n = nrm(base(L[i][4])); return n.length > 7 && nrm(st.f.title).includes(n); });
    const farFrom = r => headLocs.length > 0 && !headLocs.some(i => L[i][0] === L[lead][0] && d2(i, lead) <= r), headFar = farFrom(2 * radius), headAway = farFrom(600), sideSec = /(^|:)side:/.test(st.f.id);
    const plain = what ? (loc != null || grace != null) && !nrm(what).includes(nrm(where)) ? where + ' · ' + what : what : own.length ? base(L[own[0]][4]) : null;
    // nothing the section says names what the stop holds (it only lies there) and the heading names no place either
    const unnamed = own.length > 0 && own.every(i => (st.att || []).includes(i)) && !st.core.length && !headLocs.length && !L.some((a, i) => a[0] === L[lead][0] && d2(i, lead) <= 300 && (n => n.length > 7 && (headN.includes(n) || n.includes(headN)))(nrm(base(a[4]))));
    let ttl = !named ? title1(st.f.title) : whole ? (!sideSec && (headFar || !text.length || unnamed) && plain ? plain : title1(st.f.title)) : loc == null && grace == null && headAway && plain ? plain : named;   // inside a large place a stop further in still carries the place's name
    if (out.length && out.at(-1).title === ttl && named && named !== ttl && !headFar) ttl = named;   // two stops in a row do not share a title
    else if (out.length && out.at(-1).title === ttl && plain && plain !== ttl) ttl = plain;
    const s = { id: 'fx:' + (P.steps ? P.key + '/' + st.f.id.replace(/^base:/, '') : st.f.id.replace(/^dlc:/, '').replace(/:shadow:\d+$/, '')) + (sub ? ':' + sub : st.of > 1 ? ':' + (st.k + 1) : ''), game: GAME, region: regionOf(st.f), area: title1(st.f.title),
      title: ttl, map: MK.maps[L[lead][0]], x: L[lead][1], y: L[lead][2], text, miss: [...new Set(src.map(s => s.miss).filter(Boolean))].join(' ') || null,
      boss: own.some(i => L[i][3] === 'Bosses'), m: [], n: [], imgs: sub ? [] : st.imgs || [], place: !sub && st.k === 0 ? st.f.place : null, card: lead };
    for (const i of ids) { const k = keyOf(i); if (k === 'sell' || k === 'farm') (s[k] ??= []).push(i); else (goal(i) && (k === 'm' || st.f.m.includes(i) || POI.has(i) || SHEETM.has(i) || L[i][3] === 'Sites of Grace' && d2(i, lead) <= 40) ? s.m : s.n).push(i); }   // the sheet's own things and the grace at the very spot are "here", not "nearby"
    if (!s.m.length && s.n.some(goal)) { const g = pick(s.n.filter(goal)); s.m = [g]; s.n = s.n.filter(i => i !== g); }
    if (s.n.includes(lead) && goal(lead)) { s.n = s.n.filter(i => i !== lead); s.m.unshift(lead); }   // what the stop is named after is its own thing
    if (!s.m.includes(s.card)) { if (s.m.length) s.card = s.m[0]; else delete s.card; }
    // long wiki text: the paragraphs that name this stop's things show, with what fits around them; "show" = [from, to)
    if (text.length && text === st.text && text.join('').length > FOLD) { const len = p => p.length; let a = text.findIndex(p => st.core.includes(p)), b = text.findLastIndex(p => st.core.includes(p)); if (a < 0) a = b = 0;
      let room = SHOW - text.slice(a, b + 1).reduce((n, p) => n + len(p), 0);
      while (a > 0 && room >= len(text[a - 1])) room -= len(text[--a]); while (b < text.length - 1 && room >= len(text[b + 1])) room -= len(text[++b]);
      if (a > 0 || b < text.length - 1) s.show = [a, b + 1]; }
    // the sheet's own lines for these things: how exactly to get them
    const tips = src.filter(x => x.text.length).map(x => ({ title: x.title, text: x.text }));
    if (!s.text.length && tips.length) { const want = own.map(i => base(L[i][4]).toLowerCase()); s.text = [...new Set(tips.flatMap(x => x.text).filter(p => want.some(n => p.toLowerCase().includes(n))))].slice(0, 6); }
    if (tips.length) s.tips = tips;
    if (!s.text.length) s.text = ids.filter(i => goal(i) && L[i][5]).map(i => base(L[i][4]) + ': ' + L[i][5]);
    // still nothing (a grace the map has no line for): the sentences of the wiki walkthrough that name it, its own section first
    if (!s.text.length) { const want = own.map(i => base(L[i][4]).toLowerCase()).filter(n => n.length > 5), hit = [];
      for (const g of [st.f, ...FX.filter(x => x.game === GAME && x !== st.f)]) { for (const p of g.text) { if (p.startsWith('## ')) continue; const ss = sentences(p).filter(t => want.some(n => t.toLowerCase().includes(n))); if (ss.length) hit.push(ss.join(' ')); } if (hit.length) break; }
      s.text = hit.slice(0, 2); }
    s.was = [...new Set(ids.map(i => from.get(i)[0].id))];   // for saved progress: the steps this stop replaces
    const adv = [...new Set(src.map(x => x.advice).filter(Boolean))]; if (adv.length) s.advice = adv.join(' ');
    const links = src.flatMap(x => x.links || []); if (links.length) s.links = links;
    out.push(s); return s;
  }
  let split = 0; const lost = [];
  for (const st of stops) {
    const goals = st.ids.filter(goal), rest = st.ids.filter(i => !goal(i));
    if (!goals.length) { for (const i of rest) lost.push(i); report.push('wiki paragraph with materials only, kept as map references: ' + st.f.title); continue; }
    // a stop that grew too large: what the wiki text does not name goes back to the sheet's steps, one stop each, in
    // the sheet's order, right behind this one
    const own = goals.filter(i => !['sell', 'farm'].includes(keyOf(i)));   // what is bought or farmed here does not make a stop large
    const extra = own.length > CAP ? own.filter(i => st.att.includes(i)) : [], main = goals.filter(i => !extra.includes(i));
    const sets = main.length ? [main] : [];
    for (const s of pool) { const g = extra.filter(i => from.get(i)[0] === s); if (g.length) sets.push(g); }
    if (extra.length) split++;
    // groups of things that lie together, the one with the stop's main thing first
    const groups = [];
    sets.forEach((set, n) => { const lead = pick(set), gs = [[lead]];
      for (const i of set) { if (i === lead) continue; const g = gs.find(g => d2(i, g[0]) <= radius); if (g) g.push(i); else gs.push([i]); }
      gs.forEach((g, k) => { const head = pick(g); if (head !== g[0]) { g.splice(g.indexOf(head), 1); g.unshift(head); } groups.push({ g, first: !n && !k }); }); });
    for (const i of rest) { const g = groups.reduce((a, b) => d2(i, b.g[0]) < d2(i, a.g[0]) ? b : a); if (d2(i, g.g[0]) <= radius) g.g.push(i); else lost.push(i); }
    for (const { g, first } of groups) { const head = g[0];
      const fit = g.filter(i => d2(i, head) <= radius), over = g.filter(i => !fit.includes(i));
      make(st, fit, head, first ? st.text : [], first ? null : L[head].slice(0, 5).join('|'));
      for (const i of over) if (goal(i)) make(st, [i], i, [], L[i].slice(0, 5).join('|')); else lost.push(i); }
  }
  // a material too far from the stop that spoke of it is still listed at another stop of the chapter it lies at
  for (const i of lost) { const t = out.filter(t => t.map === MK.maps[L[i][0]]).reduce((a, b) => !a || px(L[i][1], L[i][2], b.x, b.y) < px(L[i][1], L[i][2], a.x, a.y) ? b : a, null); if (t && MK.cats[L[i][3]].kind !== 'p' && px(L[i][1], L[i][2], t.x, t.y) <= radius) { const k = keyOf(i); (k === 'sell' || k === 'farm' ? t[k] ??= [] : t.n).push(i); } else refs.push(i); }
  // the sheet's steps that keep something: after the stop nearest to them, in the sheet's order
  const tail = new Map();
  for (const [s, ids] of left) {
    for (const k of KEYS) if (s[k]) s[k] = s[k].filter(i => ids.includes(i));
    if (!s.m.length && s.n.some(i => kindOf(i) === 'g')) { const g = s.n.find(i => kindOf(i) === 'g'); s.m = [g]; s.n = s.n.filter(i => i !== g); }
    if (!s.m.includes(s.card)) { if (s.m.length) s.card = s.m[0]; else delete s.card; }
    const host = out.filter(t => t.map === s.map).reduce((a, b) => !a || px(s.x, s.y, b.x, b.y) < px(s.x, s.y, a.x, a.y) ? b : a, null) || out.at(-1);
    s.region = host.region; if (!tail.has(host)) tail.set(host, []); tail.get(host).push(s);
    report.push(`kept from the sheet (no wiki stop within ${REACH} px): ${s.title} [${ids.map(i => L[i][4]).join(', ')}] -> after "${host.title}"`);
  }
  for (const id of P.keep || []) { const s = steps.find(s => s.id === id); if (s && out.length) s.region = out[0].region; }
  // a step kept whole follows the stop that took the things of the sheet step before it
  const home = new Map(); out.forEach(s => KEYS.forEach(k => (s[k] || []).forEach(i => home.set(i, s)))); const head = [];
  for (const h of hand) { let host = null; if (h === endBoss) continue;
    for (let k = whole.indexOf(h) - 1; k >= 0 && !host; k--) { const p = whole[k]; if (p.hand) continue; const n = new Map(); for (const [i, [s]] of from) if (s === p && home.has(i)) n.set(home.get(i), (n.get(home.get(i)) || 0) + 1); host = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || null; }
    if (!P.steps) h.region = (host || out[0]).region; if (!host) head.push(h); else { if (!tail.has(host)) tail.set(host, []); tail.get(host).push(h); } }
  const chapter = [...head]; for (const s of out) { chapter.push(s); chapter.push(...(tail.get(s) || [])); }
  if (endBoss) chapter.push(endBoss);
  // put it in place of the sheet's chapters; the chapter the wiki walks in between moves with it
  const gone = new Set(whole); let rest = steps.filter(s => !gone.has(s));
  if (P.between) { const mid = rest.filter(s => !s.journey && P.between.sheet.test(s.region)); rest = rest.filter(s => !mid.includes(s)); const at = chapter.findLastIndex(s => s.region === P.between.after); chapter.splice(at + 1, 0, ...mid); }
  const at = rest.indexOf(steps.slice(0, first).reverse().find(s => rest.includes(s))) + 1;
  steps.length = 0; steps.push(...rest.slice(0, at), ...chapter, ...rest.slice(at));
  report.unshift(`${P.name}: ${whole.length} sheet steps -> ${out.length} wiki-led stops + ${left.size} kept sheet steps + ${hand.length} hand-placed${split ? `, ${split} oversized stops split` : ''}; ${from.size} things, ${[...from.keys()].filter(i => kindOf(i) === 'g').length} objectives`);
}

// the same for a grace a step kept from the sheet holds (the Stagefront grace sat in the Dancing Lion's step, five stops
// after the stop that climbs to it)
{ let n = 0; const BOSSN = L.filter(a => a[3] === 'Bosses').map(a => base(a[4]).toLowerCase()).filter(x => x.length > 5);
  for (const s of [...steps]) { if (s.journey) continue; const k = steps.indexOf(s);
    for (const key of ['m', 'n']) for (const i of [...s[key]]) { if (L[i][3] !== 'Sites of Grace' || (key === 'm' && s.m[0] === i)) continue; const g = base(L[i][4]).replace(/\s*Site of Grace$/i, '').replace(/\.$/, '').toLowerCase(); if (g.length < 8 || BOSSN.some(x => x.startsWith(g) || g.startsWith(x))) continue;
      const e = steps.slice(Math.max(0, k - 12), k).find(e => !e.journey && chapterOf(e) === chapterOf(s) && e.map === MK.maps[L[i][0]] && px(L[i][1], L[i][2], e.x, e.y) <= radius && reachesGrace(e.text.join(' '), g)); if (!e) continue;
      s[key] = s[key].filter(j => j !== i); e.m.push(i); if (s.card === i) { if (s.m.length) s.card = s.m[0]; else delete s.card; } n++; } }
  report.push(n + ' graces listed late (in a step kept from the sheet, or after the stops were split) moved to the earlier stop that reaches them'); }

// ---------- there and straight back ----------
// A rebuilt stop that lies far from the stops before and after it, while those two are next to each other, was put
// there by the order of the wiki's paragraphs. It moves behind the later stop of its chapter it lies next to (within
// 150 px). Only ever later, so nothing comes before what leads to it; the gates below are applied after this.
const thereAndBack = () => { let n = 0; const far = (a, b) => a.map !== b.map ? Infinity : px(a.x, a.y, b.x, b.y);
  for (let pass = 0; pass < 3; pass++) for (let k = 1; k < steps.length - 1; k++) { const a = steps[k - 1], b = steps[k], c = steps[k + 1];
    if (b.journey || a.journey || c.journey || !/^fx:/.test(b.id) || b.advice || b.hand || chapterOf(a) !== chapterOf(c) || chapterOf(a) !== chapterOf(b)) continue;
    if (!(far(a, b) > 250 && far(b, c) > 250 && far(a, c) < 100)) continue;
    let best = null; for (let j = k + 2; j < steps.length && chapterOf(steps[j]) === chapterOf(b) && !steps[j].journey; j++) { const d = far(steps[j], b); if (d <= 150 && (!best || d < best[0])) best = [d, j]; }
    if (!best) continue; const host = steps[best[1]]; steps.splice(k, 1); steps.splice(steps.indexOf(host) + 1, 0, b); n++; k--; }
  return n; };
report.push(thereAndBack() + ' stops that lay far between two neighbouring stops moved behind the later stop they lie next to');

// ---------- 2b. nothing comes before what opens the way to it ----------
// Two tables say what must come first. data/gates-auto.json (tools/reconcile.mjs): every "after defeating <boss>" and
// "dropped by <boss>" the wiki states for a thing. data/gates.json (kept by hand, each row with its wiki sentence):
// keys, doors and quest states. Where the route had a thing before its gate, the thing moves behind the gate: into the
// first later stop it lies at, otherwise into a stop of its own right behind the gate.
// Read from a page (not the thing's own map line) or a boss name there are several of: only when a few stops apart
// in the route and within 300 px on the map (a "Grafted Scion" elsewhere is another one).
{ let moved = 0; const holds = (s, i) => KEYS.find(k => (s[k] || []).includes(i)), stepOf = i => steps.find(s => holds(s, i));
  // a stop named after the thing that moves away is named after what it still holds
  const nameOf = j => (L[j][3] === 'Bosses' ? 'Boss: ' : L[j][3] === 'NPCs' ? 'Talk to ' : '') + base(L[j][4]);
  const retitle = (s, i) => { if (!/^fx:/.test(s.id)) return; const n = nameOf(i), at = s.title.lastIndexOf(n); if (at < 0 || !/^( \+\d+)?$/.test(s.title.slice(at + n.length)) || /(Farm|Buy): $/.test(s.title.slice(0, at))) return;
    const own = s.m.filter(j => kindOf(j) === 'g' || L[j][3] === 'NPCs'), names = [...new Set([...own.filter(j => L[j][3] === 'Bosses'), ...own.filter(j => L[j][3] !== 'Bosses' && L[j][3] !== 'Sites of Grace')].map(nameOf))];
    const head = s.title.slice(0, at).replace(/ · $/, ''), what = names.length ? names[0] + (names.length > 1 ? ' +' + (names.length - 1) : '') : null;
    const t = what ? (head && !what.includes(head) ? head + ' · ' + what : what) : head || (own.length ? base(L[own[0]][4]) : s.area); if (t && t !== s.title) { s.title = t; s.boss = own.some(j => L[j][3] === 'Bosses'); } };
  const titled = (t, cat) => L.flatMap((a, i) => (a[4] === t || base(a[4]) === t) && (!cat || a[3] === cat) ? [i] : []);
  const rows = [];
  if (fs.existsSync('data/gates-auto.json')) for (const g of read('data/gates-auto.json')) if (!/\bor\b/.test(g.source)) { const a = L[g.marker], b = L[g.afterMarker], far = g.certain && g.own;
    if (far || a[0] === b[0] && px(a[1], a[2], b[1], b[2]) <= 300) rows.push({ i: g.marker, gate: [g.afterMarker], far }); }
  if (fs.existsSync('data/gates.json')) for (const g of read('data/gates.json').gates) { if (!g.thing || !g.sure) continue;
    const gate = [g.after].flat().map(t => titled(t, g.afterCat).find(stepOf)).filter(i => i != null); if (gate.length) for (const i of titled(g.thing, g.cat)) rows.push({ i, gate, far: true }); }
  for (let pass = 0, again = true; again && pass < 6; pass++) { again = false;
    for (const g of rows) { const s = stepOf(g.i); if (!s || s.journey) continue;
      const b = g.gate.map(stepOf).filter(Boolean).reduce((a, c) => !a || steps.indexOf(c) > steps.indexOf(a) ? c : a, null); if (!b || b.journey || s.game !== b.game) continue;
      const si = steps.indexOf(s), bi = steps.indexOf(b); if (si >= bi || bi - si > 40 && !g.far) continue;
      const i = g.i, key = holds(s, i); s[key] = s[key].filter(j => j !== i);
      retitle(s, i);
      if (!s.m.length && s.n.some(j => kindOf(j) === 'g')) { const h = s.n.find(j => kindOf(j) === 'g'); s.m = [h]; s.n = s.n.filter(j => j !== h); }
      if (s.card === i) { if (s.m.length) s.card = s.m[0]; else delete s.card; }
      const bare = !KEYS.some(k => (s[k] || []).some(j => kindOf(j) === 'g' || L[j][3] === 'NPCs' && k === 'm')), empty = bare && /^fx:/.test(s.id), sheetGone = bare && !empty && !s.advice && !s.hand && !s.journey && /^rm:/.test(s.id);
      const host = steps.slice(bi).find(t => !t.journey && t.game === s.game && t.map === MK.maps[L[i][0]] && px(L[i][1], L[i][2], t.x, t.y) <= radius);
      if (host) { (host[key] ??= []).push(i);   // an objective stays an objective at the stop it moves to
        if (empty || sheetGone) host.was = [...new Set([...(host.was || [host.id]), ...(s.was || [s.id])])]; if (sheetGone && s.text.length) (host.tips ??= []).push({ title: s.title, text: s.text }); }
      else { let at = bi + 1; while (steps[at] && steps[at].after === b.id) at++;
        steps.splice(at, 0, { id: 'after:' + L[i].slice(0, 5).join('|'), game: b.game, region: b.region, area: b.area, title: (L[i][3] === 'NPCs' ? 'Talk to ' : '') + base(L[i][4]), map: MK.maps[L[i][0]], x: L[i][1], y: L[i][2], text: sheetGone && s.text.length ? s.text : L[i][5] ? [L[i][5]] : [], miss: null, boss: L[i][3] === 'Bosses', m: [i], n: [], imgs: sheetGone ? s.imgs || [] : [], place: null, card: i, was: s.was || [s.id], after: b.id, ...(sheetGone && s.links ? { links: s.links } : {}) }); }
      if (empty || sheetGone) { for (const k of KEYS) for (const j of s[k] || []) refs.push(j); steps.splice(steps.indexOf(s), 1); }
      moved++; again = true; } }
  for (const s of steps) delete s.after;
  report.push(`${moved} things moved behind the boss, key or quest step the wiki says they come after`);
  // ---------- graces settled by hand (data/grace-moves.json) ----------
  // Every grace the route listed later than an earlier stop within a stop's reach of it was read one by one against
  // the saved text (listing every such grace early by rule put nine of 23 on another floor or before their boss).
  // A "move" row lists the grace at the stop it names. A stop that is left without an objective, a person or a
  // "Farm:"/"Buy:" purpose is folded into the stop that took its grace: its id goes to "was", its text stays as a
  // note there (paragraphs another stop says anyway are not repeated), its other things follow if they lie within
  // reach. A stop kept by hand is never dropped.
  if (fs.existsSync('data/grace-moves.json')) { let n = 0, gone = 0; const left = new Map(), took = new Set();
    for (const r of read('data/grace-moves.json').rows) { if (r.decision !== 'move') continue; const i = r.marker;
      if (!L[i] || L[i][3] !== (r.cat || 'Sites of Grace') || L[i][4] !== r.grace) throw Error('data/grace-moves.json: marker ' + i + ' is not the grace "' + r.grace + '"');
      const e = steps.find(t => !t.journey && t.id === r.to) || steps.find(t => !t.journey && (t.was || []).includes(r.to)); if (!e) throw Error('data/grace-moves.json: no step ' + r.to + ' (for ' + r.grace + ')');
      if (e.map !== MK.maps[L[i][0]] || px(L[i][1], L[i][2], e.x, e.y) > radius) throw Error('data/grace-moves.json: ' + r.grace + ' is out of reach of "' + e.title + '"');
      const s = steps.find(t => !t.journey && holds(t, i)); took.add(e); if (s === e) continue;
      if (s) { const key = holds(s, i); s[key] = s[key].filter(j => j !== i); if (s.title.includes(' · ')) retitle(s, i); if (!left.has(s)) left.set(s, []); left.get(s).push([i, e, r.whole]); }
      if (r.whole) e.m.unshift(i); else e.m.push(i); n++; }   /* what lies at the entrance comes first */
    for (const [s, l] of left) { const e = l[0][1], whole = l.some(x => x[2]);   // whole: only the first steps into the cave e clears, never a stop of its own
      if (!whole && !s.m.length && s.n.some(j => kindOf(j) === 'g')) { const h = s.n.find(j => kindOf(j) === 'g'); s.m = [h]; s.n = s.n.filter(j => j !== h); }
      if (l.some(x => x[0] === s.card)) { if (s.m.length) s.card = s.m[0]; else delete s.card; }
      const bare = !KEYS.some(k => (s[k] || []).some(j => kindOf(j) === 'g' || L[j][3] === 'NPCs' && k === 'm'));
      if (!bare && !whole || took.has(s) || s.advice || s.hand || !/^(fx|rm):/.test(s.id) || !steps.includes(e)) continue;
      e.was = [...new Set([...(e.was || [e.id]), ...(s.was || [s.id])])];
      const line = new Set(l.map(x => base(L[x[0]][4]).replace(/\.$/, '') + ': ' + L[x[0]][5])), said = new Set([...steps.filter(t => t !== s).flatMap(t => t.text), ...(e.tips || []).flatMap(t => t.text)]), text = s.text.filter(p => !line.has(p) && !said.has(p));
      if (text.length) (e.tips ??= []).push({ title: s.title, text });
      for (const k of KEYS) for (const j of s[k] || []) { if (whole && (k === 'farm' || k === 'sell') && !holds(e, j) || e.map === MK.maps[L[j][0]] && px(L[j][1], L[j][2], e.x, e.y) <= radius && !holds(e, j)) (e[k === 'm' ? 'n' : k] ??= []).push(j); else refs.push(j); }
      steps.splice(steps.indexOf(s), 1); gone++; }
    report.push(`${n} graces listed at the stop data/grace-moves.json names for them (each row read from the saved text); ${gone} stops that held nothing else folded into that stop`);
    const back = thereAndBack(); if (back) report.push(back + ' more stops moved behind the later stop they lie next to, once those stops were folded'); } }

// ---------- Boc is met before the Coastal Cave ----------
// data/walkthrough-base.json [Clear out the Coastal Cave]: "First, is the Coastal Cave Site of Grace, a Martyr's Effigy, and Boc ONLY IF YOU
// WERE ABLE TO FIND HIM AT HIS INITIAL LOCATION." His first place therefore comes before the cave: behind the stop nearest to it among the
// stops the walk makes before the cave.
{ const at = i => steps.find(s => !s.journey && s.m.includes(i)), named = (t, cat, d) => L.flatMap((a, i) => a[4] === t && a[3] === cat && (!d || d.test(a[5] || '')) ? [i] : []);
  const boc = named('Boc the Seamster (First Location)', 'NPCs').map(at).find(Boolean), cave = named('Demi-Human Chief', 'Bosses', /Coastal Cave/).map(at).find(Boolean);
  if (!boc || !cave) throw Error("Boc's first place or the Coastal Cave's boss is not in the route");
  if (steps.indexOf(boc) > steps.indexOf(cave)) { steps.splice(steps.indexOf(boc), 1); const ci = steps.indexOf(cave); let best = -1, bd = Infinity;
    for (let k = 0; k < ci; k++) { const s = steps[k]; if (s.journey || s.map !== boc.map) continue; const d = px(s.x, s.y, boc.x, boc.y); if (d < bd) { bd = d; best = k; } }
    while (steps[best + 1] !== cave && steps[best + 1].area && steps[best + 1].area === steps[best].area) best++;   // not into the middle of a place
    steps.splice(best + 1, 0, boc); report.push('Boc\'s first place moved before the Coastal Cave, behind "' + steps[best].title + '" (' + Math.round(bd) + ' px from it)'); } }

// ---------- Murkwater Cave: Nerijus on the way there, then Patches and both gestures in one stop ----------
// The owner asked for it at this place, right after the Church of Dragon Communion. The invader on the way, the cave, the fight and the
// room behind it were three stops, and the two gestures a fourth. The invader is a stop of its own right before the cave (owner's wish). The directions are put together from the saved pages:
//   raw/places/murkwater-cave.html ("halfway through the Murkwater River", the rooms, the chest, the surrender),
//   raw/redmaw/walkthrough.html ("a cave opening along the western cliff, where you got invaded"; "your answer doesn't matter"; "Remove your weapon"),
//   raw/npc/patches.html ("you can attack Patches three times to make him become aggressive again. If you allow him to reduce your HP to one
//   quarter, he will offer to spare you if you use Grovel for Mercy gesture, and teach you the Extreme Repentance gesture"),
//   data/walkthrough-base.json (up the ravine from Agheel Lake; Torch from Kale; Yura joins against Nerijus).
// The wiki's own paragraphs stay below them, folded.
{ const one = (t, cat) => { const l = L.flatMap((a, i) => a[4] === t && a[3] === cat ? [i] : []); if (l.length !== 1) throw Error('Murkwater Cave: ' + l.length + ' markers named ' + t); return l[0]; };
  const at = i => steps.find(s => !s.journey && KEYS.some(k => (s[k] || []).includes(i))) || (() => { throw Error('Murkwater Cave: no stop holds ' + L[i][4]); })();
  const patches = one('Patches (Bossfight)', 'Bosses'), nerijus = one('Bloody Finger Nerijus', 'NPC Invaders'), grovel = one('Grovel for Mercy (Gesture)', 'Key Items'), repent = one('Extreme Repentance (Gesture)', 'Key Items');
  const garb = one('Cloth Garb', 'Armor'), trousers = one('Cloth Trousers', 'Armor'), reduvia = one('Reduvia', 'Weapons'), grace = one('Murkwater Cave (Site of Grace)', 'Sites of Grace'), book = one("Armorer's Cookbook [1]", 'Key Items'), coastGrace = one('Murkwater Coast', 'Sites of Grace');
  const way = steps.find(s => s.id === 'fx:west-limgrave/a-familiar-feeling:overland:6901'), cave = at(patches), coast = at(coastGrace), remedy = way && way.m.find(i => L[i][4] === 'Furlcalling Finger Remedy');
  if (!way || remedy == null || at(book) !== way) throw Error('Murkwater Cave: the stop on the way to it changed');
  const hunt = [nerijus, reduvia, remedy], goals = [grace, patches, garb, trousers, grovel, repent], from = [...new Set([cave, ...goals.map(at), ...hunt.map(at)])].filter(s => s !== way);
  for (const s of from) if (s !== cave && s.m.some(i => !goals.includes(i) && !hunt.includes(i))) throw Error('Murkwater Cave: "' + s.title + '" holds more than the cave: ' + s.m.filter(i => !goals.includes(i)).map(i => L[i][4]).join(', '));
  const end = way.text.findIndex(p => /^Go back outside/.test(p)), into = way.text.findIndex(p => /^Enter the cave/.test(p)); if (end < 0 || into < 1 || into > end) throw Error('Murkwater Cave: the walkthrough text changed');
  const after = way.text.slice(end), wiki = [...new Set([...way.text.slice(into, end), ...from.sort((a, b) => steps.indexOf(a) - steps.indexOf(b)).flatMap(s => s.text)])];
  const hunting = ['## How to get there',
    'Start at the Agheel Lake North grace. Take the road southeast to the bridge, get down to the river under it and follow the water north, away from Agheel Lake.',
    '## The invader',
    'About halfway up the river, close to Murkwater Cave, Bloody Finger Nerijus invades you. Hold out for a few minutes and Bloody Finger Hunter Yura joins the fight. Nerijus drops the Reduvia and a Furlcalling Finger Remedy.'];
  const guide = ['## How to get to the cave',
    'Murkwater Cave is an opening in the cliff on the west side of the river, right where Nerijus invaded you. From the Agheel Lake North grace: take the road southeast to the bridge, get down to the river and follow it north, about halfway up.',
    'Bring a Torch, the cave is dark. Merchant Kale at the Church of Elleh sells one.',
    '## Through the cave',
    'Light the grace just inside. In the first room watch the floor: two alarm traps near the entrance and one in the middle call more Highwaymen. The far room has a chest with 5 Mushrooms. Then go back to the first room and take the other way to the fog gate.',
    '## Patches and Grovel for Mercy',
    'The room behind the fog looks empty. Open the chest for the Cloth Garb and Cloth Trousers, and Patches attacks you.',
    'Bring him to half health. When he cowers behind his shield, stop attacking and wait for "Enemy Felled". You get the Grovel for Mercy gesture. Do not kill him.',
    '## Extreme Repentance',
    'Talk to Patches after the fight; it does not matter what you answer. Then take off your weapon, so you cannot kill him, and punch him three times until he turns hostile again.',
    'Do not fight back. Let him bring you down to about a quarter of your health: he offers to spare you if you use Grovel for Mercy, and teaches you Extreme Repentance. Use the gesture in front of him before he kills you and he is friendly again.',
    '## Shop and Calm Down!',
    'Rest at the grace and go back to Patches: he has opened his shop. Talk to him about the bandits, then about the new chest.',
    'Open the new chest. It is a trap that takes you to Mistwood, next to sleeping bears. Around you in the pond are 5 Gold-Tinged Excrement, a Golden Rune [5] and 5 Throwing Daggers.',
    'Travel back to the Murkwater Cave grace and talk to Patches again: he teaches you the Calm Down! gesture.'];
  const holdsAny = i => KEYS.some(k => (cave[k] || []).includes(i));
  for (const s of from) { if (s === cave) continue;
    for (const g of s.tips || []) if (!/Nerijus/.test(g.title) && !(cave.tips || []).some(t => t.title === g.title)) (cave.tips ??= []).push(g);
    for (const k of ['n', 'farm', 'sell', 'buy']) for (const j of s[k] || []) if (!goals.includes(j) && !hunt.includes(j) && !holdsAny(j)) (cave[k] ??= []).push(j);
    for (const e of s.missBy || []) (cave.missBy ??= []).push(e);
    if (s.miss && !(cave.miss || '').includes(s.miss)) cave.miss = cave.miss ? cave.miss + ' ' + s.miss : s.miss;
    for (const f of s.imgs || []) if (!cave.imgs.includes(f)) cave.imgs.push(f);
    cave.was = [...new Set([...(cave.was || []), ...(s.was || [s.id])])].filter(w => !(way.was || []).includes(w)); }   /* the wiki ids of released stops are carried by moved.json */
  cave.n = cave.n.filter(i => !goals.includes(i) && !hunt.includes(i)); cave.m = goals;
  way.m = hunt; way.n = way.n.filter(i => !hunt.includes(i) && i !== book); way.title = 'Invader: ' + L[nerijus][4]; way.card = nerijus; way.x = L[nerijus][1]; way.y = L[nerijus][2]; way.text = [...hunting, ...way.text.slice(0, into)]; way.show = [0, hunting.length];
  way.tips = (way.tips || []).filter(g => !/Armorer's Cookbook/.test(g.title));
  cave.title = 'Murkwater Cave · Boss: Patches'; cave.boss = true; cave.card = patches; cave.text = [...guide, ...wiki]; cave.show = [0, guide.length];
  // the camp first, then the grace below it (raw/redmaw/walkthrough.html: "Travel to Agheel Lake North and head northeast toward a camp with Kaiden
  // Sellswords ... in front of some pots. Just past the camp you'll see a pack of wolves ... Below the ledge east of the wolves, you'll discover the
  // Murkwater Coast grace. Drop down northeast of the grace ..."; "follow the water northwest to reach Murkwater Catacombs")
  const climb = ['## Armorer\'s Cookbook [1]',
    'The camp is up on the high ground west of the river, not down by the water. Fast travel to the Agheel Lake North grace and ride northeast to a camp of Kaiden Sellswords. The cookbook lies in front of some pots.',
    '## Murkwater Coast grace',
    'Ride on past the camp to a pack of wolves. There is a Golden Rune [2] below the pack leader. The grace is below the ledge east of the wolves.',
    '## On to the catacombs',
    'Drop down northeast of the grace to the water and follow it northwest to Murkwater Catacombs.'];
  coast.m = [book, ...coast.m]; coast.n = coast.n.filter(i => i !== book); coast.card = book; coast.title = "Armorer's Cookbook [1] and Murkwater Coast"; coast.area = 'Murkwater Coast';
  coast.text = [...climb, ...coast.text, ...after.filter(p => !coast.text.includes(p))]; coast.show = [0, climb.length];
  for (const s of [way, ...from]) steps.splice(steps.indexOf(s), 1);
  let k = steps.findLastIndex(s => !s.journey && s.area === 'Church of Dragon Communion' && chapterOf(s) === chapterOf(cave)); if (k < 0) throw Error('Murkwater Cave: the Church of Dragon Communion is not in the route');
  steps.splice(k + 1, 0, way, cave);
  // the coast lies on the way to the catacombs, past the bridge where the Night's Cavalry rides
  const duel = at(one('Grave Warden Duelist (Limgrave)', 'Bosses')); steps.splice(steps.indexOf(coast), 1); steps.splice(steps.indexOf(duel), 0, coast);
  report.push('Bloody Finger Nerijus, then Murkwater Cave as one stop with Patches and both gestures, behind "' + steps[k].title + '"; ' + (from.length - 1) + ' stops folded into it'); }

// ---------- Waypoint Ruins: the ruins and the boss, then Sellen behind him, then the staff and the caravan ----------
// Sellen was listed before the Mad Pumpkin Head who guards her door (data/walkthrough-base.json: "After defeating it, open the steel door and
// you'll find Sorceress Sellen"), with the Glintstone Staff in her stop. The staff stays on the route: raw/cards/glintstone-staff.html has it as
// a "Guaranteed drop from a lone Noble Sorcerer south of the Waypoint Ruins", elsewhere only as a chance drop at Caria Manor (2.04%).
{ const one = (t, cat) => { const l = L.flatMap((a, i) => a[4] === t && a[3] === cat ? [i] : []); if (l.length !== 1) throw Error('Waypoint Ruins: ' + l.length + ' markers named ' + t); return l[0]; };
  const at = i => steps.find(s => !s.journey && s.m.includes(i)) || (() => { throw Error('Waypoint Ruins: no stop holds ' + L[i][4]); })();
  const boss = one('Mad Pumpkin Head (Waypoint Ruins)', 'Bosses'), sellen = one('Sorceress Sellen (First Location)', 'NPCs'), staff = one('Glintstone Staff', 'Weapons'), axe = one('Greataxe', 'Weapons'), grace = one('Waypoint Ruins Cellar', 'Sites of Grace'), nod = one('Nod In Thought (Gesture)', 'Key Items');
  const B = at(boss), T = at(sellen), A = at(axe); if (new Set([B, T, A]).size !== 3 || at(staff) !== T || at(grace) !== A || at(nod) !== A || T.text.length !== 3 || A.text.length !== 1) throw Error('Waypoint Ruins: the stops changed');
  const tip = (s, re) => (s.tips || []).filter(g => re.test(g.title)), staffTip = tip(B, /^Glintstone Staff/)[0] || tip(A, /^Glintstone Staff/)[0], axeTip = tip(A, /^Greataxe/)[0]; if (!staffTip || !axeTip) throw Error('Waypoint Ruins: the sheet notes changed');
  B.text.push(...T.text.slice(0, 2)); B.tips = tip(B, /Mad Pumpkin Head/);
  T.text = ['Open the steel door behind the Mad Pumpkin Head: Sorceress Sellen is in the room behind it. Light the Waypoint Ruins Cellar grace.',
    'Talk to her and answer "I want to learn sorcery", then "I still want to learn". She becomes your teacher, opens her shop and gives you the Nod In Thought gesture.', T.text[2], ...A.text]; T.show = [0, 2];
  T.m = [grace, sellen, nod]; T.card = sellen; T.tips = [...tip(T, /Sellen/)]; T.title = 'Waypoint Ruins · Talk to Sorceress Sellen';
  A.m = A.m.filter(i => i !== grace && i !== nod); A.text = axeTip.text.filter(p => !/^(Greataxe|Gold-Pickled Fowl Foot): /.test(p)); A.tips = tip(A, /^Greataxe/); A.title = 'Greataxe';
  const own = { id: 'after:' + L[staff].slice(0, 5).join('|'), game: T.game, region: T.region, area: T.area, title: 'Glintstone Staff', map: T.map, x: L[staff][1], y: L[staff][2], text: [...staffTip.text, 'This is the only guaranteed one. Elsewhere the staff is a rare drop from Noble Sorcerers at Caria Manor (about 2%). Prisoners start with it.'], miss: null, boss: false, m: [staff], n: [], imgs: [], place: null, card: staff };
  const k = Math.min(...[B, T, A].map(s => steps.indexOf(s))); for (const s of [B, T, A]) steps.splice(steps.indexOf(s), 1); steps.splice(k, 0, B, T, own, A);
  report.push('Waypoint Ruins: the Mad Pumpkin Head, then Sellen behind his door, then the Glintstone Staff and the Greataxe as stops of their own'); }

{ const s = steps.find(s => !s.journey && s.m.some(i => L[i][4] === 'Duelist Greataxe')); if (!s) throw Error('no stop holds the Duelist Greataxe');
  for (const t of steps) for (const k of KEYS) if (t[k]) t[k] = t[k].filter(i => i !== HAMMER); s.m.push(HAMMER); }

// ---------- gated areas (data/gates.json, "areas") ----------
// A place the route cannot enter before something else is done: a legacy dungeon behind its boss, the Ashen Capital
// behind Maliketh. Where the opener stands in the area's own chapter, a stop of that chapter that is inside the area
// (its title or one of its own objectives is named after the place) goes right behind the opener: the wiki's opening
// section of Stormveil Castle came before Margit. tools/validate-route.mjs fails on any stop that breaks the rule.
const AREAS = (read('data/gates.json').areas || []).map(a => ({ ...a, names: new RegExp(a.names), chapters: a.chapters ? new RegExp(a.chapters) : null }));
const placeHint = i => { const m = L[i][4].match(/\s+-\s+(.+)$/) || L[i][4].match(/\(([^)]+)\)\s*$/); return m ? m[1].replace(/^\d+x\s*/i, '').replace(/\s*\([A-Z]\)$/, '').trim() : ''; };
const insideArea = (a, s) => !!a.map && s.map === a.map || a.names.test(s.title.split(' · ')[0]) || s.m.some(i => a.names.test(placeHint(i)));
{ let n = 0; const firstOf = q => steps.findIndex(s => !s.journey && [...s.m, ...s.n].some(i => L[i][4] === q.title && (!q.cat || L[i][3] === q.cat)));
  for (const a of AREAS) { const opens = Math.min(...a.after.map(g => g.map(firstOf)).map(g => g.some(k => k < 0) ? Infinity : Math.max(...g))); if (opens === Infinity) continue;
    const gate = steps[opens];   // (the opener may stand in the chapter before the area: the Draconic Tree Sentinel is a stop of the Capital Outskirts)
    const early = steps.slice(0, opens).filter(s => !s.journey && !s.hand && !s.advice && chapterOf(s) === chapterOf(gate) && insideArea(a, s)); if (!early.length) continue;
    for (const s of early) steps.splice(steps.indexOf(s), 1); steps.splice(steps.indexOf(gate) + 1, 0, ...early); n += early.length; }
  report.push(n + ' stops inside a gated place moved behind the stop that opens it (data/gates.json, "areas")');
  // a step dropped by data/sheet-fixes.json: its id is carried by the stop that holds its thing
  for (const [id, i] of carried) { const s = steps.find(t => !t.journey && KEYS.some(k => (t[k] || []).includes(i))); if (!s) throw Error('data/sheet-fixes.json: no stop holds ' + L[i][4] + ' to carry ' + id); s.was = [...new Set([...(s.was || [s.id]), id])]; } }

// ---------- the Roundtable Hold follows Margit ----------
// The page: "Go into Stormveil and defeat Margit the Fell Omen at its gates to ensure you unlock a conversation with Melina that takes you to the Roundtable Hold."
{ const hold = steps.filter(s => !s.journey && chapterOf(s) === 'Roundtable Hold'), margit = steps.find(s => !s.journey && KEYS.some(k => (s[k] || []).some(i => L[i][3] === 'Bosses' && L[i][4] === 'Margit, the Fell Omen')));
  if (!hold.length || !margit) throw Error('Roundtable Hold or Margit is not in the route'); for (const s of hold) steps.splice(steps.indexOf(s), 1); steps.splice(steps.indexOf(margit) + 1, 0, ...hold);
  // the Hold has no place on the map, so nothing lies "nearby" a visit to it: the waygate the matcher drew next to Fia's later place goes to the fight that opens it
  // (its marker line: "There's a waygate in Prince of Death's Throne. Accessible after defeating Fia's Champions and having at least 2 Great Runes.")
  for (const s of hold) { for (const i of s.n) { if (L[i][4] !== 'Deeproot Depths Waygate') throw Error('a visit to the Roundtable Hold holds ' + L[i][4] + ' as a thing nearby');
      steps.find(q => !q.journey && q.m.some(j => L[j][4] === "Fia's Champions")).n.push(i); } s.n = []; }
}

// ---------- the Academy: the key first, Thops after the second key ----------
// Marker lines: Academy Glintstone Key (A) "Key used to unlock the gate of Raya Lucaria Academy"; Erudition (Gesture) "Return to Thops in Church of
// Irith and give him your second glintstone key"; Ash of War: Thops's Barrier "Dropped by a Teardrop Scarab that spawns inside the church after Thops
// leaves for the academy"; the second key (B) is "Looted off a corpse that's on the chandelier of Church of the Cuckoo".
{ const holds = (t, c) => steps.find(s => !s.journey && s.m.some(i => L[i][4] === t && (!c || L[i][3] === c)));
  const keyA = holds('Academy Glintstone Key (A)'), keyB = holds('Academy Glintstone Key (B)'), give = holds('Erudition (Gesture)'), ash = holds("Ash of War: Thops's Barrier - Church of Irith");
  if (!keyA || !keyB || !give || !ash) throw Error('the Academy keys or the Thops stops are not in the route');
  const head = steps.findIndex(s => !s.journey && chapterOf(s) === chapterOf(keyA)); if (steps.indexOf(keyA) > head) { steps.splice(steps.indexOf(keyA), 1); steps.splice(head, 0, keyA); }
  for (const s of [give, ash]) steps.splice(steps.indexOf(s), 1); steps.splice(steps.indexOf(keyB) + 1, 0, give, ash); }

// ---------- a painting's reward comes after the painting, once its region is discovered ----------
// raw/index/Paintings.html: "Upon finding and inspecting one of the seven drawings, a ghost of the artist will manifest at the location from which
// they were painted, granting a specific reward." Where the route passed the place before it had the painting, the reward is a stop of its own: right
// behind the painting, or behind the dungeon the painting hangs in. A reward whose region comes later stays where the route gets there.
// (The Spiraltree Seal waits for Enir-Ilim: raw/cards/spiraltree-seal.html "can only be completed after gaining access to Enir-Ilim".)
{ const PAINT = [['Homing Instinct Painting', 'Incantation Scarab', null, null, 'Seaside Ruins', 'It is northwest of the Seaside Ruins grace, south of the Dragon-Burnt Ruins.'], ['Prophecy Painting', 'Warhawk Ashes', 'Stormveil Castle', null, 'Church of Pilgrimage', 'It is behind the Church of Pilgrimage.'], ['Resurrection Painting', 'Juvenile Scholar Set'], ['Redmane Painting', 'Ash of War: Rain of Arrows'],
    ["Champion's Song Painting", 'Harp Bow'], ['Flightless Bird Painting', "Fire's Deadly Sin", 'Leyndell, Royal Capital', null, 'Windmill Heights', 'It is at the edge of the cliff south-southeast of the Windmill Heights grace.'], ['Sorcerer Painting', 'Greathood'], ['"Incursion" Painting', 'Serpent Crest Shield', null, 'Incursion Painting Solution', 'Greatbrdige, North', 'Head west of the Greatbridge, North grace until you can see the large bridge leading into Belurat Tower Settlement in the distance.'],
    ['"The Sacred Tower" Painting', 'Spiraltree Seal'], ['Domain of Dragons Painting', 'Rock Heart']];
  const one = t => { const l = L.flatMap((a, i) => a[4] === t ? [i] : []); if (l.length !== 1) throw Error('paintings: ' + l.length + ' markers named ' + t); return l[0]; };
  const at = i => steps.find(s => !s.journey && KEYS.some(k => (s[k] || []).includes(i))) || (() => { throw Error('paintings: no stop holds ' + L[i][4]); })();
  const about = r => p => p.includes(r) || /painting reward/i.test(p), moved = [];
  for (const [pt, rt, dungeon, sol, grace, where] of PAINT) { const p = one(pt), r = one(rt), P1 = at(p), R = at(r); if (steps.indexOf(P1) <= steps.indexOf(R) && P1 !== R) continue; if (P1 === R) throw Error('paintings: ' + rt + ' is listed with its painting');
    const take = [r, ...(sol ? [one(sol)] : [])]; for (const k of KEYS) if (R[k]) R[k] = R[k].filter(i => !take.includes(i));
    // the words about it go along, from the stop's text and its notes
    const lines = [...new Set([...(R.tips || []).filter(g => g.title.includes(rt)).flatMap(g => g.text).filter(about(rt)), ...R.text.filter(x => about(rt)(x) || x.includes(pt))])].filter(x => !/^Warhawk Ashes can be obtained close/.test(x));
    if (!grace || !L.some(a => a[3] === 'Sites of Grace' && a[4] === grace)) throw Error('paintings: no grace for ' + rt);
    R.text = R.text.filter(x => !lines.includes(x) && !/^Warhawk Ashes can be obtained close/.test(x)); if (R.tips) R.tips = R.tips.map(g => ({ ...g, title: g.title.split(', ').filter(x => x !== rt).join(', ') || 'Around here', text: g.text.filter(x => !lines.includes(x)) })).filter(g => g.title && g.text.length);
    const from = P1.title.split(' · ')[0], s = { id: 'after:' + L[r].slice(0, 5).join('|'), game: R.game, region: P1.region, area: R.area, title: pt.replace(/"/g, '') + ' · ' + rt, map: MK.maps[L[r][0]], x: L[r][1], y: L[r][2],
      text: ['You have the painting now and this region is open already, so its reward can be picked up: the ghost of the painter waits at the spot the picture was painted from. ' + where, ...lines], via: grace, miss: null, boss: false, m: take, n: [], imgs: [], place: null, card: r };
    let k = steps.indexOf(P1); if (dungeon) while (steps[k + 1] && chapterOf(steps[k + 1]) === dungeon && !steps[k + 1].journey && !steps[k + 1].m.some(i => L[i][4] === 'Hyetta (First Location)')) k++;   // (Hyetta stands at the first grace of Liurnia, where the walk goes on)
    steps.splice(k + 1, 0, s); moved.push(rt);
    if (R.card === r) { if (R.m.length) R.card = R.m[0]; else delete R.card; }
    if (!R.m.length) { if ((R.tips || []).length) s.tips = R.tips; s.was = [...new Set(R.was || [R.id])]; for (const j of [...R.n, ...(R.farm || []), ...(R.sell || [])]) { const h = steps.filter(t => t !== R && !t.journey && t.map === MK.maps[L[j][0]]).reduce((a, b) => px(L[j][1], L[j][2], a.x, a.y) <= px(L[j][1], L[j][2], b.x, b.y) ? a : b); h.n.push(j); } steps.splice(steps.indexOf(R), 1); } }
  for (const [pt, rt] of PAINT) if (steps.indexOf(at(one(rt))) <= steps.indexOf(at(one(pt)))) throw Error('paintings: ' + rt + ' still comes before ' + pt);
  report.push('painting rewards moved behind their painting: ' + moved.join(', ')); }

// ---------- what a boss drops is no stop of its own ----------
// The app ticks a boss's drops with the boss (MK.drops), so a stop that holds nothing else to do is folded into the boss's stop: its text follows
// there, its things nearby go to the nearer of that stop and the next one. Three texts walk on to somewhere and are placed by hand.
{ const owner = new Map(); for (const b in MK.drops) for (const i of MK.drops[b]) owner.set(i, +b);
  const at = i => steps.find(s => !s.journey && s.m.includes(i)), boss = t => L.findIndex(a => a[4] === t && a[3] === 'Bosses'), gone = [];
  // the walk to these two bosses is told at the stop of their drops: the boss goes there
  for (const [b, drop, head] of [['Lamenter - Lamenter\'s Gaol', "Lamenter's Mask - Lamenter's Gaol", "Lamenter's Gaol"], ['Red Bear', 'Iron Rivet Set', 'Northern Nameless Mausoleum']]) {
    const i = boss(b), d = L.findIndex(a => a[4] === drop), B = at(i), D = at(d); if (i < 0 || !B || !D) throw Error('boss drops: ' + b + ' changed'); if (B === D) continue;
    B.m = B.m.filter(j => j !== i); D.m.unshift(i); D.card = i; D.boss = true; D.title = head + ' · Boss: ' + base(L[i][4]); if (B.card === i) { if (B.m.length) B.card = B.m[0]; else delete B.card; }
    const mine = (B.tips || []).filter(g => g.title.includes(base(L[i][4]))); B.tips = (B.tips || []).filter(g => !mine.includes(g)); for (const g of mine) if (!(D.tips || []).some(t => t.title === g.title)) (D.tips ??= []).push(g);
    if (!B.m.length) { D.was = [...new Set([...(D.was || []), ...(B.was || [B.id])])]; D.n.push(...B.n.filter(j => !D.n.includes(j))); D.text.push(...B.text.filter(p => p.length > 60 && !D.text.includes(p))); steps.splice(steps.indexOf(B), 1); } else B.boss = B.m.some(j => L[j][3] === 'Bosses'); }
  for (const s of [...steps]) { if (s.journey || s.hand || s.advice) continue; const goals = s.m.filter(i => kindOf(i) === 'g'); if (!goals.length || goals.length !== s.m.length || !goals.every(i => owner.has(i))) continue;
    if ((s.farm || []).length || (s.sell || []).length) continue;
    const hosts = [...new Set(goals.map(i => at(owner.get(i))))]; if (hosts.length !== 1 || !hosts[0] || hosts[0] === s || steps.indexOf(hosts[0]) > steps.indexOf(s)) continue;
    const h = hosts[0], next = steps[steps.indexOf(s) + 1]; if (steps.indexOf(s) - steps.indexOf(h) > 40) continue;
    let text = s.text; if (goals.some(i => L[i][4] === 'Malformed Dragon Set')) { const m = at(boss('Beast Clergyman / Maliketh, The Black Blade')); if (!/^Fighting this Sentinel/.test(text[0]) || !m) throw Error('boss drops: the Farum Azula text changed'); m.text = [...text.slice(1), ...m.text]; text = text.slice(0, 1); }
    if (h.show) h.show = [h.show[0], h.show[1]]; h.text.push(...text.filter(p => !h.text.includes(p)));
    h.m.push(...goals); for (const j of s.n) { const to = next && next.map === MK.maps[L[j][0]] && px(L[j][1], L[j][2], next.x, next.y) < px(L[j][1], L[j][2], h.x, h.y) ? next : h; if (!KEYS.some(k => (to[k] || []).includes(j))) to.n.push(j); }
    for (const g of s.tips || []) if (!(h.tips || []).some(t => t.title === g.title)) (h.tips ??= []).push(g);
    for (const f of s.imgs || []) if (!h.imgs.includes(f)) h.imgs.push(f);
    h.was = [...new Set([...(h.was || []), ...(s.was || [])])]; if (!h.was.length) delete h.was; gone.push(s.title); steps.splice(steps.indexOf(s), 1); }
  report.push(gone.length + ' stops that held only what a boss drops folded into the boss\'s stop: ' + gone.join('; ')); }

// ---------- Yura after Nerijus and Patches ----------
// Owner's wish: Nerijus, then the cave with Patches, then Yura. raw/redmaw/npc-walkthrough.html has him right behind Nerijus: "you'll be invaded by Bloody Finger Nerijus ... Talk to Yura below the ruin just north
// of where you got invaded ... Open the chest in Murkwater Cave's boss room". His map line: "by resting at a grace after defeating NPC invader Bloody Finger Nerijus".
{ const at = t => steps.find(s => !s.journey && s.m.some(i => L[i][4] === t)), Y = at('Bloody Finger Hunter Yura (Second Location)'), N = at('Bloody Finger Nerijus'), P = at('Patches (Bossfight)'); if (!Y || !N || !P || Y === N || steps.indexOf(P) < steps.indexOf(N) || Y.m.length !== 1) throw Error('Yura or Nerijus changed');
  const guide = ['Yura is here once Nerijus is dead and you have rested at a grace. If you have not rested since, use the one just inside Murkwater Cave.', 'Leave the cave and follow the river north. Yura is at the water, below the arched ruin at Murkwater Coast. Talk to him.'];
  Y.text = [...guide, ...Y.text]; Y.show = [0, guide.length]; steps.splice(steps.indexOf(Y), 1); steps.splice(steps.indexOf(P) + 1, 0, Y); }

// ---------- Calm Down! belongs to Patches ----------
// Owner's wish. raw/npc/patches.html: "There is a new chest there, which you can ask him about. Opening the chest will reveal a trap set up by Patches that
// teleports you near to Mistwood Ruins. You can go back to the Patches and talk to him. After that you will get a Calm Down gesture." The map has no marker for
// the gesture; the sheet's own stood in the Weeping Peninsula and drew the Bloodstained Dagger to it. The things there go to the stops that walk that area.
{ const one = t => { const l = L.flatMap((a, i) => a[4] === t ? [i] : []); if (l.length !== 1) throw Error('Calm Down: ' + l.length + ' markers named ' + t); return l[0]; }, at = i => steps.find(s => !s.journey && s.m.includes(i));
  const calm = one('Calm Down! (Gesture)'), boss = one('Patches (Bossfight)'), dagger = one('Bloodstained Dagger'), C = at(calm), P = at(boss); if (!C || !P || C === P || C.m.length !== 1 || !C.n.includes(dagger)) throw Error('Calm Down: the stops changed');
  Object.assign(L[calm], { 1: +(L[boss][1] + 0.0007).toFixed(5), 2: +(L[boss][2] + 0.0004).toFixed(5) }); P.m.push(calm);
  const late = steps.slice(steps.indexOf(C) + 1).filter(s => !s.journey && s.map === C.map && !s.hand && !s.advice), near = i => late.reduce((a, b) => px(L[i][1], L[i][2], b.x, b.y) < px(L[i][1], L[i][2], a.x, a.y) ? b : a);
  for (const i of C.n) { const h = near(i); if (px(L[i][1], L[i][2], h.x, h.y) > radius) throw Error('Calm Down: no later stop near ' + L[i][4]); (i === dagger ? h.m : h.n).push(i); if (i === dagger) h.text.push(L[i][4] + ': ' + L[i][5]); }
  for (const g of C.tips || []) (P.tips ??= []).push(g); P.was = [...new Set([...(P.was || []), ...(C.was || [])])]; steps.splice(steps.indexOf(C), 1); }

// ---------- Stormhill Evergaol right after the Stormgate ----------
// Owner's wish. The evergaol (its text, the gesture beside it) and its boss were two stops 19 apart; raw/redmaw/walkthrough.html: "Enter the gate just
// northeast of the evergoal for a chest containing the Arrow's Reach Talisman." The boss's stop carried a section of the wiki that is about the other
// Crucible Knight, in Stormveil, and about what follows Godrick: those paragraphs go to the stops they describe.
{ const at = (t, cat) => steps.find(s => !s.journey && s.m.some(i => L[i][4] === t && (!cat || L[i][3] === cat))), G = at("Arrow's Reach Talisman"), E = steps.find(s => s.id === 'fx:north-limgrave/stormhill-evergaol:overland:30'), K = at('Crucible Knight', 'Bosses'),
    horns = at('Aspects of the Crucible: Horns'), god = at('Godrick the Grafted', 'Bosses'), dog = at('Erdtree Burial Watchdog (Stormfoot Catacombs)', 'Bosses');
  if (!G || !E || !K || !horns || !god || !dog || K === E || K.text.length !== 3 || !/^Head out from the Rampart Tower/.test(K.text[0]) || K.m.length !== 2) throw Error('Stormhill Evergaol: the stops changed');
  const boss = K.m.find(i => L[i][3] === 'Bosses'), guide = ['The evergaol is just southwest of the gate with the Arrow\'s Reach Talisman. Enter it from the middle of the stone circle and fight the Crucible Knight.', 'You fight alone: no Spirit Ashes and no summons. The knight drops Aspects of the Crucible: Tail and 2,100 runes.', 'The Crossed Legs gesture is next to it: it is on a corpse on top of the nearby ruin, at the cliff edge.'];
  E.m = [...K.m, ...E.m]; E.card = boss; E.boss = true; E.title = 'Stormhill Evergaol · Boss: Crucible Knight'; E.text = [...guide, ...E.text]; E.show = [0, guide.length];
  // the way up to the talisman, as the owner rode it
  const ride = ['Start at the Gatefront Ruins grace and ride north through the Stormgate, up the slope. The soldiers and the Troll on the way can be ridden past.', 'At the top of the slope turn left and ride back towards the gate, until you reach the gate tower. The chest inside holds the Arrow\'s Reach Talisman.'];
  G.text = [...ride, ...G.text]; G.show = [0, ride.length]; G.title = "Stormgate · Arrow's Reach Talisman";
  if (!horns.text.includes(K.text[0])) horns.text.push(K.text[0]); for (const p of K.text.slice(1)) if (!god.text.includes(p)) god.text.push(p);
  const cat = E.n.filter(i => /Stormfoot Catacombs/.test(L[i][4])); E.n = [...E.n.filter(i => !cat.includes(i)), ...K.n]; dog.n.push(...cat); E.tips = (E.tips || []).filter(g => !/Watchdog/.test(g.title));
  E.was = [...new Set([...(E.was || []), ...(K.was || [])])]; for (const s of [K, E]) steps.splice(steps.indexOf(s), 1); steps.splice(steps.indexOf(G) + 1, 0, E); }

// ---------- one gesture, one tick ----------
// Four gestures stood twice: the map's marker and the sheet's own (its name is written differently, so it was taken for a thing without a marker).
// [the copy, the one that stays]. The copy becomes an alias: a tick made on it goes to the other (app.js). The map's Calm Down stood at Mt. Gelmir.
for (const [copy, stays] of [['Crossed Legs (Gesture)', 'Crossed Legs Gesture'], ['Dozing Cross-Legged (Gesture)', 'Dozing Cross-Legged Gesture'], ['Erudition (Gesture)', 'Erudition Gesture (Thops Quest)'], ['Calm Down Gesture', 'Calm Down! (Gesture)']]) {
  const one = t => { const l = L.flatMap((a, i) => a[4] === t ? [i] : []); if (l.length !== 1) throw Error('gestures: ' + l.length + ' markers named ' + t); return l[0]; }, a = one(copy), b = one(stays), has = i => steps.find(s => KEYS.some(k => (s[k] || []).includes(i))), A = has(a), B = has(b);
  if (!A || !B) throw Error('gestures: no stop holds ' + (A ? stays : copy));
  for (const s of steps) { for (const k of KEYS) if (s[k]) s[k] = s[k].filter(i => i !== a); if (s.card === a) s.card = s === B ? b : s.m[0] ?? null; for (const e of s.missBy || []) e.m = [...new Set(e.m.map(i => i === a ? b : i))]; }
  if (A !== B) A.text = A.text.filter(p => !p.startsWith(copy + ':')); if (!A.m.length && A !== B) throw Error('gestures: ' + A.title + ' is empty');
  (MK.alias ??= {})[a] = b; }
// notes of the Stormfoot Catacombs on the evergaol's stop: the catacombs' own stops, right behind it, have them
{ const E = steps.find(s => s.title === 'Stormhill Evergaol · Boss: Crucible Knight'), n = (E.tips || []).length; E.tips = (E.tips || []).filter(g => !['Wandering Noble Ashes', 'Prattling Pate'].includes(g.title)); for (const g of E.tips) if (g.title === 'Crossed Legs, Crossed Legs Gesture') g.title = 'Crossed Legs Gesture'; if (E.tips.length !== n - 2) throw Error('Stormhill Evergaol: its notes changed'); }

// ---------- the Stormfoot Catacombs in one stop ----------
// Owner's wish: the grace, Prattling Pate, the Wandering Noble Ashes and the boss are one walk through a small catacomb. The lines on top are the
// wiki's walkthrough of it and the sheet's, shortened; the full text stays folded below.
{ const at = t => steps.find(s => !s.journey && s.m.some(i => L[i][4] === t)), G = steps.find(s => !s.journey && s.m.some(i => L[i][4] === 'Stormfoot Catacombs' && L[i][3] === 'Sites of Grace')), P = at('Prattling Pate (Hello)'), A = at('Wandering Noble Ashes'), B = at('Erdtree Burial Watchdog (Stormfoot Catacombs)'), all = [G, P, A, B];
  if (all.some(s => !s) || new Set(all).size !== 4 || all.some((s, k) => steps.indexOf(s) !== steps.indexOf(G) + k) || G.m.length !== 1 || P.m.length !== 1 || A.m.length !== 1) throw Error('Stormfoot Catacombs: the stops changed');
  const guide = ['## The way in', 'The entrance is at the base of the cliff northwest of the Church of Elleh. Light the grace just inside.', 'At the first intersection two Fanged Imps wait in the dead end straight ahead, with Root Resin x2. The path on the right leads on, past the locked boss door (Grave Glovewort [1] by the stone coffin) and down the stairs to the next room (another Grave Glovewort [1]).',
    '## Prattling Pate "Hello"', 'A pillar breathes fire down the narrow corridor. Wait at the corner until it stops, run up to it and hit it: it sinks into the floor. An arrow from afar does it too. The Prattling Pate is on the body behind the pillar.',
    '## Wandering Noble Ashes', 'Do the same with the second pillar. Behind it, guarded by several imps, are Smoldering Butterfly x3 and Ghost Glovewort [1].', 'Go back to the corner where you took cover and climb the ladder. An imp hides on the left at the top, next to a Grave Glovewort [1]. In the room at the end, with two more imps, the ashes are on the body leaning on the stone coffin. A Grave Glovewort [1] is in the middle of the room.',
    '## Boss: Erdtree Burial Watchdog', 'Walk back and drop to the platform below, on the right side: the last Grave Glovewort [1] and the lever for the boss door are there. Jump down and run back to the door. Resting at the grace first refills your flasks, but the imps come back.', 'The Watchdog drops the Noble Sorcerer Ashes and 1,300 runes.'];
  const uniq = l => [...new Set(l)], keys = KEYS.filter(k => all.some(s => (s[k] || []).length)); for (const k of keys) B[k] = uniq(all.flatMap(s => s[k] || []));
  B.text = uniq([...guide, ...A.text, ...B.text, ...G.text, ...P.text]); B.show = [0, guide.length]; B.imgs = uniq(all.flatMap(s => s.imgs || [])).sort((a, b) => /-entrance-/.test(b) - /-entrance-/.test(a)); B.x = G.x; B.y = G.y;
  B.tips = all.flatMap(s => s.tips || []).filter((g, k, l) => l.findIndex(h => h.title === g.title) === k); B.was = uniq(all.flatMap(s => s.was || [])); for (const s of [G, P, A]) steps.splice(steps.indexOf(s), 1);
  /* the evergaol's stop carried these too: a note kept under them belongs here */ const E = steps.find(s => s.title === 'Stormhill Evergaol · Boss: Crucible Knight'); E.was = E.was.filter(w => !B.was.includes(w)); }

// ---------- the Dragon-Burnt Ruins in one stop ----------
// Owner's wish: the Stonesword Key and the Twinblade lie in the same ruins. The lines above the wiki's text are taken from it and from
// raw/redmaw/walkthrough.html ("Use Torrent to get inside the rightmost ruin and open the chest in the cellar to obtain the Twinblade").
{ const at = t => steps.find(s => !s.journey && s.m.some(i => L[i][4] === t)), K = at('Stonesword Key - Dragon-Burnt Ruins'), T = at('Twinblade'); if (!K || !T || K === T || T.m.length !== 1) throw Error('Dragon-Burnt Ruins: the stops changed');
  const guide = ['## Stonesword Key', 'In the middle of the ruins, behind the open cellar entrance, is a small walled room with a large rat. The key is on the body in the corner.',
    '## Twinblade', 'It is in the other cellar, in the southeast part of the ruins (the rightmost ruin). The entrance is walled off on all sides: jump in with Torrent, go down and open the chest.',
    'Leave the chest in the cellar full of rats alone: it is a trap that takes you to the Sellia Crystal Tunnel.', '## Seaside Ruins grace', 'Light it next to the cliff, south of the ruins.'];
  K.m = [K.m[0], ...T.m, ...K.m.slice(1)]; K.n.push(...T.n.filter(i => !K.n.includes(i))); K.text = [...guide, ...K.text, ...T.text]; K.show = [0, guide.length]; K.title = 'Dragon-Burnt Ruins · Stonesword Key and Twinblade';
  for (const g of T.tips || []) if (!(K.tips || []).some(t => t.title === g.title)) (K.tips ??= []).push(g);
  for (const f of T.imgs || []) if (!K.imgs.includes(f)) K.imgs.push(f);
  K.was = [...new Set([...(K.was || []), ...(T.was || [])])]; steps.splice(steps.indexOf(T), 1); }

// ---------- the Castleward Tunnel grace belongs to Margit ----------
// Found by the owner. raw/redmaw/walkthrough.html: "From Stormhill Shack, follow the uphill road to the castle entrance. Head inside and grab the
// Castleward Tunnel grace in an alcove." It was drawn to the Godrick Soldier Ashes, a graveyard of Stormhill, whose text begins at the Stormgate.
{ const one = (t, cat) => { const l = L.flatMap((a, i) => a[4] === t && a[3] === cat ? [i] : []); if (l.length !== 1) throw Error('Castleward Tunnel: ' + l.length + ' markers named ' + t); return l[0]; }, at = i => steps.find(s => !s.journey && s.m.includes(i));
  const g = one('Castleward Tunnel', 'Sites of Grace'), pool = one('Effigy of the Martyr: Castleward Tunnel', 'Summoning Pools'), A = at(one('Godrick Soldier Ashes', 'Spirit Ashes')), M = at(one('Margit, the Fell Omen', 'Bosses')); if (!A || !M || !A.m.includes(g) || !A.n.includes(pool) || !/southwest, you'll find a cemetery/.test(A.text.at(-1))) throw Error('Castleward Tunnel: the stops changed');
  A.m = A.m.filter(i => i !== g); A.n = A.n.filter(i => i !== pool); A.title = 'Stormhill · Godrick Soldier Ashes'; A.area = 'Stormhill'; A.show = [A.text.length - 1, A.text.length]; A.was = (A.was || []).filter(w => w !== 'rm:w8-2');
  M.m.unshift(g); M.n.push(pool); const guide = ['From Stormhill Shack, follow the uphill road to the castle entrance. Head inside and light the Castleward Tunnel grace in the alcove: Margit waits right behind it.']; M.text = [...guide, ...M.text]; if (M.show) M.show = [0, M.show[1] + 1]; }

// ---------- things filed under a dungeon they are not in ----------
{ const by = id => steps.find(s => s.id === id) || (() => { throw Error('dungeons: no stop ' + id); })(), idx = t => { const l = L.flatMap((a, i) => a[4] === t ? [i] : []); if (l.length !== 1) throw Error('dungeons: ' + l.length + ' markers named ' + t); return l[0]; }, say = i => base(L[i][4]) + ': ' + L[i][5];
  const give = (from, to, test) => { for (const k of ['m', 'n']) { const l = (from[k] || []).filter(test); from[k] = from[k].filter(i => !l.includes(i)); to[k].push(...l.filter(i => !to[k].includes(i))); if (from.card != null && l.includes(from.card)) from.card = from.m[0] ?? null; } };
  // Road's End Catacombs: the grace stood at the scarab on the slope above, the Watchdog's Staff at the Minor Erdtree
  { const D = by('fx:west-liurnia/seek-the-converted-tower:overland:1068:0|0.17381|0.57995|Ashes of War|Ash of War: Sword Dance'), E = steps.find(s => s.m.includes(idx("Watchdog's Staff"))), R = steps.find(s => s.m.includes(idx('Raya Lucaria Soldier Ashes'))); if (!E || !R || !/^Continue down the slope/.test(D.text[2])) throw Error("dungeons: Road's End changed");
    const staff = idx("Watchdog's Staff"), walk = D.text.filter(p => /^(Continue down the slope|Go inside and grab)/.test(p)); D.text = D.text.filter(p => !walk.includes(p) && !p.startsWith("Watchdog's Staff:")); give(D, R, i => /Road's End Catacombs/.test(L[i][4])); give(E, R, i => i === staff || /^Road's End Catacombs/.test(L[i][4])); R.text = [...walk, ...R.text, say(staff)]; D.title = 'Minor Erdtree · Ash of War: Sword Dance'; }
  // Belurat Gaol: its grace and what lies in it stood with the Ghostflame Dragon outside; the way in is raw/places/belurat-gaol.html, shortened
  { const D = steps.find(s => s.m.includes(idx('Ghostflame Dragon - Greatbridge, North'))), R = steps.find(s => s.m.includes(idx('Hefty Cracked Pot - Belurat Gaol'))); give(D, R, i => /Belurat Gaol/.test(L[i][4])); D.title = 'Boss: Ghostflame Dragon'; if (D.area === 'Belurat Gaol') D.area = D.region;
    R.text = ['Light the grace and take the steps down on the left. A Shadow Undead ambushes you at the doorway; the room on the left has Frozen Maggot x6. Go on down to where the ground has collapsed. The doorway on the left has a Silver Horn Tender.', 'Cross the narrow path, go through the doorway ahead and jump down the hole on the right, then the hole on the left. In the storeroom is a Broken Rune. Outside it, break the crates on the right for Thawfrost Boluses, then go through the connecting room.', ...R.text]; }
  // the lava notes of Gelmir Hero's Grave stood with Lansseax, who is on the hillside
  { const D = by('fx:east-altus/gelmir-hero-s-grave:overland:2311'), R = steps.find(s => s.m.includes(idx('Ringed Finger'))), g = idx("Lansseax's Glaive"); if (!D.m.includes(g)) throw Error('dungeons: Lansseax changed'); R.text = [...D.text, ...R.text]; D.text = [say(g)]; delete D.show; D.title = "Lansseax's Glaive"; if (/Hero's Grave/.test(D.area || '')) D.area = D.region; }
  // titles that name a dungeon the thing is not in
  for (const [i, head] of [[idx('Rotten Duelist Greaves'), 'Ordina, Liturgical Town'], [L.findIndex(a => a[4] === 'Golden Seed (Ordina Liturgical Town)'), 'Ordina, Liturgical Town'], [L.findIndex(a => a[4] === 'Sanguine Noble' && a[3] === 'NPC Invaders'), 'Yelough Anix Ruins'], [idx('Furlcalling Finger Remedy - 1x Leyndell Royal Capital'), 'Leyndell, Royal Capital']]) { const s = steps.find(s => !s.journey && s.m.includes(i)); if (!s) throw Error('dungeons: no stop holds ' + (L[i] || [])[4]); s.title = head + ' · ' + base(L[i][4]); s.area = head;
    if (head.startsWith('Leyndell')) { s.text = [say(i)]; delete s.show; } } }

// ---------- a dungeon is one stop ----------
// Owner's wish, after the Stormfoot Catacombs. data/dungeon-stops.json names the stops of each and the order they are walked in. The text is the wiki's
// walk from the entrance to the end, under a heading for each part; what is not about the dungeon stays below the fold.
{ const rows = read('data/dungeon-stops.json').rows, uniq = l => [...new Set(l)], name = i => base(L[i][4]).replace(/ \(.*\)$/, '').replace(/ [A-Z]$/, ''), log = [];
  for (const r of rows) { const bad = m => { throw Error('data/dungeon-stops.json, ' + r.title + ': ' + m); }, all = r.stops.map(x => steps.find(s => s.id === x.id) || bad('no stop ' + x.id)), shown = [], below = [];
    r.stops.forEach((x, k) => { const s = all[k], out = new Set(); for (const f of x.fold || []) { const p = s.text.find(t => t.startsWith(f)); if (!p) bad('no paragraph "' + f + '"'); out.add(p); }
      const goals = s.m.filter(i => kindOf(i) === 'g' && L[i][3] !== 'Sites of Grace'), boss = goals.filter(i => L[i][3] === 'Bosses'), lead = boss.length ? boss : goals, all2 = uniq(lead.map(name)), names = / Set$/.test(all2[0]) ? all2.slice(0, 1) : all2.slice(0, 2);
      const head = '## ' + (x.head ? x.head : !goals.length ? k ? null : 'The way in' : (boss.length ? 'Boss: ' : '') + names.join(' and ')), body = s.text.filter(p => !out.has(p) && !/^(mini-)?boss( battle| fight)?:/i.test(p) && !shown.includes(p));
      if (body.length) { if (!head.endsWith('null') && !shown.includes(head)) shown.push(head); shown.push(...body); } below.push(...out); });
    const at = Math.min(...all.map(s => steps.indexOf(s))), B = all.findLast(s => s.boss) || all[0], graceStop = all.find(s => s.m.some(i => L[i][3] === 'Sites of Grace' && nrm(r.title).startsWith(nrm(base(L[i][4])).slice(0, 8)))), order = all;
    for (const k of KEYS) { const l = uniq(order.flatMap(s => s[k] || [])); if (l.length || B[k]) B[k] = l; } B.n = B.n.filter(i => !B.m.includes(i));
    // where it stands on the map: its grace, or the middle of its things when one lies too far from the grace. What lies outside goes to the stop next to it.
    const own = i => { const w = nrm(r.title.split(' · ')[0]), d = nrm(L[i][4] + ' ' + (L[i][5] || '')); return d.includes(w) || L[i][3] === 'Bosses' || Object.values(MK.drops || {}).some(l => l.includes(i)); }, P = i => [L[i][1], L[i][2]], all4 = [...B.m, ...B.n], reach = l => (x, y) => Math.max(...l.map(P).map(p => px(p[0], p[1], x, y)));
    const middle = l => { const p = l.map(P); let [x, y] = P(l[0]); for (let n = 1; n < 4000; n++) { const q = p.reduce((a, b) => px(b[0], b[1], x, y) > px(a[0], a[1], x, y) ? b : a); x += (q[0] - x) / (n + 1); y += (q[1] - y) / (n + 1); } return [+x.toFixed(5), +y.toFixed(5)]; };
    const g = graceStop && graceStop.m.find(i => L[i][3] === 'Sites of Grace'); let at2 = g != null && reach(all4)(...P(g)) <= radius ? P(g) : middle(all4); if (reach(all4)(...at2) > radius) at2 = middle(all4.filter(own)); [B.x, B.y] = at2;
    for (const k of ['m', 'n']) for (const i of [...B[k]]) if (!own(i) && px(...P(i), B.x, B.y) > radius) { const h = steps.filter(s => !all.includes(s) && !s.journey && !s.hand && !s.advice && s.map === B.map && px(...P(i), s.x, s.y) <= radius).sort((a, b) => px(...P(i), a.x, a.y) - px(...P(i), b.x, b.y))[0]; if (!h) bad('nobody near ' + L[i][4]); B[k] = B[k].filter(j => j !== i); h[k].push(i); if (k === 'm') { h.text.push(base(L[i][4]) + ': ' + L[i][5]); if (h.show) h.show = [h.show[0], h.show[1]]; } log.push('(' + L[i][4] + ' to ' + h.title + ')'); }
    B.text = uniq([...shown, ...below]); B.show = [0, shown.length]; if (!below.length) delete B.show; B.title = r.title; B.area = r.title.split(' · ')[0]; B.region = all[0].region; B.boss = all.some(s => s.boss); B.place = all.map(s => s.place).find(Boolean) || null;
    B.card = B.m.find(i => L[i][3] === 'Bosses') ?? B.card; B.imgs = uniq(order.flatMap(s => s.imgs || [])); B.links = uniq(order.flatMap(s => s.links || [])); if (!B.links.length) delete B.links; B.missBy = order.flatMap(s => s.missBy || []); if (!B.missBy.length) delete B.missBy; const miss = uniq(order.map(s => s.miss).filter(Boolean)); B.miss = miss.length ? miss.join(' ') : null;
    B.tips = order.flatMap(s => s.tips || []).filter((t, k, l) => l.findIndex(u => u.title === t.title) === k); if (!B.tips.length) delete B.tips; B.was = uniq(order.flatMap(s => s.was || [])); if (!B.was.length) delete B.was;
    for (const s of all) steps.splice(steps.indexOf(s), 1); steps.splice(at, 0, B); log.push(r.title.split(' · ')[0] + ' ' + all.length); }
  report.push('dungeons made one stop: ' + log.join(', ')); }

// ---------- Recusant Henricus on the way to the colosseum ----------
// Found by the owner. raw/redmaw/walkthrough.html: "follow the path north-northwest of the grace until you get invaded by Recusant Henricus. Kill him for
// the Hammer Talisman. Pick up Small Red Effigy and Duelist's Furled Finger from the corpse in front of the colosseum." He stood six stops after it.
{ const by = id => steps.find(s => s.id === id), H = by('fx:north-limgrave/side:recusant-henricus:2243'), F = steps.find(s => !s.journey && s.m.some(i => L[i][4] === "Duelist's Furled Finger")); if (!H || !F || steps.indexOf(H) < steps.indexOf(F) || !(F.tips || []).some(g => /Henricus/.test(g.title))) throw Error('Recusant Henricus: the stops changed');
  H.text = ["From the Warmaster's Shack grace, follow the path north-northwest until Recusant Henricus invades you. Kill him for the Hammer Talisman.", ...H.text];
  F.tips = F.tips.filter(g => !/Henricus/.test(g.title)); F.was = (F.was || []).filter(w => !(H.was || []).includes(w));
  steps.splice(steps.indexOf(H), 1); steps.splice(steps.indexOf(F), 0, H); }

// nearest grace for a stop far from the one before
// The app prints the line as "Nearest grace": the grace to travel to before walking to the stop. It must be one the
// player can stand at and walk from: a grace listed at an earlier stop (the stop's own grace is not lit yet), within
// 410 px, and not across a level or a gate. Across a level or a gate is: a grace whose own map line puts it inside
// something or behind a fight ("Site of Grace found inside Sellia Crystal Tunnel", "Accessible after defeating ..."),
// unless the stop is at that very place; and a grace of a gated area (data/gates.json, "areas") the stop is not in.
// Where no such grace exists the stop has no line (the nearest grace of all, lit or not, used to be named there).
const graces = L.flatMap((a, i) => a[3] === 'Sites of Grace' ? [i] : []), reached = new Set(); let unreached = 0, apart = 0;
const ENCLOSED = [/\b(boss|arena|after defeating|upon defeating|accessible (?:only )?after|unlocked (?:after|upon)|behind a sealed|underground|underneath|basement|(?:first|second|middle|upper|lower) floor|level \d)\b/i,
  /\b(?:inside|within)\b[^.]*\b(?:cave|tunnels?|catacombs|grave|gaol|castle|manor|tomb|grotto|hideaway|tower|keep|city|elphael|shunning-grounds|ruins of miyr)\b/i,
  /\b(?:after|by|accessed by|from) (?:descending|ascending|taking|riding|dropping down)\b[^.]*\b(?:lift|ladder|elevator)\b/i, /\bbottom of the (?:lift|tower)\b/i, /\bbelow the main elevator\b/i];
const DUNGEON = /\b(Tunnel|Cave|Catacombs|Hero's Grave|Gaol|Hideaway|Grotto|Crypt|Cellar|Chamber|Rooftop|Floor|Basement|Library)\b/;
const enclosed = i => { const d = String(L[i][5] || ''); return d.length > 12 ? ENCLOSED.some(r => r.test(d)) : DUNGEON.test(L[i][4]); };
const samePlace = (s, i) => { const g = nrm(base(L[i][4])), p = nrm(s.title.split(' · ')[0]), q = nrm(s.area || ''); return px(s.x, s.y, L[i][1], L[i][2]) <= radius || g.length > 7 && (p.includes(g) || q.includes(g) || p.length > 7 && g.includes(p)); };
const graceArea = i => AREAS.filter(a => !!a.map && MK.maps[L[i][0]] === a.map || a.names.test(base(L[i][4])) || a.names.test(placeHint(i)));
const walkable = (s, i) => { if (enclosed(i) && !samePlace(s, i)) return false; return graceArea(i).every(a => insideArea(a, s) || a.chapters && a.chapters.test(chapterOf(s))); };
steps.forEach((s, k) => { const p = steps[k - 1], own = [...s.m, ...s.n].filter(i => L[i][3] === 'Sites of Grace'); delete s.travel;
  if (p && !(s.map === p.map && px(s.x, s.y, p.x, p.y) <= 320)) {
    const lit = graces.filter(i => MK.maps[L[i][0]] === s.map && reached.has(i) && px(s.x, s.y, L[i][1], L[i][2]) < 410), pool = lit.filter(i => walkable(s, i));
    if (!lit.length) unreached++; else if (!pool.length) apart++;
    const near = pool.reduce((a, b) => a == null || px(s.x, s.y, L[b][1], L[b][2]) < px(s.x, s.y, L[a][1], L[a][2]) ? b : a, null);
    if (near != null) s.travel = L[near][4]; }
  if (s.via) { if (![...reached].some(i => L[i][4] === s.via)) throw Error('the grace ' + s.via + ' is not lit before ' + s.title); s.travel = s.via; delete s.via; }
  for (const i of own) reached.add(i); });
report.push(unreached + ' far stops are a first arrival: no grace lit before lies within 410 px, so no grace is named; ' + apart + ' more have lit graces within 410 px, but each lies across a level or a gate');

// ---------- a warning stands where its thing is ----------
// The sheet warns line by line ("this Grace Mimic is missable if ..."). A rebuilt stop used to take every warning of
// every sheet step it drew a thing from, so four Stormveil stops warned about one Grace Mimic. Now a warning goes to
// the stop that holds a thing of its line; one whose things are in no stop stays with the first stop of its sheet step.
{ const sheet = new Map(SHEET.filter(s => s.miss).map(s => [s.id, s])), all = s => KEYS.flatMap(k => s[k] || []), placed = new Set(), mine = new Map();
  const built = steps.filter(s => /^(fx|after):/.test(s.id) && (s.was || []).some(id => sheet.has(id)));
  for (const s of built) { const have = new Set(all(s)), l = [];
    for (const id of s.was) for (const e of (sheet.get(id) || {}).missBy || []) if (!e.m.length || e.m.some(i => have.has(i))) { l.push(e.t); placed.add(id + '|' + e.t); }
    mine.set(s, l); }
  for (const [id, x] of sheet) for (const e of x.missBy) if (!placed.has(id + '|' + e.t) && !steps.some(s => s.id.startsWith('after:') && e.m.some(i => all(s).includes(i)))) { const host = built.find(s => s.was.includes(id)); if (host) mine.get(host).push(e.t); }
  let was = 0, now = 0; for (const s of built) { if (s.miss) was++; s.miss = [...new Set(mine.get(s))].join(' ') || null; if (s.miss) now++; }
  // a thing that moved behind its gate into a stop of its own takes its warning along
  for (const s of steps) if (s.id.startsWith('after:') && !s.miss) { const have = new Set(all(s)), l = [...sheet.values()].flatMap(x => x.missBy.filter(e => e.m.some(i => have.has(i))).map(e => e.t)); if (l.length) s.miss = [...new Set(l)].join(' '); }
  // a warning whose things the journey plan moved to another step of the sheet (not a rebuilt stop) goes there with them
  const added = []; for (const x of SHEET) for (const e of x.missBy) { if (!e.m.length || x.journey || steps.some(s => (s.miss || '').includes(e.t) || s.journey && e.m.some(i => all(s).includes(i)))) continue; const host = steps.find(s => !s.journey && e.m.some(i => all(s).includes(i))); if (host) { host.miss = [host.miss, e.t].filter(Boolean).join(' '); added.push(`${x.id} -> "${host.title}"`); } }
  report.push(`warnings of the sheet at the stop of their own thing: ${was} rebuilt stops carried one, ${now} do now` + (added.length ? `; ${added.length} followed their things to another step: ${added.join(', ')}` : '')); }

// ---------- 2c. points of no return ----------
// The sheet says of 150 steps what closes them ("... before killing Maliketh"). Each such moment that is a step of the
// route gets "closes": the ids of the earlier stops whose note names it. The app warns there and counts what is still open.
{ const all = s => KEYS.flatMap(k => s[k] || []), has = (cat, re) => steps.find(s => !s.journey && all(s).some(i => L[i][3] === cat && re.test(L[i][4])));
  const POINTS = [
    [/kill(ing|ed)? maliketh/i, has('Bosses', /Maliketh, The Black Blade/i)],
    [/kill(ing|ed)? rykard|rykard's death/i, has('Bosses', /^Rykard, Lord of Blasphemy/)],
    [/kill(ing|ed)? godrick/i, has('Bosses', /^Godrick the Grafted/)],
    [/kill(ing|ed)? radahn|radahn festival/i, has('Bosses', /^Starscourge Radahn/)],
    [/morgott is killed|kill(ing|ed)? morgott/i, has('Bosses', /^Morgott, The Omen King/i)],
    [/kill(ing|ed)? mohg/i, has('Bosses', /^Mohg, Lord of Blood/)],
    [/burning the erdtree/i, has('Sites of Grace', /^Forge of the Giants/)],
    [/grand lift of rold/i, has('Sites of Grace', /^Grand Lift of Rold/)],
    [/giving ranni the fingerslayer blade/i, steps.find(s => s.id === 'rm:w23-45:statue')],
    [/messmer's chamber|kill(ing|ed)? messmer/i, has('Bosses', /^Messmer the Impaler/)],
    [/leda and her allies/i, steps.find(s => s.id === 'rm:d20-46')],
  ];
  // Boss order wins over the sheet's order (1b): a boss the page fights early can close stops that come later in this
  // route (Rykard closes the Volcano Manor's requests, whose last target stands in the Mountaintops; the Fingerslayer
  // Blade closes the Dung Eater Puppet). There "closes" also names those later stops, the boss's stop says first of
  // all that it can be skipped and what for, and a stop behind the last of them sends the player back to the fight.
  const SKIPPABLE = new Set(STG.skippable || []), isBoss = s => KEYS.some(k => (s[k] || []).some(i => L[i][3] === 'Bosses'));
  let n = 0; for (const [re, point] of POINTS) { if (!point) { report.push('point of no return not found in the route: ' + re); continue; }
    const at = steps.indexOf(point), mine = s => !s.journey && s !== point && s.miss && re.test(s.miss), before = steps.slice(0, at).filter(mine), seen = steps.slice(at + 1).filter(mine);
    const after = SKIPPABLE.has(point.id) || seen.length && point.game === 'base' && isBoss(point) && SKIPPABLE.has('boss:' + L[KEYS.flatMap(k => point[k] || []).find(i => L[i][3] === 'Bosses')][4]) ? seen : [];
    if (seen.length) report.push('point of no return ' + re + ' ("' + point.title + '"): ' + seen.length + ' later stops name it' + (after.length ? ' and close there' : ' (not counted: a note about what follows, not something the step closes)') + ': ' + seen.map(s => s.title).join('; '));
    const ids = [...before, ...after].map(s => s.id);
    if (ids.length) { point.closes = [...new Set([...(point.closes || []), ...ids])]; n += ids.length; }
    if (!ids.length || point.game !== 'base' || !isBoss(point)) continue;
    // what the fight closes, by name: the things of the closing stops their own warning speaks of, else the stop
    const name = s => { const hit = sentences(s.miss).filter(x => re.test(x)).join(' ').toLowerCase(), own = [...s.m].filter(i => kindOf(i) === 'g' && hit.includes(base(L[i][4]).toLowerCase())).map(i => base(L[i][4])); return own.length ? own : [s.title.replace(/^.* · /, '').replace(/ \+\d+$/, '')]; };
    const names = l => { const all = [...new Set(l.flatMap(name))]; return all.slice(0, 8).join(', ') + (all.length > 8 ? ' and ' + (all.length - 8) + ' more' : ''); };
    const line = 'You can skip this boss for now and come back: ' + (after.length ? 'defeating it closes ' + after.length + ' stop' + (after.length > 1 ? 's' : '') + ' that come' + (after.length > 1 ? '' : 's') + ' later in this route (' + names(after) + ')' + (before.length ? ' and ' + before.length + ' earlier one' + (before.length > 1 ? 's' : '') + ' (' + names(before) + ')' : '') : 'defeating it closes ' + before.length + ' earlier stop' + (before.length > 1 ? 's' : '') + ' if ' + (before.length > 1 ? 'they are' : 'it is') + ' still open (' + names(before) + ')') + '.';
    point.tips = [{ title: 'Boss order', text: [line] }, ...(point.tips || [])]; point.advice = [line, point.advice].filter(Boolean).join(' ');
    if (after.length) { const last = after.at(-1), boss = KEYS.flatMap(k => point[k] || []).find(i => L[i][3] === 'Bosses'), bn = base(L[boss][4]);
      steps.splice(steps.indexOf(last) + 1, 0, { id: 'back:' + bn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), game: 'base', region: last.region, title: 'Go back · ' + bn, map: point.map, x: point.x, y: point.y, miss: null, boss: false, m: [], n: [], imgs: [], place: null,
        text: ['Everything that needed ' + bn + ' alive is behind you now (' + names(after) + ').', 'If you skipped the fight at "' + point.title + '" (' + point.region + '), travel back and fight it now.'] });
      // the reminder stands at the fight: it names the fight's own grace to travel to, and the stop after it the lit grace it is walked to from
      const at = steps.indexOf(last) + 1, back = steps[at], nx = steps[at + 1], own = [...point.m, ...point.n].find(i => L[i][3] === 'Sites of Grace'); if (own != null) back.travel = L[own][4];
      if (nx && !nx.journey && !(nx.map === back.map && px(nx.x, nx.y, back.x, back.y) <= 320)) { const lit = new Set(steps.slice(0, at).flatMap(s => [...s.m, ...s.n]).filter(i => L[i][3] === 'Sites of Grace'));
        const near = graces.filter(i => MK.maps[L[i][0]] === nx.map && lit.has(i) && px(nx.x, nx.y, L[i][1], L[i][2]) < 410 && walkable(nx, i)).reduce((p, q) => p == null || px(nx.x, nx.y, L[q][1], L[q][2]) < px(nx.x, nx.y, L[p][1], L[p][2]) ? q : p, null);
        if (near != null) nx.travel = L[near][4]; } } }
  report.push(`${steps.filter(s => s.closes).length} points of no return carry the ${n} stops that close there`); }

// ---------- 3. write ----------
// a painting's solution is where its reward is picked up: the step's own thing, not something nearby
for (const s of steps) for (const i of [...s.n]) if (/Painting Solution$/.test(L[i][4]) || L[i][4] === "Lordsworn's Straight Sword (B)") {   // (the sword was a stop of its own at the church's second visit; the visits are one stop now)
  s.n = s.n.filter(j => j !== i); s.m.push(i); }
for (const s of steps) { delete s.hand; delete s.missBy; }
// a stop made of several sheet steps does not say the same warning once per step
for (const s of steps) if (s.miss) s.miss = [...new Set(sentences(spaces(s.miss)))].join(' ');
// A wiki section that serves two chapters was written out in full at both visits (Warmaster's Shack at step 17 and
// again at 137). The later visit keeps the paragraphs that name its own things; what the earlier stop already said is
// not said again. A stop left with nothing says what the sheet and the map say (below).
{ const key = paraKey, seen = new Set(), nm = i => plainName(L[i][4]); let n = 0, at = 0;
  for (const s of steps) { if (!s.id.startsWith('fx:')) continue; const own = ['m', 'sell', 'farm'].flatMap(k => s[k] || []).map(nm).filter(x => x.length > 3), full = s.text; let d = 0;
    s.text = s.text.map(p => { if (p.length <= 80 || p.startsWith('## ')) return p; const k = key(p); if (!seen.has(k)) { seen.add(k); return p; } if (own.some(x => p.toLowerCase().includes(x))) return p; d++; return ''; });
    if (d) { n += d; at++; s.full = full; } }
  report.push(`walkthrough paragraphs an earlier stop already shows, not repeated: ${n} at ${at} stops`); }
// What the saved pages carry besides the walkthrough (tools/debris.mjs) is in no text that is written, and nothing
// has a space before its full stop. "show" (the fold) is counted in paragraphs, so it follows what was taken out.
{ let gone = 0, bare = 0, back = 0; const fill = s => { const tip = [...new Set((s.tips || []).flatMap(x => x.text))].slice(0, 6); return tip.length ? tip : KEYS.flatMap(k => s[k] || []).filter(i => L[i][5]).slice(0, 6).map(i => L[i][4] + ': ' + L[i][5]); };
  for (const a of L) if (typeof a[5] === 'string') a[5] = a[5].replace(/[ \t]+([,.;:!?])(?=\s|$)/g, '$1');
  for (const s of steps) {
    let t = s.text.map(p => p && scrub(p)); t = t.map((p, i) => p && p.startsWith('## ') && (t.slice(i + 1).find(Boolean) || '## ').startsWith('## ') ? '' : p);
    gone += t.filter((p, i) => !p && s.text[i]).length;
    if (s.show) { const at = k => t.slice(0, k).filter(Boolean).length, a = at(s.show[0]), b = at(s.show[1]), n = t.filter(Boolean).length; if (a === 0 && b >= n || a >= b) delete s.show; else s.show = [a, b]; }
    s.text = t.filter(Boolean);
    if (s.tips) { s.tips = s.tips.map(x => ({ title: x.title, text: scrubList(x.text) })).filter(x => x.text.length); if (!s.tips.length) delete s.tips; }
    if (s.place) { s.place.walk = scrubList(s.place.walk); s.place.notes = scrubList(s.place.notes); }
    if (s.advice) s.advice = spaces(s.advice);
    if (!s.text.length) { s.text = fill(s).map(scrub).filter(Boolean); delete s.show; if (s.text.length) bare++; else if (s.full) { s.text = scrubList(s.full); back++; } }   // nothing else to read: the repeated text stays
    delete s.full;
  }
  report.push(`page furniture taken out of the written text: ${gone} paragraphs; ${bare} stops left without wiki text say what the sheet and the map say, ${back} keep a repeated text for want of any other`); }
// A screenshot of the world map ("...-map-elden-ring-wiki-guide") is dim and says less than the live map every step
// has: it is never the first picture. With other pictures it goes last; alone, it is left out.
{ const isMap = f => /(^|-)(full-|location-)?map-(elden|guides)|^map-location-/.test(f); let last = 0, out = 0;
  for (const s of steps) { const maps = (s.imgs || []).filter(isMap); if (!maps.length) continue; const rest = s.imgs.filter(f => !isMap(f));
    if (rest.length) { if (isMap(s.imgs[0])) last++; s.imgs = [...rest, ...maps]; } else { s.imgs = []; out += maps.length; } }
  report.push('world-map screenshots: ' + last + ' no longer the first picture of their stop, ' + out + ' left out where they were the only picture'); }
// a legacy dungeon's title banner (800 x 80) is no picture of a place: cut to the picture box it shows four letters
{ const sharp = (await import('sharp')).default, wide = new Set(), files = new Set(steps.flatMap(s => [...(s.imgs || []), ...(s.place && s.place.img ? [s.place.img] : [])]));
  for (const f of files) { try { const m = await sharp('app/walk/' + f).metadata(); if (m.width > m.height * 5) wide.add(f); } catch { } }
  let n = 0; for (const s of steps) { const k = (s.imgs || []).length; if (k) { s.imgs = s.imgs.filter(f => !wide.has(f)); n += k - s.imgs.length; } if (s.place && wide.has(s.place.img)) { delete s.place.img; n++; } }
  report.push(`title banners (wider than 5:1) not shown as pictures: ${wide.size} files, ${n} uses`); }
// ---------- titles a reader can tell apart ----------
// Jump to lists stops by title. (a) A stop that holds only a grace the section's words do not speak of is named after
// that grace and says the map's line for it first. (b) A title does not name a map location the stop is far from when
// another one is right there. (c) No two stops share a title: the thing's own place ("Golden Seed (Dragonbarrow)"),
// then what the stop is for, then the chapter, then the visit.
// First: a step kept from the sheet that is named after a thing another step holds now (its own copy was an alias, or
// moved behind a gate) is named after what it still holds.
{ const holder = new Map(); steps.forEach(s => { for (const i of [...s.m, ...s.n]) holder.set(L[i][4], s); });
  for (const s of steps) { if (/^fx:/.test(s.id) || !s.m.length) continue; const h = holder.get(s.title); if (h && h !== s && ![...s.m, ...s.n, ...(s.sell || []), ...(s.farm || [])].some(i => L[i][4].startsWith(s.title))) s.title = L[s.m[0]][4]; } }
{ const everything = s => KEYS.flatMap(k => s[k] || []), LOCN = LOCS.filter(i => nrm(base(L[i][4])).length > 7);
  const dTo = (i, s) => MK.maps[L[i][0]] === s.map ? px(L[i][1], L[i][2], s.x, s.y) : Infinity;
  const nameOf = j => (L[j][3] === 'Bosses' ? 'Boss: ' : L[j][3] === 'NPCs' ? 'Talk to ' : '') + base(L[j][4]);
  const suffix = j => { const m = L[j][4].match(/\s+-\s+(.*)$/) || L[j][4].match(/\(([^)]*)\)\s*$/); return m ? m[1].replace(/[()]/g, '').replace(/^\d+x\s+/, '').trim() : null; };
  const goalsOf = s => [...s.m, ...s.n].filter(i => kindOf(i) === 'g' || L[i][3] === 'NPCs' && s.m.includes(i));
  const lead = s => { const g = s.m.filter(i => kindOf(i) === 'g' || L[i][3] === 'NPCs'); return g.find(i => L[i][3] === 'Bosses') ?? g.find(i => L[i][3] !== 'Sites of Grace') ?? g[0]; };
  let nGrace = 0, nFar = 0, nSame = 0;
  for (const s of steps) { if (!s.id.startsWith('fx:') || s.journey) continue;
    const goals = goalsOf(s), words = s.text.join(' ').toLowerCase();
    if (goals.length && goals.every(i => L[i][3] === 'Sites of Grace') && !goals.some(i => nrm(s.title).includes(nrm(base(L[i][4])))) && !goals.some(i => words.includes(base(L[i][4]).toLowerCase()))) {
      const g = s.m.find(i => L[i][3] === 'Sites of Grace') ?? goals[0], at = s.title.indexOf(' · '), tail = at >= 0 && /^ · (Farm|Buy): /.test(s.title.slice(at)) ? s.title.slice(at) : '';
      s.title = base(L[g][4]).replace(/\.$/, '') + tail; nGrace++;
      const line = goals.filter(i => L[i][5]).map(i => base(L[i][4]).replace(/\.$/, '') + ': ' + L[i][5]); if (line.length) { s.text = [...line, ...s.text]; if (s.show) s.show = [0, s.show[1] + line.length]; } }
    const t = nrm(s.title), mine = everything(s).flatMap(i => [nrm(L[i][4]), nrm(base(L[i][4]))]).filter(m => t.includes(m)), where = nrm(chapterOf(s) + ' ' + s.region);
    const named = LOCN.filter(i => { const n = nrm(base(L[i][4])); return t.includes(n) && !where.includes(n) && !mine.some(m => m.includes(n) && m !== n); });
    if (!named.length || named.some(i => dTo(i, s) <= 2 * radius)) continue;
    const near = LOCN.filter(i => !named.includes(i) && dTo(i, s) <= radius).sort((a, b) => dTo(a, s) - dTo(b, s))[0]; if (near == null) continue;
    const said = nrm(s.text.join(' ')).includes(nrm(base(L[near][4]))), at = s.title.indexOf(' · '), l = lead(s), what = l != null ? nameOf(l) : null;
    if (at < 0) { if (said) s.title = base(L[near][4]) + (what && !nrm(base(L[near][4])).includes(nrm(what)) ? ' · ' + what : ''); else if (what) s.title = what; else continue; }
    else if (named.some(i => nrm(s.title.slice(0, at)).includes(nrm(base(L[i][4]))))) s.title = said ? base(L[near][4]) + s.title.slice(at) : s.title.slice(at + 3); else continue;
    nFar++; }
  // ---------- headings that are not the stop's place (tools/headings.mjs) ----------
  // The line under a title ("area") was the heading of the wiki section the stop was cut from, and the title began with
  // it where the builder had found no place. A heading that says what a section does ("Exploring Altus Plateau"), whom
  // it is about ("Boss: Night's Cavalry"), or that names a place the stop is not at ("Ainsel River Main" for a stop in
  // Deeproot Depths) is no place to stand under a title: the line becomes the named location the stop is at (the one
  // the heading itself names when it is here; else the nearest within reach; else the stop's own grace), or the chapter.
  // A title that began with such a heading is named like every other stop: that place, then what the stop is for.
  let nArea = 0, nHead = 0; const headLog = [];
  { const J = headingJudge(MK, radius), CHAPTERS = new Set(steps.map(s => nrm(J.chapter(s))));
    for (const s of steps) { const h = s.area; if (!h) continue; const doing = J.doing(h), whom = !doing && J.whom(h), far = !doing && !whom && J.far(h, s); if (!doing && !whom && !far) continue;
      const inHead = J.named(h, s), near = J.nearest(h, s), words = nrm(s.title + ' ' + s.text.join(' ') + ' ' + everything(s).map(i => L[i][4]).join(' ')), ownGrace = s.m.find(i => L[i][3] === 'Sites of Grace');
      // maps lie on top of each other (the sewers under Leyndell, the Abyssal Woods under the Jagged Peak): a location the
      // heading does not name counts only if the stop speaks of it, in its text or in the name of one of its things
      // the heading's own place stands unless it is out of the stop's reach and the stop itself speaks of a nearer one (the Ravine-Veiled Village stretch of "Exploring Altus Plateau" lies under the plateau's grace)
      const said = near != null && words.includes(nrm(base(L[near][4]))), hd = inHead != null ? J.d(inHead, s) : Infinity;
      // the stop's own things say they are in the chapter ("Euporia - Enir-Ilim" under the heading "Belurat Tower Settlement Section"): then the heading's other place is not where it is
      const chName = nrm(J.chapter(s)), hName = inHead != null ? nrm(base(L[inHead][4])) : '', mine = nrm(everything(s).map(i => L[i][4] + ' ' + L[i][5]).join(' ')), ownCh = !whom && chName.length > 7 && hd <= 2 * radius && hName !== chName && CHAPTERS.has(hName) && mine.includes(chName) && !mine.includes(hName);   // the heading names another chapter of the route
      // ... or the nearest place the stop speaks of is the very chapter the plan put it in
      const inChap = said && nrm(base(L[near][4])) === nrm(J.chapter(s));
      const at = inChap ? near : ownCh ? null : hd <= 2 * radius && !(said && hd > radius && J.d(near, s) < hd) ? inHead : said ? near : ownGrace ?? null;
      const place = at != null ? base(L[at][4]).replace(/\.$/, '') : null, was = [s.title, s.area];
      if (doing || far) { const cut = s.title.indexOf(' · '), head = cut < 0 ? s.title : s.title.slice(0, cut);
        if (nrm(head) === nrm(h)) { const l = lead(s), more = l == null ? 0 : goalsOf(s).filter(i => s.m.includes(i) && i !== l && L[i][3] !== 'Sites of Grace').length;
          let what = cut >= 0 ? s.title.slice(cut + 3) : l != null ? nameOf(l) + (more ? ' +' + more : '') : s.m.length ? base(L[s.m[0]][4]) : null;
          if (!place && l != null && /^Map( \+\d+)?$/.test(what || '')) what = L[l][4] + what.slice(3);   // "Map" alone says nothing
          const t = what ? (place && !nrm(what).includes(nrm(place)) ? place + ' · ' + what : what) : place; if (t && t !== s.title) { s.title = t; nHead++; } } }
      // a title that already leads with a named place says where the stop is: the line under it is then that place or the chapter, never a second place
      const lead0 = s.title.includes(' · ') ? s.title.slice(0, s.title.indexOf(' · ')) : null, clash = place && lead0 && J.isPlace(lead0) && !nrm(lead0).includes(nrm(place)) && !nrm(place).includes(nrm(lead0));
      const own = clash ? J.named(lead0, s) : null, a = clash ? (own != null && J.d(own, s) <= 2 * radius ? lead0 : s.region) : place ?? s.region; if (a !== s.area) { s.sect = s.area; s.area = a; nArea++; }   // sect: the section of the walkthrough the text was cut from; the app does not show it, the validator groups by it
      if (was[0] !== s.title || was[1] !== s.area) headLog.push([s.id, was[0], s.title, was[1], s.area, doing ? 'says what the section does' : whom ? 'names a fight or a person' : 'names a place the stop is not at']); }
    // the wiki also names stretches after parts of a place that are no pin of the map ("The Great Hall", "Avenue Balcony Site") and lets them run on:
    // a stop whose title leads with the named place it stands at keeps such a line only if the line is that place; else the chapter stands there
    for (const s of steps) { const h = s.area; if (!h || h === s.region) continue; const cut = s.title.indexOf(' · '), head = cut < 0 ? s.title : s.title.slice(0, cut); if (!J.isPlace(head)) continue;
      const p = J.named(head, s); if (p == null || J.d(p, s) > 2 * radius || nrm(head).includes(nrm(h)) || nrm(h).includes(nrm(head))) continue;
      const q = J.isPlace(h) ? J.named(h, s) : null; if (q != null && J.d(q, s) <= 2 * radius) continue;
      headLog.push([s.id, s.title, s.title, h, s.region, 'the title names the place the stop is at, the line another']); s.sect = s.sect || h; s.area = s.region; nArea++; } }
  // a stop that holds nothing but drops to farm says so, like the pieces of a split stop do
  for (const s of steps) if (!s.m.length && !s.n.length && !(s.sell || []).length && (s.farm || []).length && !/(Farm|Buy): /.test(s.title)) s.title += ' · Farm: ' + base(L[s.farm[0]][4]) + (s.farm.length > 1 ? ' +' + (s.farm.length - 1) : '');
  fs.writeFileSync('data/headings-report.json', JSON.stringify(headLog, null, 0).replace(/\],\[/g, '],\n['));
  // Up to here a title counts what else the stop holds ("Farm: Lordsworn's Shield +8"). In this game "+8" is an upgrade level, so the
  // count goes; the "+1" of a name ("Pearldrake Talisman +1") stays. Before the titles are told apart, so two that become equal are.
  { let n = 0;
    for (const s of steps) if (/ \+\d+$/.test(s.title) && !everything(s).some(i => s.title.endsWith(base(L[i][4])))) { s.title = s.title.replace(/ \+\d+$/, ''); n++; }
    report.push(n + ' titles no longer count what else the stop holds'); }
  const groups = () => { const g = new Map(); for (const s of steps) (g.get(s.title) || g.set(s.title, []).get(s.title)).push(s); return [...g.values()].filter(l => l.length > 1); };
  nSame = groups().reduce((n, l) => n + l.length, 0);
  const place = () => { for (const l of groups()) for (const s of l) { const c = [...s.m, ...s.n, ...(s.sell || []), ...(s.farm || [])].filter(i => suffix(i) && s.title.includes(base(L[i][4]))).sort((a, b) => base(L[b][4]).length - base(L[a][4]).length)[0]; if (c == null) continue;
    const b = base(L[c][4]); let sf = suffix(c); if (!sf || nrm(s.title).includes(nrm(sf))) continue; const at = s.title.lastIndexOf(b);
    { const w = sf.split(' '); let k = w.length; while (k > 0 && !nrm(s.title).includes(nrm(w.slice(0, k).join(' ')))) k--; if (k && k < w.length && nrm(w.slice(0, k).join(' ')).length > 5) sf = w.slice(k).join(' '); } s.title = s.title.slice(0, at + b.length) + ' (' + sf + ')' + s.title.slice(at + b.length); } };
  const tag = (t, x) => t + ' (' + x + ')';
  place();
  for (const l of groups()) for (const s of l) { if (s.title.includes(' · ')) continue; const p = lead(s); if (p == null || nrm(s.title).includes(nrm(base(L[p][4])))) continue; s.title += ' · ' + nameOf(p); }
  place();
  for (const l of groups()) { const ch = new Set(l.map(chapterOf)); if (ch.size < 2) continue; for (const s of l) if (!nrm(s.title).includes(nrm(chapterOf(s))) && l.filter(x => chapterOf(x) === chapterOf(s)).length < l.length) s.title = tag(s.title, chapterOf(s).replace(/\s*\(([^)]*)\)/g, ', $1')); }
  // still the same (two Ulcerated Tree Spirits in one chapter): the named place on the map each one is nearest to
  for (const l of groups()) { const nearest = s => LOCS.filter(i => dTo(i, s) <= 400 && !nrm(s.title).includes(nrm(base(L[i][4])))).sort((a, b) => dTo(a, s) - dTo(b, s))[0], n = l.map(nearest); if (new Set(n.map(i => i == null ? '' : base(L[i][4]))).size < l.length) continue; l.forEach((s, k) => { s.title = tag(s.title, 'near ' + base(L[n[k]][4])); }); }
  for (const l of groups()) l.forEach((s, k) => { if (k) s.title = tag(s.title, String(k + 1)); });   // two different things of one name at one place: numbered
  report.push('headings: ' + nArea + ' lines under a title and ' + nHead + ' titles no longer carry a section heading that is not the stop\'s place (data/headings-report.json)');
  report.push('titles: ' + nGrace + ' grace-only stops named after their grace, ' + nFar + ' no longer name a far location, ' + nSame + ' stops shared a title and ' + groups().reduce((n, l) => n + l.length, 0) + ' do now'); }
const ids = new Set(); for (const s of steps) { if (ids.has(s.id)) throw Error('step id twice: ' + s.id); ids.add(s.id); }
MK.key = {}; L.forEach((a, i) => { if (a.slice(0, 3).join('_') !== before[i]) MK.key[i] = before[i]; });
// a marker an earlier builder placed elsewhere than last time (a thing of the sheet that follows the marker it comes with)
// keeps the name it had in the app's data before this build, so its saved tick still finds it
// (the earlier builders rewrite the app's marker file, so the names of the last build are kept in a file of their own: [title, name] per marker)
const NAMES = 'data/marker-names.json';
if (fs.existsSync(NAMES)) { const prev = read(NAMES); if (prev.length === L.length) L.forEach((a, i) => { const p = prev[i]; if (p && p[0] === a[4] && p[1] !== a.slice(0, 3).join('_') && MK.key[i] === undefined) MK.key[i] = p[1]; }); }
delete MK.key[HAMMER];   // an old tick came with the boss that does not drop it: it is not carried over
fs.writeFileSync(NAMES, JSON.stringify(L.map((a, i) => [a[4], MK.key[i] || a.slice(0, 3).join('_')])));
MK.refs = refs; MK.radius = radius;
// data/boss-order.json: every boss of the first journey's base game, its stage on the wiki's Game Progress Route and the words it rests on
{ const rows = []; for (const s of steps) { if (s.journey || s.game !== 'base') continue; for (const i of KEYS.flatMap(k => s[k] || [])) if (L[i][3] === 'Bosses' && bossStage.has(i)) rows.push({ marker: i, title: L[i][4], stage: STG.stages[bossStage.get(i)].key, ...bossWhy.get(i) }); }
  rows.sort((a, b) => bossStage.get(a.marker) - bossStage.get(b.marker));
  const out = { about: 'Written by tools/build-journey.mjs from data/stages.json and ' + STG.page + '. For every boss of the base game in the first journey: the stage of the wiki\'s Game Progress Route it is fought in, and why: a line of the page that names the boss or its place in that stage\'s section, or the region its place lies in. tools/validate-route.mjs fails when the route\'s bosses do not come in this order. Shadow of the Erdtree keeps its place after Mohg and is not listed.',
    stages: STG.stages.map((st, n) => ({ n, key: st.key, name: st.name, heading: st.heading, source: st.source, chapters: st.chapters })), bosses: rows };
  fs.writeFileSync('data/boss-order.json', JSON.stringify(out, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  report.push(rows.length + ' bosses in data/boss-order.json: ' + rows.filter(r => r.page).length + ' placed by a line of the page, ' + rows.filter(r => !r.page).length + ' by the region of their place');
  report.push(strippedAdvice.length + ' pieces of rune-boost, overlevelling or cheese advice taken out:', ...strippedAdvice.map(x => '   ' + x)); }
fs.writeFileSync('app/data/route.json', JSON.stringify(steps));
fs.writeFileSync('app/data/markers.json', JSON.stringify(MK));
fs.writeFileSync('data/journey-report.txt', report.join('\n') + '\n');
console.log(steps.length, 'steps |', Object.keys(MK.key).length, 'markers moved (old save names kept) |', refs.length, 'map references');
console.log(report.slice(0, 40).join('\n'));
