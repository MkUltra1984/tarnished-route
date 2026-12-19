// Quest tracking (PLAN.md section 02): what each line of a questline is about, read from the saved sheet and the map.
//   node tools/build-quests.mjs      after build-journey and build-extra; writes app/data/quests.json
// Sources: raw/redmaw/questlines.html (the completion sheet's questlines: the same lines app/data/extra.json holds,
// here with their links), app/data/markers.json (names of things, bosses, graces, people) and app/data/route.json
// (which thing is given where; the points of no return). Nothing comes from memory: a line only gets what its own
// words name.
//   quests.json: { quests: { "<name>": { npc: [marker..], lines: { "<line id>": {
//       gives: [marker..]   things the line says you receive / loot / buy
//       needs: [marker..]   things the line says you hand over or use
//       boss:  [marker..]   bosses and invaders the line names; bossn: [names] where the line does not say which one
//       place: [marker..]   graces and locations the line names
//       at:    marker       the person's map marker at that place (where they stand for this line)
//       auto:  marker       ticking this thing means the line is done (the thing is given by this line only)
//       opt:   "<line id>"  the line belongs to this option of a choice
//     } }, closes: [ { at: "<step id>", why: "<the route's warning>", by: ["<id of a stop that closes there>"] } ]   points of no return that end a part of the quest
//       j2: ["<step id>"]   Journey 2 stops that name the person
//       choices: [ { ask: "<line id>" | null, options: [ { id: "<line id>", lines: [ids] } ] } ] } } }
import fs from 'node:fs'; import * as cheerio from 'cheerio';
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const MK = read('app/data/markers.json'), L = MK.list, EXTRA = read('app/data/extra.json'), route = read('app/data/route.json');
const nrm = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim();
const base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
const kind = i => MK.cats[L[i][3]].kind;
const inRoute = new Set(route.flatMap(s => [...s.m, ...s.n, ...(s.sell || []), ...(s.farm || [])])); for (const i of MK.hold || []) inRoute.add(i);
// names -> markers, by what they are
const names = { thing: new Map(), boss: new Map(), place: new Map(), npc: new Map() };
L.forEach((a, i) => { const c = a[3], k = c === 'NPCs' ? 'npc' : c === 'Bosses' || c === 'NPC Invaders' ? 'boss' : c === 'Sites of Grace' || c === 'Locations' ? 'place' : kind(i) === 'g' ? 'thing' : null; if (!k) return;
  if (k === 'thing' && !inRoute.has(i)) return;
  for (const n of new Set([nrm(base(a[4])), nrm(base(a[4])).replace(/^ash of war /, '')])) { if (n.length < (k === 'npc' ? 3 : 5)) continue; if (!names[k].has(n)) names[k].set(n, []); names[k].get(n).push(i); } });
const sorted = Object.fromEntries(Object.entries(names).map(([k, m]) => [k, [...m.keys()].sort((a, b) => b.length - a.length)]));
// every name of a kind a text holds, longest first, a shorter name inside a found one not counted again
const found = (text, k) => { let t = ' ' + nrm(text) + ' '; const out = []; for (const n of sorted[k]) { const at = t.indexOf(' ' + n + ' '); if (at < 0) continue; out.push([n, at]); t = t.split(' ' + n + ' ').join(' ' + '#'.repeat(n.length) + ' '); } return out; };
const NEED = /\b(give (him|her|them|it)|give the|hand|bring|use|using|show|deliver|return|with the|requires?|need)\b/gi;
const GIVES = /\b(receive|receives|obtain|loot|looting|get|reward|rewards|rewarded|drop|drops|buy|learn|pick up|retrieve|earn|gives you|give you|acquire|collect|find|for)\b/gi;
const last = (re, s) => { let at = -1; for (const m of s.matchAll(re)) at = m.index; return at; };
// people: the titles and bynames that several of them share do not tell one from another
const STOP = new Set('the of sir knight hunter dead beast clergyman sorcerer sorceress preceptor brother count sage needle fire white mask finger reader iron fist warrior smithing master gatekeeper blackguard witch half wolf scout volcano manor proprietress spirit tuner albinauric royal remains all knowing deathbed companion beholder death seamster morne lightseeker high priest swordhand night dragon communion priestess redmane dryleaf war counselor bloody fingers jar big'.split(' '));
const words = n => n.split(' ').filter(w => w.length >= 3 && !STOP.has(w));

