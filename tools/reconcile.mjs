// Phase 2 of PLAN.md: for every objective of the built route, what does the wiki say about how it is obtained, and
// does the route treat it that way?
//   node tools/reconcile.mjs        reads app/data/route.json, markers.json, cards.json
//                                   writes data/reconcile-report.txt and data/gates-auto.json
// Sources, all saved wiki text: the map marker's own line (markers.json list[i][5]) and the "Where to find" lines of
// the thing's wiki page (cards.json pages[..].where). Nothing here comes from memory; every finding quotes its line.
//   A. coverage      objectives with / without an acquisition line
//   B. method        sold / dropped by an enemy / reward of a boss / given by a person / found; and where the route
//                    lists the thing differently (a pickup that the wiki says is sold, a farm drop listed as a pickup)
//   C. order         "after defeating <boss>": the boss must come earlier in the route (data/gates-auto.json)
//   D. conditions    night only, Stonesword Key, missable wording: is it said on the step?
import fs from 'node:fs';
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const route = read('app/data/route.json'), MK = read('app/data/markers.json'), C = read('app/data/cards.json'), L = MK.list;
const nrm = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
const base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
const kind = i => MK.cats[L[i][3]].kind, KEYS = ['m', 'n', 'sell', 'farm'];
const at = new Map(); route.forEach((s, k) => KEYS.forEach(key => (s[key] || []).forEach(i => at.set(i, [k, key]))));
const bosses = L.flatMap((a, i) => (a[3] === 'Bosses' || a[3] === 'NPC Invaders') && at.has(i) ? [[nrm(base(a[4])), i]] : []).sort((a, b) => b[0].length - a[0].length);
const people = L.flatMap((a, i) => a[3] === 'NPCs' ? [[nrm(base(a[4])), i]] : []);

