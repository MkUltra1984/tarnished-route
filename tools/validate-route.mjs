// Validates the built route (PLAN.md, "Validation on every rebuild"). Run after node tools/build-journey.mjs:
//
//   node tools/validate-route.mjs            writes data/validation-report.txt, prints the count of every check
//   node tools/validate-route.mjs --strict   the same, and exit code 1 if a HARD check fails (tools/test-validate.cjs)
//
// Reads app/data/route.json, app/data/markers.json, app/data/cards.json, data/route-redmaw.json, data/gates.json.
// Three kinds of checks:
//   HARD  the files contradict themselves (wrong map, thing listed twice, missing picture ...). These fail the test.
//   SOFT  something a person should look at (backtracking, a thing listed before what opens the way to it).
//   CHECK needs the game: an automated pass cannot prove terrain access, event triggers or drop availability.
// Gates come from two places: data/gates.json (kept by hand, each row with the saved wiki text it was read from) and
// the marker descriptions themselves ("Dropped by <boss>", "unlocked using the <key>"), matched by name: "derived".
import fs from 'node:fs';
import { headingJudge } from './headings.mjs';
import { sheetPlaceMismatches } from './sheet-places.mjs';
import { CHECKS as DEBRIS, plainName, paraKey, sentences } from './debris.mjs';
const reachesGrace = (text, g) => sentences(text).some(t => { const w = t.toLowerCase(); return (w.includes(g + ' site of grace') || w.includes(g + ' grace')) && !new RegExp('\\b(below|beneath|under|above)\\s+(the\\s+)?' + g.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).test(w) && !/\b(defeat|defeated|defeating|kill|killed|killing|unlock|unlocked|unlocks|beating|beaten)\b/.test(w); });

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const route = read('app/data/route.json'), MK = read('app/data/markers.json'), sheet = read('data/route-redmaw.json');
const CARDS = fs.existsSync('app/data/cards.json') ? read('app/data/cards.json') : { by: {}, pages: {} };
const GATES = fs.existsSync('data/gates.json') ? read('data/gates.json').gates : [];
const L = MK.list, radius = MK.radius || 112;
const KEYS = ['m', 'n', 'sell', 'farm'];
const all = s => KEYS.flatMap(k => s[k] || []);
const px = (ax, ay, bx, by) => 8192 * Math.hypot(ax - bx, ay - by);
const kind = i => MK.cats[L[i][3]]?.kind;
const base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
const chapter = s => s.region.split(' · meeting')[0];
const no = k => String(k + 1).padStart(4);
const label = k => `step ${no(k)} "${route[k].title}" [${chapter(route[k])}]`;

// width and height of a JPEG, read from its header (no image library needed here)
const jpegSize = f => { let b; try { b = fs.readFileSync(f); } catch { return null; } let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xFF) { i++; continue; } const m = b[i + 1]; if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; if (m === 0xD8 || m === 0x01 || m >= 0xD0 && m <= 0xD7) { i += 2; continue; } i += 2 + b.readUInt16BE(i + 2); } return null; };

const checks = [];   // { level, name, why, rows, ok }
// data/validation-accepted.json: findings a person has read and explained. { check: start of the check's name, match: text
// of the row, why: the reason }. An explained row is listed with its reason and not counted; an entry that matches
// nothing any more is reported, so the file cannot go stale.
const ACCEPT = fs.existsSync('data/validation-accepted.json') ? read('data/validation-accepted.json').accepted : [], used = new Set();
const add = (level, name, why, rows) => { const open = [], ok = [];
  for (const r of rows) { const a = level === 'INFO' ? null : ACCEPT.find(a => name.startsWith(a.check) && r.includes(a.match)); if (a) { used.add(a); ok.push(r + '\n        explained: ' + a.why); } else open.push(r); }
  checks.push({ level, name, why, rows: open, ok }); };