const $ = cheerio.load(fs.readFileSync('raw/redmaw/questlines.html', 'utf8'));
const out = { quests: {} }, stats = { quests: 0, lines: 0, gives: 0, needs: 0, boss: 0, place: 0, at: 0, auto: 0, choices: 0, closes: 0, j2: 0 };
const givenBy = new Map();   // thing -> [line ids that give it]
for (const q of EXTRA.quests) {
  // the person's markers: the marker's name is the quest's name or its first part ("Boc" for "Boc the Seamster")
  const qn = nrm(q.name), all = [...names.npc];
  const exact = all.filter(([n]) => n === qn), inside = all.filter(([n]) => (' ' + qn + ' ').includes(' ' + n + ' ')), tell = all.filter(([n]) => words(n).some(w => words(qn).includes(w)));
  const npc = (exact.length ? exact : inside.length ? inside : tell).flatMap(([, ids]) => ids);
  const Q = out.quests[q.name] = { npc: [...new Set(npc)], lines: {}, choices: [] }; stats.quests++;
  q.lines.forEach((l, k) => { const R = {}; stats.lines++;
    const sentences = l.text.split(/(?<=[.!?:])\s+/), gives = new Set(), needs = new Set();
    for (const sen of sentences) for (const [n, at] of found(sen, 'thing')) { const before = (' ' + nrm(sen) + ' ').slice(0, at), whole = nrm(l.text); let ids = names.thing.get(n);
      const named = ids.filter(i => { const v = (L[i][4].match(/\(([^)]*)\)\s*$/) || [])[1]; return v && v.length > 4 && whole.includes(nrm(v)); }); if (named.length) ids = named;
      const g = last(GIVES, before), nd = last(NEED, before); if (g < 0 && nd < 0) continue;
      if (nd > g) ids.forEach(i => needs.add(i)); else ids.forEach(i => gives.add(i)); }
    if (gives.size) { R.gives = [...gives]; stats.gives++; for (const i of gives) { if (!givenBy.has(i)) givenBy.set(i, []); givenBy.get(i).push([q.name, l.id]); } }
    if (needs.size) { R.needs = [...needs].filter(i => !gives.has(i)); if (R.needs.length) stats.needs++; else delete R.needs; }
    const place = found(l.text, 'place').flatMap(([n]) => names.place.get(n));
    // bosses the line names. A name several markers carry, or one tied to a place ("(War-Dead Catacombs)"), is only
    // pinned to a marker when the line names that place or a place within 800 px of it; otherwise the name stands alone.
    // The person's own invader marker counts only where the line speaks of an invasion.
    const boss = new Set(), bossn = new Set(), whole = nrm(l.text);
    for (const [n] of found(l.text, 'boss')) { const ids = names.boss.get(n).filter(i => !(L[i][3] === 'NPC Invaders' && words(n).some(w => words(qn).includes(w)) && !/invad/i.test(l.text))); if (!ids.length) continue;
      const fits = ids.filter(i => { const v = (L[i][4].match(/\(([^)]*)\)\s*$/) || [])[1]; if (!v && ids.length === 1) return true; if (v && v.length > 4 && whole.includes(nrm(v))) return true;
        return place.some(p => L[p][0] === L[i][0] && 8192 * Math.hypot(L[i][1] - L[p][1], L[i][2] - L[p][2]) < 800); });
      if (fits.length === 1) boss.add(fits[0]); else bossn.add(base(L[ids[0]][4])); }
    if (boss.size) R.boss = [...boss]; if (bossn.size) R.bossn = [...bossn]; if (boss.size || bossn.size) stats.boss++;
    if (place.length) { R.place = [...new Set(place)]; stats.place++;
      // where the person stands for this line: their marker nearest to a named place (same map, within 250 px)
      let best = null, bd = 250; for (const p of R.place) for (const i of Q.npc) if (L[i][0] === L[p][0]) { const d = 8192 * Math.hypot(L[i][1] - L[p][1], L[i][2] - L[p][2]); if (d < bd) { bd = d; best = i; } }
      if (best != null) { R.at = best; stats.at++; } }
    if (Object.keys(R).length) Q.lines[l.id] = R; });
  // choices. (1) two or more lines side by side that end with ":" and have lines of their own ("Give him a Larval
  // Tear:" / "Use Prattling Pate:"); (2) a line that says "options:" with plain lines below it, each one an option
  const kids = j => { const out = []; for (let x = j + 1; x < q.lines.length && q.lines[x].d > q.lines[j].d; x++) out.push(x); return out; };
  const isHead = j => /:$/.test(q.lines[j].text) && kids(j).length > 0, inChoice = new Set();
  const parent = j => { for (let p = j - 1; p >= 0; p--) if (q.lines[p].d < q.lines[j].d) return p; return -1; };
  const add = (ask, opts) => { Q.choices.push({ ask: ask >= 0 ? q.lines[ask].id : null, options: opts.map(o => ({ id: q.lines[o].id, lines: kids(o).map(x => q.lines[x].id) })) }); stats.choices++;
    for (const o of opts) for (const x of [o, ...kids(o)]) { (Q.lines[q.lines[x].id] ??= {}).opt = q.lines[o].id; inChoice.add(x); } };
  for (let k = 0; k < q.lines.length; k++) { if (inChoice.has(k)) continue; const l = q.lines[k], p = parent(k);
    if (isHead(k) && p >= 0) { const sib = []; for (let j = k; j < q.lines.length && q.lines[j].d >= l.d; j++) if (q.lines[j].d === l.d && isHead(j)) sib.push(j); if (sib.length >= 2) { add(p, sib); continue; } }
    if (/\b(options?|choose)\b[^.]*:$/i.test(l.text)) { const direct = kids(k).filter(x => q.lines[x].d === l.d + 1 && !/^note\b/i.test(q.lines[x].text)); if (direct.length >= 2 && !direct.some(isHead)) add(k, direct); } }
}
// deadlines and the later journey, from the route: a point of no return closes earlier stops; where such a stop's
// warning names the person, or the stop is the person's own marker, that point is a deadline of the quest.
const byId = new Map(route.map(s => [s.id, s])), full = EXTRA.quests.map(q => nrm(q.name));
const namesIt = (text, qn) => { let t = ' ' + nrm(text || '') + ' '; for (const o of full) if (o !== qn && o.length > qn.length && o.includes(qn)) t = t.split(' ' + o + ' ').join(' # '); return words(qn).some(w => t.includes(' ' + w + ' ') || t.includes(' ' + w + "'s ")); };
for (const q of EXTRA.quests) { const Q = out.quests[q.name], qn = nrm(q.name), mine = new Set(Q.npc);
  Q.closes = []; for (const p of route) { if (!p.closes) continue; const hits = p.closes.map(id => byId.get(id)).filter(Boolean).filter(c => namesIt(c.miss, qn) || [...c.m, ...c.n].some(i => mine.has(i) && c.miss));
    if (hits.length) { Q.closes.push({ at: p.id, why: hits[0].miss, by: hits.map(c => c.id) }); stats.closes++; } }
  Q.j2 = route.filter(s => s.journey === 2 && namesIt([s.title, ...(s.text || []), s.miss || ''].join(' . '), qn)).map(s => s.id); if (Q.j2.length) stats.j2++; }
// a thing given by one line only, and that is one marker only: ticking it says the line is done
for (const [i, by] of givenBy) { if (by.length !== 1) continue; const n = nrm(base(L[i][4])); if ((names.thing.get(n) || []).length !== 1) continue; const [qn, id] = by[0], R = out.quests[qn].lines[id]; if (R.auto == null) { R.auto = i; stats.auto++; } }
fs.writeFileSync('app/data/quests.json', JSON.stringify(out));
console.log(Object.entries(stats).map(([k, v]) => k + ' ' + v).join(' | '));
console.log('quests without a marker of their person:', Object.entries(out.quests).filter(([, q]) => !q.npc.length).map(([n]) => n).join(' | ') || 'none');