// the lines that speak of this very thing: the marker's own, then the page's lines that name the step's place or
// start with the thing's exact name (a page lists every variant and every copy)
function lines(i, s) {
  const out = []; if (L[i][5]) out.push(L[i][5]);
  const p = C.pages[C.by[L[i][4]]]; if (!p || !p.where) return out;
  const w = p.where.filter(l => !/^where to find|can be found at the following|:$/i.test(l.trim()));
  const name = nrm(base(L[i][4])), place = [s.area, s.title.split(' · ')[0], s.region.split(' · ')[0]].filter(Boolean).map(nrm).filter(x => x.length > 5);
  const variants = w.filter(l => /^[^:]{3,60}:/.test(l) && nrm(l.split(':')[0]) !== name && nrm(l.split(':')[0]).startsWith(name.split(' ')[0]) && /\+\d|\[\d+\]/.test(l.split(':')[0]));
  const mine = w.filter(l => !variants.includes(l));
  const here = mine.filter(l => place.some(x => nrm(l).includes(x)));
  out.push(...(here.length ? here : mine.length <= 2 ? mine : []));
  return out;
}
const METHOD = [
  ['sold', /\b(sold by|purchased? (from|at)|bought (from|at)|can be bought|for sale|sells? (this|it)\b)/i],
  // "farmed": an enemy that comes back drops it by chance. "dropped": one enemy drops it once (a scarab, a named knight): a pickup at that spot
  ['farmed', /\b(chance (to|of) drop|drop (chance|rate)|can be farmed|random(ly)? drop|farm(ed|ing)? (from|by)|(may|can|sometimes|rarely) drops?|\d(\.\d+)?\s?% )/i],
  ['dropped', /\b(dropp?ed by|drops? from)/i],
  ['boss', /\b(reward for defeating|obtained (by|after) defeating|dropped by .{0,40}\b(boss)|defeat(ing)? .{0,60} to (obtain|receive|get|acquire))/i],
  ['given', /\b(given by|gift from|reward(ed)? (by|from)|received? (from|by|after)|hand(s|ed)? (you|over)|gives you|as a reward)/i],
  ['found', /\b(found|chest|corpse|looted?|pick(ed)? up|lying|on a body|on an altar)/i],
];
const report = [], gates = [], count = {}, bump = k => count[k] = (count[k] || 0) + 1;
const A = { with: 0, without: [] }, B = [], Cv = [], D = [];
const stepNo = k => String(k + 1).padStart(4);
for (const [i, [k, key]] of at) {
  // a grace that only appears once a boss is down (its own map line says so) gets an order, nothing else
  if (L[i][3] === 'Sites of Grace') { for (const mm of (L[i][5] || '').matchAll(/\b(?:after|once|upon)\s+(?:you(?:'ve| have)?\s+)?(?:defeat(?:ing|ed)?|kill(?:ing|ed)?)\s+(?:the\s+)?(?:boss\s+)?([^.;:()]{4,80})/gi)) { const said = nrm(mm[1]), hit = bosses.filter(([n]) => n.length > 5 && said.startsWith(n));
      if (hit.length) { const same = hit.filter(h => h[0] === hit[0][0]).map(h => h[1]), d = j => L[j][0] === L[i][0] ? Math.hypot(L[j][1] - L[i][1], L[j][2] - L[i][2]) : 9, b = same.reduce((a, c) => a == null || d(c) < d(a) ? c : a, null);
        gates.push({ thing: L[i][4], cat: L[i][3], marker: i, after: L[b][4], afterMarker: b, certain: same.length === 1, own: true, source: mm[0].slice(0, 200) }); if (at.get(b)[0] > k) Cv.push(`${stepNo(k)} ${route[k].title} | the grace ${L[i][4]} is listed before ${L[b][4]} (step ${at.get(b)[0] + 1}) | "${mm[0].slice(0, 160)}"`); } }
    continue; }
  if (kind(i) !== 'g' || ['Bosses', 'NPC Invaders'].includes(L[i][3])) continue;
  const s = route[k], ls = lines(i, s), text = ls.join(' ');
  if (!ls.length) { A.without.push(i); continue; } A.with++;
  const own = L[i][5] || ls[0], method = (METHOD.find(([, re]) => re.test(own)) || METHOD.find(([, re]) => re.test(text)) || ['unclear'])[0];
  bump(method);
  // B. how the route lists it
  if (method === 'sold' && key !== 'sell') {
    const seller = people.filter(([n]) => n.length > 4 && nrm(text).includes(n)).map(([, j]) => j);
    const near = seller.some(j => L[j][0] === L[i][0] && 8192 * Math.hypot(L[j][1] - s.x, L[j][2] - s.y) <= MK.radius * 1.5) || [...s.m, ...s.n].some(j => L[j][3] === 'NPCs');
    if (!near) B.push(`${stepNo(k)} ${s.title} | ${L[i][4]}: the wiki says sold, the step lists it as a pickup and has no seller${seller.length ? ' (' + [...new Set(seller.map(j => base(L[j][4])))].slice(0, 3).join(', ') + ')' : ''} | "${own.slice(0, 160)}"`);
  }
  if (method === 'farmed' && key !== 'farm' && !/\b(boss|invader|defeat)/i.test(own) && !s.boss && !(MK.drops && Object.values(MK.drops).some(d => d.includes(i))))
    B.push(`${stepNo(k)} ${s.title} | ${L[i][4]}: the wiki says enemies drop it by chance, the step lists it as a plain pickup | "${own.slice(0, 160)}"`);
  // C. after defeating <boss>
  // the marker's own line speaks of this copy; the page's lines only when that line names no boss ("own": false)
  const RE = /\b(?:(?:after|once|upon)\s+(?:you(?:'ve| have)?\s+)?(?:defeat(?:ing|ed)?|kill(?:ing|ed)?|beat(?:ing|en)?|slay(?:ing)?)|dropp?ed by|drops? from|reward for defeating|obtained by defeating)\s+(?:the\s+)?([^.;:()]{4,80})/gi;
  const mine = [...(L[i][5] || '').matchAll(RE)], m = mine.length ? mine : [...text.matchAll(RE)], _ = [...''.matchAll(/\b(?:after|once|upon)\s+(?:you(?:'ve| have)?\s+)?(?:defeat(?:ing|ed)?|kill(?:ing|ed)?|beat(?:ing|en)?|slay(?:ing)?)\s+(?:the\s+)?([^.;:()]{4,80})/gi)];
  for (const mm of m) { const said = nrm(mm[1]); const hit = bosses.filter(([n]) => n.length > 5 && said.startsWith(n) || said.includes(' ' + n + ' ') || said.endsWith(' ' + n) || said === n);
    if (!hit.length) continue; const names = new Set(hit.map(h => h[0])), longest = hit[0][0];
    // several bosses share a name (Night's Cavalry): the nearest on the map is meant; a unique one whatever the distance
    const same = hit.filter(h => h[0] === longest).map(h => h[1]); const b = same.reduce((a, c) => { const d = j => L[j][0] === L[i][0] ? Math.hypot(L[j][1] - L[i][1], L[j][2] - L[i][2]) : 9; return a == null || d(c) < d(a) ? c : a; }, null);
    const gate = { thing: L[i][4], cat: L[i][3], marker: i, after: L[b][4], afterMarker: b, certain: same.length === 1, own: mine.length > 0, source: mm[0].slice(0, 200) };
    if (!gates.some(g => g.marker === i && g.afterMarker === b)) { gates.push(gate); const kb = at.get(b)[0];
      if (kb > k) Cv.push(`${stepNo(k)} ${s.title} | ${L[i][4]} is listed ${kb - k} steps before ${L[b][4]} (step ${kb + 1})${gate.certain ? '' : ' [boss name not unique: check]'}${gate.own ? '' : ' [read from the page, not from this copy\'s own line: check]'} | "${gate.source}"`); } }
  // D. conditions
  const said = nrm([s.title, s.miss || '', s.advice || '', ...s.text, ...(s.tips || []).flatMap(t => t.text)].join(' '));
  const cond = [['night', /\b(only (appears?|spawns?|found) at night|at night(time)?\b|during the night)/i, /night/], ['Stonesword Key', /stonesword key|imp statue|imp seal/i, /stonesword|imp sta|imp seal/],
    ['can be lost', /\b(missable|can be missed|no longer (be )?(available|obtain)|cannot be obtained (after|once|if)|will be lost|permanently|before (burning|defeating|you (burn|defeat|kill)))/i, /miss|no longer|before|lost|permanent/]];
  for (const [name, re, heard] of cond) if (re.test(own) && !heard.test(said)) D.push(`${stepNo(k)} ${s.title} | ${L[i][4]}: ${name}, not said on the step | "${own.match(new RegExp('[^.]*(' + re.source + ')[^.]*', 'i'))[0].trim().slice(0, 200)}"`);
}
const byCat = {}; A.without.forEach(i => byCat[L[i][3]] = (byCat[L[i][3]] || 0) + 1);
report.push(`A. Acquisition text: ${A.with} objectives have a line from the wiki, ${A.without.length} have none (${Object.entries(byCat).map(([k, v]) => k + ' ' + v).join(', ')})`);
report.push('   without: ' + A.without.slice(0, 60).map(i => L[i][4]).join(' | ') + (A.without.length > 60 ? ' | ...' : ''));
report.push(`\nB. How it is obtained, by the wiki's wording: ${Object.entries(count).map(([k, v]) => k + ' ' + v).join(', ')}`);
report.push(`   listed differently in the route: ${B.length}`, ...B.sort().map(l => '   ' + l));
// an order a person has read and found to be about another enemy or another copy: data/validation-accepted.json, check "reconcile C"
const ACC = fs.existsSync('data/validation-accepted.json') ? JSON.parse(fs.readFileSync('data/validation-accepted.json', 'utf8')).accepted.filter(a => a.check === 'reconcile C') : [];
const Cok = [], Copen = []; for (const l of Cv.sort()) { const a = ACC.find(a => l.includes(a.match)); if (a) Cok.push('   ' + l + '\n        explained: ' + a.why); else Copen.push('   ' + l); }
report.push(`\nC. "After defeating ...": ${gates.length} orders read from the wiki, ${Copen.length} not kept by the route and not explained, ${Cok.length} explained`, ...Copen, ...(Cok.length ? ['   explained:', ...Cok] : []), ...ACC.filter(a => !Cv.some(l => l.includes(a.match))).map(a => '   entry of data/validation-accepted.json that matches no row of C any more: ' + a.match));
report.push(`\nD. Conditions the wiki states that the step does not say: ${D.length}`, ...D.sort().map(l => '   ' + l));
fs.writeFileSync('data/reconcile-report.txt', report.join('\n') + '\n');
fs.writeFileSync('data/gates-auto.json', JSON.stringify(gates, null, 1));
console.log(report.filter(l => /^\n?[A-D]\./.test(l) || /listed differently/.test(l)).join('\n'));
