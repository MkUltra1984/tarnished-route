// Checks the built route (app/data/route.json, markers.json) against the sheet's route it was made from.
// Run after node tools/build-journey.mjs. Add a line under "regressions" whenever a misplaced thing is fixed.
const assert = require('node:assert/strict');
const mk = require('../app/data/markers.json'), route = require('../app/data/route.json'), sheet = require('../data/route-redmaw.json');
const L = mk.list, radius = mk.radius, all = s => [...s.m, ...s.n, ...s.sell || [], ...s.farm || []];
const raw = new Set(sheet.flatMap(all)), ids = new Set(), assigned = new Set(); let maximum = 0;
for (const s of route) {
  assert(!ids.has(s.id), 'step id twice: ' + s.id); ids.add(s.id);
  assert(s.title && s.region && Array.isArray(s.imgs) && Array.isArray(s.text), s.id);
  for (const k of ['m', 'n', 'sell', 'farm']) for (const i of s[k] || []) {
    const [layer, x, y, cat, title] = L[i];
    assert(!assigned.has(i), 'in two steps: ' + title + ' at ' + s.id); assigned.add(i);
    assert.equal(mk.maps[layer], s.map, s.id + ' ' + title);
    if (Object.entries(mk.drops).some(([b, l]) => l.includes(i) && s.m.includes(+b))) continue;   // what this stop's boss drops is ticked with it, wherever the map draws it
    const d = 8192 * Math.hypot(s.x - x, s.y - y); maximum = Math.max(maximum, d);
    assert(d <= radius + 1, s.id + ' ' + title + ' is ' + Math.round(d) + ' px from its step');
    if (cat === 'NPCs') assert(!['sell', 'farm'].includes(k));
    if (s.journey === 2) assert.equal(k, 'm');
  }
}
assert.equal(mk.cats.NPCs.kind, 'p'); assert.equal(mk.cats['NPC Invaders'].kind, 'g');
for (const i of mk.refs) { assert(!assigned.has(i)); assert.notEqual(mk.cats[L[i][3]].kind, 'g', 'an objective was dropped to a map reference: ' + L[i][4]); }
// nothing the sheet's route had is lost
assert.deepEqual(new Set([...assigned, ...mk.refs, ...mk.hold, ...Object.keys(mk.alias).map(Number)]), raw);
assert.equal(mk.hold.filter(i => /remembrance/i.test(L[i][5])).length, 51);
L.forEach((a, i) => { if (!raw.has(i)) assert.equal(a[7], 'start', a[4]); });
(function drops(i, chain = new Set()) { if (i == null) return Object.keys(mk.drops).forEach(k => drops(+k)); assert(!chain.has(i), 'circular drop at ' + i); for (const c of mk.drops[i] || []) drops(c, new Set([...chain, i])); })();

// ---- the journey ----
const at = id => route.findIndex(s => s.id === id), stepOf = i => route.findIndex(s => all(s).includes(i)), named = (t, cat) => L.findIndex(a => a[4] === t && (!cat || a[3] === cat));
assert.equal(at('rm:w43-39') + 1, at('arrival:shadow'), 'the expansion starts right after Mohg');
assert.equal(at('rm:d20-64') + 1, at('rm:w43-44'), 'after the expansion the route returns to the Lands Between');
assert(route.slice(at('arrival:shadow'), at('rm:w43-44')).every(s => s.game === 'dlc'));
const second = route.filter(s => s.journey === 2); assert.equal(second.length, 11); assert.deepEqual(second, route.slice(-11));
assert(route[at('rm:w45-44')].journey !== 2);

// ---- regressions ----
const stepWith = i => route[stepOf(i)];
assert(/Scorched Ruins/.test(stepWith(4796).area + ' ' + stepWith(4796).title), 'the Shadowpot fragment belongs to Scorched Ruins');
assert(/Shadow Keep/.test(stepWith(3688).region), 'the Back Gate fragment belongs to Shadow Keep');
assert(/Three-Path Cross/.test(stepWith(4732).area + stepWith(4732).title), 'Three-Path Cross keeps its own cross');
assert.notEqual(stepOf(4250), stepOf(4732), 'the Moorth Ruins cross stays out of Three-Path Cross');
// reachable: a thing is never listed before the step that opens the way to it
const after = (thing, gate) => assert(stepOf(thing) > stepOf(gate), L[thing][4] + ' is listed before ' + L[gate][4]);
after(named('Moonlight Altar', 'Sites of Grace'), named('Astel, Naturalborn of the Void', 'Bosses'));
after(named("Ranni's Chamber", 'Sites of Grace'), named('Royal Knight Loretta', 'Bosses'));
// the pilot chapter follows the wiki walkthrough: centre, west, Belurat, east
const chapters = []; for (const s of route.slice(at('arrival:shadow') + 1)) { const c = s.region.split(' · ')[0]; if (chapters.at(-1) !== c) chapters.push(c); if (chapters.length === 4) break; }
assert.deepEqual(chapters, ['Gravesite Plain (Central)', 'Gravesite Plain (Western)', 'Belurat, Tower Settlement', 'Gravesite Plain (Eastern)']);
console.log({ steps: route.length, assigned: assigned.size, references: mk.refs.length, roundtable: mk.hold.length, aliases: Object.keys(mk.alias).length, start: L.length - raw.size, maxPixels: maximum.toFixed(2), second: second.length });