// ---------------------------------------------------------------- 1. structure
{ const ids = new Set(), twice = [], shape = [], badIndex = [], inTwo = [], wrongMap = [], far = [], card = [], show = [], second = [];
  const where = new Map();
  route.forEach((s, k) => {
    if (ids.has(s.id)) twice.push(`${label(k)}: id ${s.id}`); ids.add(s.id);
    if (!s.title || !s.region || !s.map || !Array.isArray(s.text) || !Array.isArray(s.imgs) || !Array.isArray(s.m) || !Array.isArray(s.n) || typeof s.x !== 'number' || typeof s.y !== 'number') shape.push(label(k) + ': a field is missing (title, region, map, x, y, text, imgs, m, n)');
    if (!MK.maps.includes(s.map)) wrongMap.push(`${label(k)}: map "${s.map}" does not exist`);
    for (const key of KEYS) for (const i of s[key] || []) {
      if (!Number.isInteger(i) || !L[i]) { badIndex.push(`${label(k)}: ${key} holds marker ${i}, which does not exist`); continue; }
      if (where.has(i)) inTwo.push(`${L[i][4]} (${L[i][3]}, marker ${i}): ${label(where.get(i))} and ${label(k)}`); else where.set(i, k);
      if (MK.maps[L[i][0]] !== s.map) wrongMap.push(`${label(k)}: ${L[i][4]} lies on "${MK.maps[L[i][0]]}", the step on "${s.map}"`);
      else { const d = px(s.x, s.y, L[i][1], L[i][2]); if (d > radius + 1 && !Object.entries(MK.drops || {}).some(([b, l]) => l.includes(i) && s.m.includes(+b))) far.push(`${label(k)}: ${L[i][4]} is ${Math.round(d)} px away (limit ${radius})`); }
      if (L[i][3] === 'NPCs' && (key === 'sell' || key === 'farm')) shape.push(`${label(k)}: the person ${L[i][4]} is listed under "${key}"`);
    }
    if (s.card != null && !(s.m || []).includes(s.card)) card.push(`${label(k)}: card ${s.card} (${L[s.card]?.[4] ?? 'no such marker'}) is not one of the step's main things`);
    if (s.show && !(Array.isArray(s.show) && s.show.length === 2 && s.show[0] >= 0 && s.show[0] < s.show[1] && s.show[1] <= s.text.filter(p => true).length)) show.push(`${label(k)}: show = ${JSON.stringify(s.show)} with ${s.text.length} paragraphs`);
  });
  const j2 = route.findIndex(s => s.journey === 2);
  if (j2 >= 0) route.slice(j2).forEach((s, k) => { if (s.journey !== 2) second.push(`${label(j2 + k)} follows a second-journey step but is not one`); });
  add('HARD', 'step id used twice', 'Saved progress is stored by step id.', twice);
  add('HARD', 'step with a missing field', '', shape);
  add('HARD', 'marker that does not exist', '', badIndex);
  add('HARD', 'thing listed in two steps', 'Duplicated objective: it would be ticked in one place and stay open in the other.', inTwo);
  add('HARD', 'thing on another map than its step', '', wrongMap);
  add('HARD', `thing further than ${radius} px from its step`, 'A distant pickup: the step would send the player somewhere it does not describe.', far);
  add('HARD', 'card picture that is not a main thing of the step', '', card);
  add('HARD', 'fold range outside the text', 'route.json "show" = [from, to) must lie inside the step\'s paragraphs.', show);
  add('HARD', 'first-journey step after the second journey began', '', second);

  // nothing lost against the sheet's route; no objective demoted to a map reference; aliases
  const assigned = new Set(where.keys()), raw = new Set(sheet.flatMap(all)), lost = [], demoted = [], alias = [], refsTwice = [];
  const known = new Set([...assigned, ...(MK.refs || []), ...(MK.hold || []), ...Object.keys(MK.alias || {}).map(Number)]);
  for (const i of raw) if (!known.has(i)) lost.push(`${L[i]?.[4]} (${L[i]?.[3]}, marker ${i}) was in the sheet's route and is nowhere now`);
  for (const i of known) if (!raw.has(i)) lost.push(`${L[i]?.[4]} (${L[i]?.[3]}, marker ${i}) is in the built route but not in the sheet's`);
  for (const i of MK.refs || []) { if (assigned.has(i)) refsTwice.push(`${L[i][4]} (marker ${i}) is a map reference and also in ${label(where.get(i))}`); if (kind(i) === 'g') demoted.push(`${L[i][4]} (${L[i][3]}, marker ${i}) is an objective but only a map reference`); }
  for (const [a, b] of Object.entries(MK.alias || {})) {
    if (!L[a] || !L[b]) alias.push(`alias ${a} -> ${b}: no such marker`);
    else { if (assigned.has(+a)) alias.push(`${L[a][4]} (marker ${a}) is an alias of marker ${b} and still listed in ${label(where.get(+a))}: one item, two ticks`);
      if (MK.alias[b] != null) alias.push(`alias ${a} -> ${b} -> ${MK.alias[b]}: a chain`);
      if (!assigned.has(b) && !(MK.hold || []).includes(b) && !(MK.refs || []).includes(b)) alias.push(`${L[a][4]} (marker ${a}) is an alias of ${L[b][4]} (marker ${b}), which is nowhere in the route`); }
  }
  add('HARD', 'thing lost or added against the sheet\'s route', 'Every marker of data/route-redmaw.json must be in a step, a map reference, held for the Roundtable, or an alias.', lost);
  add('HARD', 'objective demoted to a map reference', '', demoted);
  add('HARD', 'map reference that is also in a step', '', refsTwice);
  add('HARD', 'alias of one unique item ticked twice, or broken alias', '', alias);

  // pictures and references
  const walk = new Set(fs.existsSync('app/walk') ? fs.readdirSync('app/walk') : []), cardFiles = new Set(fs.existsSync('app/cards') ? fs.readdirSync('app/cards') : []);
  const icons = new Set(fs.existsSync('app/icons') ? fs.readdirSync('app/icons') : []);
  const noImg = [], noIcon = [], noCardFile = [], wasBad = [], empty = [], bare = [];
  const sheetIds = new Set(sheet.map(s => s.id));
  route.forEach((s, k) => {
    for (const f of s.imgs) if (!walk.has(f)) noImg.push(`${label(k)}: app/walk/${f}`);
    for (const w of s.was || []) if (!sheetIds.has(w) && !/^(local|altar|arrival|rm:extra):/.test(w) && !/^(altar|arrival):/.test(w)) wasBad.push(`${label(k)}: "was" names ${w}, which is no step of the sheet's route`);
    const goals = [...s.m, ...s.n].filter(i => L[i] && (kind(i) === 'g' || L[i][3] === 'NPCs')), words = s.text.join('').length + (s.advice || '').length + (s.tips || []).reduce((n, t) => n + t.text.join('').length, 0);
    if (!all(s).length && !words) empty.push(label(k) + ': nothing to do and nothing to read');
    else if (!goals.length && !/(^| · )(Farm|Buy): /.test(s.title)) bare.push(`${label(k)}: no objective and no person (${all(s).length} other things, ${words} characters of text)`);
  });
  for (const [c, v] of Object.entries(MK.cats)) if (!icons.has(v.f + '.png')) noIcon.push(`category ${c}: app/icons/${v.f}.png`);
  const pages = new Set(); for (const p of Object.values(CARDS.pages || {})) if (p.img) { if (!cardFiles.has(p.img)) pages.add(p.img); }
  for (const f of pages) noCardFile.push('app/cards/' + f);
  add('HARD', 'walkthrough picture missing in app/walk', '', noImg);
  add('HARD', 'category icon missing in app/icons', '', noIcon);
  add('HARD', 'card picture named in cards.json but missing in app/cards', 'The app shows cards/<img> for a thing whose title is in cards.json "by".', noCardFile);
  add('HARD', 'step with nothing to do and nothing to read', '', empty);
  add('SOFT', '"was" id that is no step of the sheet', 'Old saves are carried over through "was"; an unknown id is ignored by the app.', wasBad);
  add('SOFT', 'step without an objective or a person', 'Only things to gather, or a note. A stop titled "Farm:" or "Buy:" says what it is for and is not counted.', bare);
  // titles: Jump to lists steps by title
  { const seenT = new Map(), same = []; route.forEach((s, k) => { if (seenT.has(s.title)) same.push(label(k) + ': the title is also that of step ' + (seenT.get(s.title) + 1)); else seenT.set(s.title, k); });
    add('HARD', 'title used by two steps', 'The builder tells same-named stops apart (place of the thing, what the stop is for, chapter, number).', same); }
  // titles and the line under them: a place, never the wiki's section heading that is none (tools/headings.mjs)
  { const J = headingJudge(MK, radius), t1 = t => /[a-z]/.test(t) ? t : t.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(The|Of|And|To|A)\b/g, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase());
    // the headings that are actually in the two saved walkthroughs
    const HEADS = new Map(read('data/route-fextra.json').map(f => [J.flat(t1(f.title)), t1(f.title)])), rows = [], away = [];
    route.forEach((s, k) => { const hh = HEADS.get(J.flat(s.title.split(' · ')[0]));
      if (hh && J.doing(hh)) rows.push(label(k) + ': the title begins with the section heading "' + hh + '"');
      if (!s.area || s.area === s.region || s.area === chapter(s)) return;
      if (J.doing(s.area) || J.whom(s.area)) rows.push(label(k) + ': the line under the title is the section heading "' + s.area + '"');
      else if (J.far(s.area, s)) away.push(label(k) + ': the line under the title names ' + s.area + ', ' + Math.round(J.d(J.named(s.area, s), s)) + ' px away'); });
    add('HARD', 'title or line under it that is a section heading, not a place', 'Headings that say what a section does ("Exploring ...", "Completing ...", "How to get to ...", "Taking a detour ...") or whom it is about ("Boss: ...", "Talk to ..."): ' + [...HEADS.values()].filter(h => J.doing(h)).length + ' and ' + [...HEADS.values()].filter(h => !J.doing(h) && J.whom(h)).length + ' of the ' + HEADS.size + ' headings in the saved walkthroughs. tools/build-journey.mjs names such a stop after the place it is at.', rows);
    add('HARD', 'line under a title that names a place the stop is not at', 'More than 600 px from that place, or more than twice a stop\'s reach from it while another named location lies within reach.', away); }
  // the sheet's lines against the markers they were matched to (tools/sheet-places.mjs)
  { const lines = fs.existsSync('data/sheet-lines.json') ? read('data/sheet-lines.json') : {}, picks = fs.existsSync('data/sheet-picks.json') ? read('data/sheet-picks.json').rows : [];
    const hits = sheetPlaceMismatches({ steps: sheet, lines, MK: read('data/markers-base.json'), picks });
    add('HARD', 'line of the sheet matched to a same-named marker at another place than the line names', 'A same-named marker stands where the line is (or its own wiki line names the place the sheet names). Tie the line to its marker in data/sheet-picks.json, with the saved text it was read from. ' + picks.length + ' lines are tied.', hits.map(h => h.step + ' [' + h.region + '] "' + h.line.slice(0, 140) + '": has ' + h.title + ' (' + Math.round(h.far * 8192) + ' px from the line), ' + h.betterTitle + ' ' + h.why + ' (' + Math.round(h.nearBetter * 8192) + ' px)'));
    const bad = picks.filter(r => !r.why || !r.source || !(r.marker || r.none)).map(r => '"' + String(r.says).slice(0, 80) + '": the row lacks a marker, a reason or a source');
    add('HARD', 'row of data/sheet-picks.json without its reason or source', '', bad); }
  // what was a step's own thing stays one
  if (fs.existsSync('data/here-baseline.json')) { const rows = []; for (const [i, t] of read('data/here-baseline.json').here) { if (!L[i] || L[i][4] !== t) continue; const k = where.get(i); if (k != null && (route[k].n || []).includes(i)) rows.push(L[i][4] + ' (' + L[i][3] + ', marker ' + i + ') was "Here" and is only "Nearby" now, at ' + label(k)); }
    add('HARD', 'objective that was "Here" and is only "Nearby" now', 'Against data/here-baseline.json (the released routes). A reason in data/validation-accepted.json lets one pass.', rows); }

  // artwork: the app shows the category icon when cards.json has no picture for the title
  const artOf = t => { const c = (CARDS.pages || {})[(CARDS.by || {})[t]]; return c && c.img; };
  const noArt = {}; let nArt = 0;
  for (const i of assigned) if (kind(i) === 'g' && !['Sites of Grace', 'Maps', 'Scadutree Fragments', "Miquella's Cross", 'Flask Upgrades'].includes(L[i][3]) && !artOf(L[i][4])) { (noArt[L[i][3]] ??= []).push(L[i][4]); nArt++; }
  const artRows = Object.entries(noArt).sort((a, b) => b[1].length - a[1].length).map(([c, l]) => `${c}: ${l.length} — ${[...new Set(l)].slice(0, 12).join('; ')}${l.length > 12 ? '; ...' : ''}`);
  add('SOFT', `objective without its own picture (${nArt} things; the app falls back to the category icon)`, 'Sites of Grace, maps, fragments, crosses and flask upgrades are not counted.', artRows);

  // two objectives with one name: either two sources of one item, or one unique item marked twice
  const REPEAT = /^(Golden Seed|Sacred Tear|Stonesword Key|Larval Tear|Scadutree Fragment|Revered Spirit Ash|Dragon Heart|Memory Stone|Talisman Pouch|Rune Arc|Deathroot|Seedbed Curse|Lost Ashes of War|Starlight Shards|Ancient Dragon Smithing Stone|Somber Ancient Dragon Smithing Stone|Golden Rune|Imbued Sword Key|Gold-Tinged Excrement|Celestial Dew|Miquella's Cross|Great Ghost Glovewort|Great Grave Glovewort|Shadow Realm Rune|Hero's Rune|Lord's Rune|Numen's Rune|Broken Rune|Marika's Rune|Perfume Bottle|Cracked Pot|Ritual Pot|Hefty Cracked Pot|Prattling Pate|Painting|Blessing of Marika|Iris of Grace|Iris of Occultation|Margit's Shackle|Mohg's Shackle|Dragonwound Grease|Sewing Needle|Furlcalling Finger Remedy)/i;
  const byName = new Map();
  for (const i of assigned) { if (!['Weapons', 'Armor', 'Shields', 'Talismans', 'Spells', 'Ashes of War', 'Spirit Ashes', 'Key Items'].includes(L[i][3])) continue;
    const s = route[where.get(i)], how = KEYS.find(k => (s[k] || []).includes(i)); if (how === 'sell' || how === 'farm' || s.journey === 2) continue;
    const n = L[i][3] + ' | ' + base(L[i][4]); if (REPEAT.test(base(L[i][4]))) continue; (byName.get(n) || byName.set(n, []).get(n)).push(i); }
  const sameTitle = l => l.filter(i => l.some(j => j !== i && L[j][4] === L[i][4]));
  const dup = [...byName].map(([n, l]) => [n, sameTitle(l)]).filter(([, l]) => l.length > 1).map(([n, l]) => `${n}: ${l.map(i => `${no(where.get(i)).trim()} (${L[i][4]})`).join(', ')}`);
  add('CHECK', 'one name, two objectives in the first journey', 'Either the item really has two sources (then one is an alias and should be hidden) or the game hands it out twice. Only markers with the very same title are listed: "Dectus Medallion (Left)" and "(Right)", or a twig at two named places, are told apart by the map itself.', dup);
}

// ---------------------------------------------------------------- 2. flow
const first = route.filter(s => s.journey !== 2);
{ const jumps = [], mapJump = [], arrivals = [], unlit = [];
  // "Nearest grace" (the step's travel line) is a grace the player can stand at: one listed at an earlier step. A far
  // step without a line is a first arrival when no grace lit before lies within 410 px of it; where lit graces do lie
  // within 410 px and none is named, tools/build-journey.mjs judged each of them across a level or a gate.
  const lit = new Set(), isGrace = i => L[i][3] === 'Sites of Grace';
  first.forEach((s, k) => { const p = first[k - 1], own = [...s.m, ...s.n].filter(isGrace);
    if (s.travel && ![...lit].some(i => L[i][4] === s.travel && MK.maps[L[i][0]] === s.map)) unlit.push(label(k) + ': names ' + s.travel + ', which no earlier step lists');
    if (p && !s.travel && (s.map !== p.map || px(s.x, s.y, p.x, p.y) > 320)) { const near = [...lit].filter(i => MK.maps[L[i][0]] === s.map && px(s.x, s.y, L[i][1], L[i][2]) < 410).map(i => L[i][4] + ' (' + Math.round(px(s.x, s.y, L[i][1], L[i][2])) + ' px)');
      const from = s.map !== p.map ? 'comes from "' + p.title + '" on the ' + p.map + ' map' : Math.round(px(s.x, s.y, p.x, p.y)) + ' px from the step before ("' + p.title + '")';
      if (!near.length) arrivals.push(label(k) + ': ' + from); else (s.map !== p.map ? mapJump : jumps).push([s.map !== p.map ? 0 : px(s.x, s.y, p.x, p.y), label(k) + ': ' + from + ', no grace to travel to is named; lit within 410 px: ' + near.join(', ')]); }
    for (const i of own) lit.add(i); });
  jumps.sort((a, b) => b[0] - a[0]);
  add('HARD', '"Nearest grace" that is not lit yet', 'The travel line of a step must name a grace an earlier step lists.', unlit);
  add('SOFT', 'long jump without a grace to travel to', 'More than 320 map px from the step before, graces lit before lie within 410 px, and none is named: the build judged each across a level or a gate (its own map line puts it inside something or behind a fight, or it belongs to a gated area the step is not in).', jumps.map(j => j[1]));
  add('SOFT', 'change of map without a grace to travel to', 'As above, for a step on another map than the one before.', mapJump.map(j => j[1]));
  add('INFO', 'far steps that are a first arrival (no grace lit before within 410 px, so none is named)', '', arrivals);

  // chapters: a chapter that is left and entered again
  const runs = []; first.forEach((s, k) => { const c = chapter(s), r = runs.at(-1); if (r && r.c === c) r.to = k; else runs.push({ c, from: k, to: k }); });
  const back = [], seen = new Map();
  runs.forEach((r, n) => { if (seen.has(r.c)) { const p = runs[seen.get(r.c)], away = r.from - p.to - 1, mid = runs.slice(seen.get(r.c) + 1, n).map(x => x.c);
      back.push([away, `${r.c}: left after step ${p.to + 1}, entered again at step ${r.from + 1} ("${route[r.from].title}") — ${away} steps away in ${[...new Set(mid)].join(', ')}${away <= 8 ? '   <- short detour, suspicious' : ''}`]); }
    seen.set(r.c, n); });
  back.sort((a, b) => a[0] - b[0]);
  add('SOFT', 'chapter left and entered again', 'An unexplained change of region back and forth. Deliberate returns (Carian Study Hall, Leyndell, Roundtable) appear here too; the short detours come first.', back.map(b => b[1]));

  // inside a chapter: away and straight back
  const pong = [], areaPong = [];
  for (let k = 1; k < first.length - 1; k++) { const a = first[k - 1], b = first[k], c = first[k + 1];
    if (a.map !== b.map || b.map !== c.map || chapter(a) !== chapter(c)) continue;
    const ab = px(a.x, a.y, b.x, b.y), bc = px(b.x, b.y, c.x, c.y), ac = px(a.x, a.y, c.x, c.y);
    if (ab > 250 && bc > 250 && ac < 100) pong.push([ab, `${label(k)}: ${Math.round(ab)} px away from "${a.title}", and the next step "${c.title}" is back within ${Math.round(ac)} px of it`]); }
  pong.sort((a, b) => b[0] - a[0]);
  // a title that names a place on the map the stop is not at, although another named place is right there
  { const flat = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ''), LOCS = L.flatMap((a, i) => a[3] === 'Locations' && !/Duplication Coffin/.test(a[4]) && flat(base(a[4])).length > 7 ? [i] : []), rows = [];
    route.forEach((s, k) => { if (s.journey || /^rm:|^after:|^local:|^arrival:/.test(s.id)) return; const mi = MK.maps.indexOf(s.map), t = flat(s.title);
      // not a misnomer: the name is part of the name of one of the stop's own things ("Castle Morne Rampart"), or of its chapter (a large place is more than its pin)
      const mine = all(s).flatMap(i => [flat(L[i][4]), flat(base(L[i][4]))]).filter(m => t.includes(m)), ch = flat(chapter(s) + ' ' + s.region);
      const named = LOCS.filter(i => { const n = flat(base(L[i][4])); return t.includes(n) && !ch.includes(n) && !mine.some(m => m.includes(n) && m !== n); }); if (!named.length) return;
      const d = i => L[i][0] === mi ? px(L[i][1], L[i][2], s.x, s.y) : Infinity; if (named.some(i => d(i) <= 2 * radius)) return;
      const near = LOCS.filter(i => !named.includes(i) && d(i) <= radius).sort((a, b) => d(a) - d(b))[0]; if (near == null) return;
      const far = Math.min(...named.map(d)); rows.push(`${label(k)}: the title names ${base(L[named[0]][4])} (${Number.isFinite(far) ? Math.round(far) + ' px away' : 'on another map'}); ${base(L[near][4])} is ${Math.round(d(near))} px away`); });
    add('SOFT', 'title names a place the stop is not at', 'The title holds the name of a map location more than twice the stop radius away, and another named location lies within the radius.', rows); }
  add('SOFT', 'there and straight back', 'A step far from the one before, followed by a step back where the player just was.', pong.map(p => p[1]));
  { const ar = []; first.forEach((s, k) => { const sec = s.sect || s.area, c = chapter(s) + ' | ' + (sec || s.title), r = ar.at(-1); if (r && r.c === c) r.to = k; else ar.push({ c, a: sec || s.title, ch: chapter(s), from: k, to: k }); });
    for (let n = 2; n < ar.length; n++) { const A = ar[n - 2], B = ar[n - 1], C = ar[n]; if (A.c === C.c && B.ch === A.ch && B.to - B.from < 3 && (route[A.from].sect || route[A.from].area)) {
      const d = px(route[A.to].x, route[A.to].y, route[B.from].x, route[B.from].y); if (route[A.to].map !== route[B.from].map || d > 200) areaPong.push(`${A.ch}: "${A.a}" (to step ${A.to + 1}) is interrupted by "${B.a}" (step ${B.from + 1}${B.to > B.from ? '-' + (B.to + 1) : ''}, ${route[A.to].map !== route[B.from].map ? 'another map' : Math.round(d) + ' px away'}) and resumes at step ${C.from + 1}`); } } }
  add('SOFT', 'place interrupted by a short visit elsewhere', 'Inside one chapter: place A, then one or two steps of place B more than 200 px away, then place A again.', areaPong);

  // per chapter: how much walking
  const table = runs.map(r => { let sum = 0, far = 0; for (let k = r.from + 1; k <= r.to; k++) { if (first[k].map !== first[k - 1].map) { far++; continue; } const d = px(first[k].x, first[k].y, first[k - 1].x, first[k - 1].y); sum += d; if (d > 400 && !first[k].travel) far++; } return [far, `${r.c.padEnd(44)} steps ${String(r.from + 1).padStart(4)}-${String(r.to + 1).padEnd(4)} ${String(Math.round(sum)).padStart(6)} px walked, ${far} jumps over 400 px`]; }).filter(t => t[0] >= 3).sort((a, b) => b[0] - a[0]);
  add('SOFT', 'chapter with three or more jumps over 400 px', 'Only jumps for which the step names no grace to travel to are counted: a jump with a "travel" line is a fast travel the app announces.', table.map(t => t[1]));
  // a grace the walk passes early, listed late
  { const rows = []; first.forEach((s, k) => { for (const i of [...s.m, ...s.n]) { if (L[i][3] !== 'Sites of Grace') continue; const n = base(L[i][4]).replace(/\s*Site of Grace$/i, '').replace(/\.$/, '').toLowerCase(); if (n.length < 8) continue;
      for (let j = 0; j < k - 3; j++) { const e = first[j]; if (chapter(e) !== chapter(s) || e.map !== s.map || px(e.x, e.y, L[i][1], L[i][2]) > radius) continue; if (reachesGrace(e.text.join(' '), n)) { rows.push(label(k) + ': the grace ' + L[i][4] + ' is listed here, but ' + label(j) + ' (' + (k - j) + ' steps earlier, ' + Math.round(px(e.x, e.y, L[i][1], L[i][2])) + ' px from it) already speaks of it'); break; } } } });
    add('SOFT', 'grace the walk passes early, listed late', 'An earlier stop of the chapter, no further from the grace than a stop reaches (' + radius + ' px), names it in its text (sentences about the fight that unlocks a grace are not counted).', rows); }
}

// ---------------------------------------------------------------- 3. gates
const stepOf = new Map(); route.forEach((s, k) => all(s).forEach(i => { if (!stepOf.has(i)) stepOf.set(i, k); }));
const parent = new Map(); for (const [p, ch] of Object.entries(MK.drops || {})) for (const c of ch) parent.set(c, +p);
// where a marker is in the route: its own step, or the step of what it is an alias of, or of the boss that drops it
const at = i => { for (let n = 0; n < 6 && i != null; n++) { if (stepOf.has(i)) return stepOf.get(i); i = MK.alias?.[i] ?? parent.get(i); } return null; };
const inFirst = k => k != null && route[k].journey !== 2;
const named = (t, cat) => L.flatMap((a, i) => (a[4] === t || base(a[4]) === t) && (!cat || a[3] === cat) ? [i] : []);
const exact = (t, cat) => { const l = L.flatMap((a, i) => a[4] === t && (!cat || a[3] === cat) ? [i] : []); return l.length ? l : named(t, cat); };
// ---------------------------------------------------------------- 2b. what is written (tools/debris.mjs)
{ const furniture = [], cut = [], space = [], banner = [], twice = [];
  const texts = s => [...s.text, ...(s.tips || []).flatMap(t => t.text), ...(s.place ? [...(s.place.walk || []), ...(s.place.notes || [])] : []), ...(s.miss ? [s.miss] : []), ...(s.advice ? [s.advice] : [])];
  const seen = new Map();
  route.forEach((s, k) => {
    if (s.id.startsWith('fx:')) { const own = ['m', 'sell', 'farm'].flatMap(q => s[q] || []).map(i => plainName(L[i][4])).filter(x => x.length > 3);
      const rep = []; let fresh = 0;
      for (const p of s.text) { if (p.length <= 80) { fresh++; continue; } const key = paraKey(p); if (!seen.has(key)) { seen.set(key, k); fresh++; } else if (own.some(x => p.toLowerCase().includes(x))) fresh++; else rep.push(`${label(k)}: said at step ${no(seen.get(key))} already: ${p.slice(0, 70)}…`); }
      if (fresh) twice.push(...rep); }   // a stop with nothing else to read keeps the repeated text
    for (const p of texts(s)) { const show = p.length > 90 ? p.slice(0, 90) + '…' : p;
      if (DEBRIS.furniture(p)) furniture.push(`${label(k)}: ${show}`);
      if (DEBRIS.spaces(p)) space.push(`${label(k)}: ${(p.match(/.{0,30} [,.;!?](?=\s|$)/) || [show])[0]}`); }
    for (const p of [...(s.miss ? [s.miss] : []), ...s.text]) if (DEBRIS.cut(p)) cut.push(`${label(k)}: ${p.slice(0, 90)}`);
    for (const f of [...s.imgs, ...(s.place && s.place.img ? [s.place.img] : [])]) { const d = jpegSize('app/walk/' + f); if (d && d[0] > d[1] * 5) banner.push(`${label(k)}: ${f} is ${d[0]} x ${d[1]}`); }
  });
  add('HARD', 'wiki page furniture in a text', 'Table of contents, infobox lines, speed-run and interactive-map links of the saved pages (tools/debris.mjs).', furniture);
  add('HARD', 'warning or text that starts in the middle of a sentence', 'A sentence splitter cut at an abbreviation ("e.g.").', cut);
  add('HARD', 'space before a full stop or comma', '', space);
  add('HARD', 'title banner (wider than 5:1) used as a step picture', 'An 800 x 80 banner cut to the picture box shows four letters.', banner);
  add('HARD', 'walkthrough paragraph repeated at a later step that it names nothing of', 'A wiki section that serves two chapters: the later visit shows only the paragraphs about its own things.', twice);
}

const hardGate = [], softGate = [], unmatched = [], okRows = [];
for (const g of GATES) {
  const what = g.thing ? `${g.thing}${g.cat ? ' (' + g.cat + ')' : ''}` : `chapter /${g.region}/`;
  if (!g.source) unmatched.push(`${what}: the row has no source text`);
  const afters = [].concat(g.after).map(t => { const l = exact(t, g.afterCat).map(i => [i, at(i)]).filter(x => inFirst(x[1])); return { t, l }; });
  const missing = afters.filter(a => !a.l.length);
  if (missing.length && missing.every(m => exact(m.t, g.afterCat).some(i => (MK.hold || []).includes(i)))) { okRows.push(`${what} after ${missing.map(m => m.t).join(' + ')}: handed over at the Roundtable Hold, which is open from the start and is not a step (markers.json "hold")`); continue; }
  if (missing.length) { unmatched.push(`${what}: gate "${missing.map(m => m.t).join('", "')}" is not in the first journey (no such marker, or it is not in a step)`); continue; }
  // all gates must be passed: the latest of their earliest places
  const gateAt = Math.max(...afters.map(a => Math.min(...a.l.map(x => x[1])))), gateName = afters.map(a => a.t).join(' + ');
  let things;
  if (g.region) { const re = new RegExp(g.region), k = route.findIndex(s => s.journey !== 2 && re.test(chapter(s))); things = k < 0 ? [] : [[null, k]]; }
  else things = exact(g.thing, g.cat).map(i => [i, at(i)]).filter(x => inFirst(x[1]));
  if (!things.length) { unmatched.push(`${what}: not in the first journey (no such marker or chapter, or it is not in a step)`); continue; }
  let bad = false;
  for (const [i, k] of things) if (k < gateAt) { bad = true; (g.sure === false ? softGate : hardGate).push([gateAt - k, `${label(k)}: ${i == null ? 'the chapter begins' : L[i][4] + ' (' + L[i][3] + ') is listed'} ${gateAt - k} steps before ${gateName} (step ${gateAt + 1} "${route[gateAt].title}")\n        source: ${g.source}`]); }
  if (!bad) okRows.push(`${what} after ${gateName}: step ${things.map(t => t[1] + 1).join(', ')} / gate at step ${gateAt + 1}`);
}
// derived from the marker descriptions
const derived = [], guesses = []; let ordinary = 0, ordered = 0;
{ const bosses = new Map(); L.forEach((a, i) => { if (a[3] === 'Bosses' || a[3] === 'NPC Invaders') { const k = base(a[4]).toLowerCase(); (bosses.get(k) || bosses.set(k, []).get(k)).push(i); } });
  const names = [...bosses.keys()].filter(n => n.length > 5).sort((a, b) => b.length - a.length);
  const DROP = /(?:after (?:defeating|you defeat|killing|you kill|beating)|dropped by|drops from|drop from|reward for defeating|obtained by defeating|upon defeating|for defeating|once you defeat) (?:the |mini-boss |npc invader |npc |boss |a |an )*([^.;:(\[]{3,70})/i;
  const keyItems = new Map(); L.forEach((a, i) => { if (a[3] === 'Key Items' && /\bKey\b|Medallion|Inverted Statue|Kindling|Hole-Laden Necklace/.test(a[4]) && !/Stonesword|Bell Bearing|Imbued Sword Key/.test(a[4])) { const k = base(a[4]); (keyItems.get(k) || keyItems.set(k, []).get(k)).push(i); } });
  const OPEN = /(unlock|requir|need|access|open|locked)/i;
  let nBoss = 0, nKey = 0;
  const bought = new Set(route.flatMap(s => [...s.sell || [], ...s.farm || []]));   // farmed and bought things have other sources
  L.forEach((a, i) => { const k = at(i); if (!inFirst(k) || kind(i) === 'x' || bought.has(i)) return; const d = a[5] || '';
    // dropped by / after defeating a boss
    if (a[3] !== 'Bosses' && a[3] !== 'NPC Invaders') { const m = d.match(DROP);
      if (m) { const t = m[1].toLowerCase(), hit = names.find(n => t.startsWith(n)) || names.find(n => t.includes(n));
        if (hit) { const cand = bosses.get(hit).filter(j => inFirst(at(j))); let b = null, sure = true;
          if (cand.length) { const near = cand.filter(j => L[j][0] === a[0]).sort((x, y) => px(a[1], a[2], L[x][1], L[x][2]) - px(a[1], a[2], L[y][1], L[y][2]))[0]; if (near != null && px(a[1], a[2], L[near][1], L[near][2]) <= 300) b = near; else if (/\b(lesser|non-boss|enemy|enemies|disguised|patrolling|guarding|lurking|wandering|roaming|hiding|regular)\b/i.test(d)) { ordinary++; return; } else if (cand.length === 1 && at(cand[0]) <= k) { ordered++; return; } else { guesses.push(`${a[4]} (${a[3]}), step ${k + 1}: "${d.slice(0, 110)}" — ${cand.length === 1 ? 'the boss called' : cand.length + ' bosses are called'} ${base(L[cand[0]][4])}, none within 300 px on the same map: not checked`); return; } }
          if (b != null) { nBoss++; const gk = at(b); if (k < gk) derived.push([gk - k, `${label(k)}: ${a[4]} (${a[3]}) is listed ${gk - k} steps before ${L[b][4]} (step ${gk + 1} "${route[gk].title}")\n        marker text: "${d.slice(0, 200)}"`]); } } } }
    // unlocked with a named key
    for (const [name, l] of keyItems) { if (base(a[4]) === name || !d.includes(name)) continue; const sent = d.split(/(?<=[.!?])\s+/).find(x => x.includes(name)) || d; if (!OPEN.test(sent) || /^(Given by|Return it|Dropped by)/i.test(sent)) continue;
      const ks = l.map(at).filter(inFirst); if (!ks.length) continue; nKey++; const gk = Math.min(...ks);
      if (k < gk) derived.push([gk - k, `${label(k)}: ${a[4]} (${a[3]}) is listed ${gk - k} steps before ${name} (step ${gk + 1} "${route[gk].title}")\n        marker text: "${sent.slice(0, 220)}"`]); }
  });
  hardGate.sort((a, b) => b[0] - a[0]); softGate.sort((a, b) => b[0] - a[0]); derived.sort((a, b) => b[0] - a[0]);
  add('SOFT', `thing listed before what opens the way to it — data/gates.json (${GATES.length} rows, ${okRows.length} in order)`, 'Each row is a sentence of the saved wiki text. A thing in the same step as its gate is in order.', hardGate.map(x => x[1]));
  add('SOFT', `thing listed before the boss that drops it or the key that unlocks it — derived from ${nBoss} + ${nKey} marker descriptions`, 'Matched by name; a boss name used several times is matched to the nearest one within 300 px.', derived.map(x => x[1]));
  add('SOFT', 'row of data/gates.json that matches nothing', 'A title changed, or the thing is held back for the second journey.', unmatched);
  add('CHECK', 'gate the saved text does not state outright ("sure": false) and the route breaks', 'Needs a look in the game.', softGate.map(x => x[1]));
  add('CHECK', 'drop whose boss could not be told apart', 'The name in the marker text matches a boss, but none of that name lies within 300 px. Not listed: ' + ordinary + ' whose own line says it is an ordinary enemy at the spot (lesser, patrolling, disguised ...), and ' + ordered + ' whose only boss of that name comes earlier in the route anyway.', guesses);
  add('INFO', 'rows of data/gates.json the route keeps', '', okRows);
}

// ---------------------------------------------------------------- 3b. graces settled by hand (data/grace-moves.json)
// A grace listed at a later step than an earlier stop within a stop's reach of it, after the walk had left the place in
// between (a step on another map, or more than 300 px from the grace), is a candidate for "listed late". Every one was
// read against the saved text and has a row: "move" (tools/build-journey.mjs lists it at the step named) or "stay" with
// the reason. Hard failures: a candidate without a row; a row the route does not show; a moved grace that sits before
// the boss, key or quest step a gate (data/gates.json, data/gates-auto.json) names for it.
{ const TABLE = fs.existsSync('data/grace-moves.json') ? read('data/grace-moves.json').rows : [], rowOf = new Map(TABLE.map(r => [r.marker, r]));
  const AUTO = fs.existsSync('data/gates-auto.json') ? read('data/gates-auto.json') : [];
  const AWAY = 300, open = [], wrong = [], early = []; let moves = 0, stays = 0;
  route.forEach((s, k) => { if (s.journey === 2) return; for (const key of ['m', 'n']) for (const i of s[key]) { if (L[i][3] !== 'Sites of Grace' || rowOf.has(i)) continue; const gm = MK.maps[L[i][0]];
    for (let j = 0; j < k; j++) { const e = route[j]; if (e.journey === 2 || e.map !== gm) continue; const d = px(e.x, e.y, L[i][1], L[i][2]); if (d > radius) continue;
      if (!route.slice(j + 1, k).some(t => t.map !== gm || px(t.x, t.y, L[i][1], L[i][2]) > AWAY)) continue;
      open.push(label(k) + ': the grace ' + L[i][4] + ' (marker ' + i + ') is listed here, but ' + label(j) + ' lay ' + Math.round(d) + ' px from it ' + (k - j) + ' steps earlier'); break; } } });
  const ONE = read('data/dungeon-stops.json').rows.map(x => x.stops.map(y => y.id)), holds = (s, r) => s.id === (r.final || r.to) || !r.final && ((s.was || []).includes(r.to) || ONE.some(l => l.includes(r.to) && l.includes(s.id)));   // final: a later block of the build hands the grace on; ONE: the dungeon was made one stop
  for (const r of TABLE) { const i = r.marker, a = L[i];
    if (!a || a[3] !== (r.cat || 'Sites of Grace') || a[4] !== r.grace) { wrong.push('marker ' + i + ' is not the grace "' + r.grace + '"'); continue; }
    if (!r.reason || !r.source || (r.decision !== 'move' && r.decision !== 'stay')) { wrong.push(r.grace + ': the row lacks a decision, a reason or a source'); continue; }
    if (r.decision === 'stay') { stays++; continue; }
    const k = stepOf.get(i);
    if (k == null || !holds(route[k], r)) { wrong.push(r.grace + ': the row lists it at ' + r.to + ', the route has it at ' + (k == null ? 'no step' : label(k))); continue; }
    moves++;
    for (const g of AUTO) { if (g.marker !== i) continue; const gk = at(g.afterMarker); if (inFirst(gk) && k < gk) early.push(label(k) + ': ' + a[4] + ' was moved here, ' + (gk - k) + ' steps before ' + g.after + ' (' + label(gk) + ')\n        source: ' + g.source); }
    for (const g of GATES) { if (!g.thing || !exact(g.thing, g.cat).includes(i)) continue; const afters = [].concat(g.after).map(t => exact(t, g.afterCat).map(at).filter(inFirst)); if (afters.some(l => !l.length)) continue;
      const gk = Math.max(...afters.map(l => Math.min(...l))); if (k < gk) early.push(label(k) + ': ' + a[4] + ' was moved here, ' + (gk - k) + ' steps before ' + [].concat(g.after).join(' + ') + ' (' + label(gk) + ')\n        source: ' + g.source); } }
  add('HARD', 'grace listed later than an earlier stop within reach of it, without a row in data/grace-moves.json', 'Read the saved text for it and add a row: "move" only where the text shows the walk reaches the grace at that stop, on the same level and not before what opens it; otherwise "stay" with the reason.', open);
  add('HARD', 'row of data/grace-moves.json the route does not show', 'A marker or step id changed, or tools/build-journey.mjs did not apply the row.', wrong);
  add('HARD', 'grace moved by data/grace-moves.json to a step before the boss, key or quest step that opens it', '', early);
  add('INFO', 'graces settled one by one in data/grace-moves.json', '', [moves + ' listed at the stop their row names, ' + stays + ' kept where they were, each with its reason and source']);
}

// ---------------------------------------------------------------- 3c. gated areas (data/gates.json, "areas")
// No stop inside a gated area may come before the stop that opens it: a legacy dungeon behind its boss or key, the
// Altus Plateau behind the lift or the precipice, the Mountaintops behind the Rold Medallion, the Ashen Capital behind
// Maliketh. A stop is inside when it is on the area's map, when the place its title starts with or the place one of its
// own objectives is named after matches the area's names, or when it is in one of the area's chapters and the opener is
// not itself part of those chapters (a chapter that holds its own opener also holds the way up to it).
{ const AREAS = fs.existsSync('data/gates.json') ? read('data/gates.json').areas || [] : [], early = [], lost = [], kept = [];
  const firstOf = t => route.findIndex(s => s.journey !== 2 && [...s.m, ...s.n].some(i => L[i][4] === t.title && (!t.cat || L[i][3] === t.cat)));
  const hint = i => { const m = L[i][4].match(/\s+-\s+(.+)$/) || L[i][4].match(/\(([^)]+)\)\s*$/); return m ? m[1].replace(/^\d+x\s*/i, '').replace(/\s*\([A-Z]\)$/, '').trim() : ''; };
  for (const a of AREAS) { const names = new RegExp(a.names), chapters = a.chapters ? new RegExp(a.chapters) : null;
    const alts = a.after.map(g => g.map(firstOf)), opens = Math.min(...alts.map(g => g.some(k => k < 0) ? Infinity : Math.max(...g)));
    if (opens === Infinity) { lost.push(a.area + ': no stop of the route holds ' + a.after.map(g => g.map(t => t.title).join(' + ')).join(', or ')); continue; }
    const own = chapters && chapters.test(chapter(route[opens])); let n = 0;
    route.forEach((s, k) => { if (s.journey === 2) return; const why = a.map && s.map === a.map ? 'it is on the ' + a.map + ' map' : names.test(s.title.split(' · ')[0]) ? 'its title names the place' : s.m.some(i => names.test(hint(i))) ? 'its objective ' + L[s.m.find(i => names.test(hint(i)))][4] + ' is named after the place' : chapters && !own && chapters.test(chapter(s)) ? 'it is in the chapter' : null;
      if (!why) return; n++; if (k < opens) early.push(label(k) + ' is inside ' + a.area + ' (' + why + '), ' + (opens - k) + ' steps before ' + label(opens) + ' opens it\n        source: ' + a.source); });
    kept.push(a.area + ': opened at ' + label(opens) + '; ' + n + ' stops inside'); }
  add('HARD', 'stop inside a gated area before the stop that opens it — data/gates.json, "areas"', 'The player cannot be there yet. Move the stop behind the opener (a wrong match of the sheet is repaired in data/sheet-fixes.json), or correct the row.', early);
  add('HARD', 'gated area of data/gates.json whose opener the route does not hold', 'A marker title changed.', lost);
  add('INFO', 'gated areas of data/gates.json the route keeps', '', kept);
  // data/sheet-fixes.json: the repairs must still show in the route
  const FIX = fs.existsSync('data/sheet-fixes.json') ? read('data/sheet-fixes.json').rows : [], off = [];
  const mk = q => L.flatMap((x, i) => x[4] === q.title && (!q.cat || x[3] === q.cat) && (!q.map || MK.maps[x[0]] === q.map) ? [i] : []);
  const stepHolding = i => route.findIndex(s => s.journey !== 2 && all(s).includes(i)), carries = (s, id) => s && (s.id === id || (s.was || []).includes(id));
  for (const r of FIX) { const tag = r.op + ' ' + (r.marker ? r.marker.title : r.step) + ': ';
    if (!r.why || !r.source) off.push(tag + 'the row lacks a reason or a source');
    for (const key of ['marker', 'at', 'for', 'carry']) if (r[key] && mk(r[key]).length !== 1) off.push(tag + JSON.stringify(r[key]) + ' names ' + mk(r[key]).length + ' markers');
    if (r.op === 'place' && mk(r.marker).length === 1 && mk(r.at).length === 1) { const i = mk(r.marker)[0], j = mk(r.at)[0]; if (L[i][0] !== L[j][0] || px(L[i][1], L[i][2], L[j][1], L[j][2]) > 12) off.push(tag + 'the marker is not at ' + r.at.title); }
    if (r.op === 'swap' && mk(r.for).length === 1 && mk(r.marker).length === 1) { const k = stepHolding(mk(r.for)[0]), o = stepHolding(mk(r.marker)[0]); if (k < 0) off.push(tag + 'no stop holds the marker it was swapped for'); else if (o >= 0 && o <= k) off.push(tag + 'the marker swapped out is listed at ' + label(o) + ', not later than ' + label(k)); }
    if (r.op === 'give' && r.to && mk(r.marker).length === 1) { const k = stepHolding(mk(r.marker)[0]); if (k < 0 || !carries(route[k], r.to)) off.push(tag + 'the marker is not at ' + r.to + ' but at ' + (k < 0 ? 'no step' : label(k))); }
    if (r.op === 'give' && mk(r.marker).length === 1) { const k = stepHolding(mk(r.marker)[0]); if (k >= 0 && carries(route[k], r.from) && !(r.to && carries(route[k], r.to))) off.push(tag + 'the marker is still at ' + label(k)); }
    if (r.op === 'drop' && route.some(s => s.id === r.step)) off.push(tag + 'the step is still in the route');
    if (r.op === 'drop' && !route.some(s => (s.was || []).includes(r.step))) off.push(tag + 'no stop carries the id of the dropped step');
    if (r.op === 'chapter') { const s = route.find(s => carries(s, r.step)); if (!s) off.push(tag + 'no stop carries the step'); else if (chapter(s) !== r.region) off.push(tag + 'the stop is in the chapter ' + chapter(s)); } }
  add('HARD', 'row of data/sheet-fixes.json the route does not show', 'A marker or step id changed, or tools/build-journey.mjs did not apply the row.', off);
  add('INFO', 'matches of the sheet repaired by hand in data/sheet-fixes.json', '', [FIX.length + ' rows, each with its reason and source']);
}

// ---------------------------------------------------------------- 3d. the bosses in the order of the wiki's Game Progress Route
// The owner's rule: every boss of the base game is fought in the stage the wiki's Game Progress Route puts its place in
// (data/boss-order.json, written by tools/build-journey.mjs from data/stages.json and the saved page). Walking the first
// journey, the stage of each boss may never be lower than that of a boss before it. Shadow of the Erdtree, which the
// route enters right after Mohg, is the one exception and is not looked at.
{ const BO = fs.existsSync('data/boss-order.json') ? read('data/boss-order.json') : { stages: [], bosses: [] }, stageN = new Map(BO.stages.map(s => [s.key, s])), row = new Map(BO.bosses.map(b => [b.marker, b])), off = [], none = [];
  let top = -1, topAt = -1, topName = '', count = 0;
  route.forEach((s, k) => { if (s.journey === 2 || s.game !== 'base') return; for (const i of all(s)) { if (L[i][3] !== 'Bosses') continue; const b = row.get(i), st = b && stageN.get(b.stage);
    if (!b || b.title !== L[i][4] || !st) { none.push(label(k) + ': ' + L[i][4] + ' has no row in data/boss-order.json'); continue; }
    if (!(b.page && b.line) && !b.source) none.push(label(k) + ': the row of ' + L[i][4] + ' names neither a line of the page nor the region it rests on');
    count++; if (st.n < top) off.push(label(k) + ': ' + L[i][4] + ' belongs to "' + st.name + '" but comes after ' + topName + ' (' + label(topAt) + '), a boss of "' + BO.stages[top].name + '"'); else if (st.n > top || topAt < 0) { top = st.n; topAt = k; topName = L[i][4]; } } });
  add('HARD', 'boss fought before a boss of an earlier stage of the wiki\'s Game Progress Route — data/boss-order.json', 'The base game follows the page\'s stages. Move the boss (data/stages.json), not the check.', off);
  add('HARD', 'boss of the first journey without a stage and its source in data/boss-order.json', '', none);
  { const ts = route.findIndex(s => all(s).some(i => L[i][3] === 'Bosses' && L[i][4] === 'Tree Sentinel (Limgrave)')), el = route.findIndex(s => all(s).some(i => L[i][3] === 'Sites of Grace' && L[i][4] === 'Church of Elleh')), rows = [];
    if (ts < 0 || el < 0 || ts !== el + 1) rows.push('the Tree Sentinel is at ' + (ts < 0 ? 'no step' : label(ts)) + ', the Church of Elleh at ' + (el < 0 ? 'no step' : label(el)));
    else if ((route[ts].tips || [])[0]?.text?.[0] !== 'Fight him now, at level 1. Whoever skips the Tree Sentinel at level 1 is a pussy.') rows.push(label(ts) + ': the first line of its notes is not the owner\'s line');
    add('HARD', 'the Tree Sentinel is not the stop right after the Church of Elleh, with the owner\'s line first', '', rows); }
  // a boss whose stop closes others says so first of all
  { const rows = []; route.forEach((s, k) => { if (s.journey === 2 || s.game !== 'base' || !(s.closes || []).length || !all(s).some(i => L[i][3] === 'Bosses')) return; if (!/^You can skip this boss for now and come back: /.test((s.tips || [])[0]?.text?.[0] || '')) rows.push(label(k) + ': closes ' + s.closes.length + ' stops and does not say it can be skipped'); for (const id of s.closes) if (!route.some(x => x.id === id)) rows.push(label(k) + ': closes ' + id + ', which is no stop'); });
    add('HARD', 'boss that closes other stops without the line that it can be skipped', '', rows); }
  add('INFO', 'bosses of the base game in the order of the wiki\'s Game Progress Route', '', [count + ' bosses in ' + BO.stages.length + ' stages; ' + BO.bosses.filter(b => b.page).length + ' placed by a line of the page, ' + BO.bosses.filter(b => !b.page).length + ' by the region of their place or another saved source']);
  // advice the owner does not want (data/stages.json "advice"): rune boosts, overlevelling, cheesing a fight
  const ADV = fs.existsSync('data/stages.json') ? read('data/stages.json').advice.map(p => new RegExp(p, 'i')) : [], left = [];
  const said = s => [s.title, ...s.text, ...(s.tips || []).flatMap(x => [x.title, ...x.text]), ...(s.place ? [...(s.place.walk || []), ...(s.place.notes || [])] : []), s.miss, s.advice, ...(s.links || []).map(x => x.t)].filter(Boolean);
  route.forEach((s, k) => { for (const p of said(s)) { const r = ADV.find(r => r.test(p)); if (r) left.push(label(k) + ': ' + r + ' in "' + p.slice(Math.max(0, p.search(r) - 60), p.search(r) + 90) + '"'); } });
  add('HARD', 'advice to boost runes, overlevel or cheese a fight left in a text', 'Patterns of data/stages.json "advice". tools/build-journey.mjs takes the sentence out; pickups stay objectives.', left); }

// ---------------------------------------------------------------- 4. things the files cannot settle
{ const rows = [];
  // imp statue seals: the route cannot know how many Stonesword Keys the player holds at that point
  const seals = []; let keys = 0; const keyAt = [];
  route.forEach((s, k) => { if (s.journey === 2) return; for (const i of all(s)) { const a = L[i]; if (/^Stonesword Key/.test(a[4]) && a[3] === 'Key Items' && !(s.sell || []).includes(i)) keyAt.push(k); } });
  route.forEach((s, k) => { if (s.journey === 2) return; for (const i of all(s)) { const d = L[i][5] || ''; if (kind(i) === 'g' && /imp statue|stonesword key/i.test(d) && !/^Stonesword Key/.test(L[i][4])) { const n = +(d.match(/(\d)x? ?stonesword keys?/i)?.[1] || d.match(/requires (\d)/i)?.[1] || 1); seals.push({ k, i, n }); } } });
  // seals in one step and within 60 px of each other are one seal
  const groups = []; for (const s of seals) { const g = groups.find(g => g.k === s.k && px(L[g.i][1], L[g.i][2], L[s.i][1], L[s.i][2]) < 60); if (g) { g.n = Math.max(g.n, s.n); g.names.push(L[s.i][4]); } else groups.push({ ...s, names: [L[s.i][4]] }); }
  let spent = 0; const short = [];
  for (const g of groups.sort((a, b) => a.k - b.k)) { const have = keyAt.filter(k => k <= g.k).length; spent += g.n; if (spent > have) short.push(`${label(g.k)}: ${g.names.join(', ')} needs ${g.n} Stonesword Key${g.n > 1 ? 's' : ''}; ${have} picked up so far, ${spent} needed for the seals the marker texts name up to here`); }
  add('CHECK', `Stonesword Keys: seals named in marker texts (${groups.length}) against keys picked up before them (${keyAt.length} in the first journey, bought ones not counted)`, 'Only seals whose marker text says so are counted, so the true need is higher. A row here means: even by this count the keys run out.', short);
  add('CHECK', 'what no automated pass can prove', '', [
    'Terrain: every thing is within ' + radius + ' px of its step on the map; cliffs, floors of a dungeon and one-way drops are not known to the files.',
    'Night-only bosses, weather and time of day are in the marker texts but not checked.',
    'Quest states: only the rows of data/gates.json are checked. An NPC who has moved on is not detected.',
    'Drop chances and whether a farmed piece is still obtainable after an area changes are not checked.',
    'The gates derived from marker descriptions are matched by name; each violation above should be read once.' ]);
}

// ---------------------------------------------------------------- report
add('SOFT', 'entry of data/validation-accepted.json that matches nothing', 'The finding it explained is gone or reads differently now: take the entry out.', ACCEPT.filter(a => !used.has(a) && a.check !== 'reconcile C').map(a => a.check + ' | ' + a.match));
const out = [`Route validation — ${route.length} steps, ${L.length} markers, ${GATES.length} hand-kept gates. ${new Date().toISOString().slice(0, 10)}`, ''];
const order = ['HARD', 'SOFT', 'CHECK', 'INFO'], title = { HARD: 'HARD — the files contradict themselves (these fail npm test)', SOFT: 'SOFT — worth a look', CHECK: 'CHECK — needs a look in the game', INFO: 'INFO' };
out.push('Summary'); for (const lv of order) for (const c of checks.filter(c => c.level === lv)) out.push(`  ${lv.padEnd(5)} ${String(c.rows.length).padStart(5)}  ${c.name}${c.ok.length ? `   (+ ${c.ok.length} explained)` : ''}`); out.push('');
const unexplained = checks.filter(c => c.level === 'SOFT' || c.level === 'CHECK').filter(c => c.name !== 'what no automated pass can prove').reduce((n, c) => n + c.rows.length, 0);
out.splice(1, 0, unexplained + ' findings without an explanation (SOFT and CHECK), ' + checks.reduce((n, c) => n + c.ok.length, 0) + ' explained in data/validation-accepted.json.');
for (const lv of order) { out.push('='.repeat(100), title[lv], '='.repeat(100), '');
  for (const c of checks.filter(c => c.level === lv)) { out.push(`--- ${c.name}: ${c.rows.length}`); if (c.why) out.push('    ' + c.why); for (const r of c.rows) out.push('  ' + r); if (c.ok.length) { out.push('  explained (' + c.ok.length + '):'); for (const r of c.ok) out.push('    ' + r); } out.push(''); } }
fs.writeFileSync('data/validation-report.txt', out.join('\n') + '\n');
for (const lv of order) for (const c of checks.filter(c => c.level === lv)) if (lv !== 'INFO') console.log(`${lv.padEnd(5)} ${String(c.rows.length).padStart(5)}  ${c.name}`);
const hard = checks.filter(c => c.level === 'HARD').reduce((n, c) => n + c.rows.length, 0);
console.log(`\n${hard} hard failures, ${unexplained} findings without an explanation. Report: data/validation-report.txt`);
if (process.argv.includes('--strict') && hard) { for (const c of checks.filter(c => c.level === 'HARD' && c.rows.length)) console.error(`\n${c.name}:\n  ` + c.rows.slice(0, 10).join('\n  ')); process.exit(1); }
