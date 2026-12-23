// Where did a stop of an earlier release go? Notes, bookmarks and "later" flags are kept under a stop's id, so when a
// rebuild folds or renames a stop they must follow it. Compares the released routes in git with the current one.
// Run after build-journey. Usage: node tools/build-moved.mjs  -> app/data/moved.json { oldStopId: currentStopId }
import fs from 'node:fs'; import { execSync } from 'node:child_process';
const RELEASES = ['5cc98c67', 'e1206d97', '947efb3a', 'ce39025b', '9eb2e657', 'fd6698e8', '394fd73a','78d24e7e','de7ce747','457225f9','3a2363bc','e0bfa481','15330e32','a7851ccc','08ad94c3','efb7c382','21b297bc','dfab2129','f5c5fb22','6a03e199','6df97562','2acc9635','54918927','11534d06'];            // every commit that was live on main
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const show = (rev, f) => JSON.parse(execSync(`git show ${rev}:app/data/${f}`, { maxBuffer: 1 << 28 }).toString());
const R = read('route.json'), L = read('markers.json').list, now = new Set(R.map(s => s.id)), inWas = new Map();
for (const s of R) for (const w of s.was || []) { if (!inWas.has(w)) inWas.set(w, []); inWas.get(w).push(s); }
const byTitle = new Map(); for (const s of R) for (const i of [...s.m, ...s.n]) { const t = L[i][4]; if (!byTitle.has(t)) byTitle.set(t, []); byTitle.get(t).push(s); }
const ONE = JSON.parse(fs.readFileSync(new URL('../data/dungeon-stops.json', import.meta.url), 'utf8')).rows;   // dungeons made one stop: the stop that is left takes the others
const moved = {}, how = { was: 0, things: 0, near: 0 };
for (const rev of RELEASES) {
  const O = show(rev, 'route.json'), OL = show(rev, 'markers.json').list;
  for (const o of O) {
    if (now.has(o.id) || moved[o.id]) continue;
    let to = null; { const row = ONE.find(r => r.stops.some(x => x.id === o.id)), left = row && row.stops.find(x => now.has(x.id)); if (left) { moved[o.id] = left.id; how.was++; continue; } }
    for (const w of [o.id, ...(o.was || [])]) if (inWas.has(w)) {   // several stops can carry one sheet id: the one that holds the old stop's things
      const mine = new Set((o.m || []).map(i => OL[i][4])), n = s => s.m.filter(i => mine.has(L[i][4])).length; to = inWas.get(w).reduce((a, b) => n(b) > n(a) ? b : a).id; how.was++; break; }
    if (!to) { const votes = new Map(); for (const i of [...(o.m || []), ...(o.n || [])]) for (const s of byTitle.get(OL[i][4]) || []) if (s.map === o.map) votes.set(s.id, (votes.get(s.id) || 0) + ((o.m || []).includes(i) && s.m.some(j => L[j][4] === OL[i][4]) ? 3 : 1));
      const best = [...votes].sort((a, b) => b[1] - a[1])[0]; if (best) { to = best[0]; how.things++; } }
    if (!to) { let d = Infinity; for (const s of R) if (s.map === o.map) { const k = Math.hypot(s.x - o.x, s.y - o.y); if (k < d) { d = k; to = s.id; } } if (to) how.near++; }
    if (to) moved[o.id] = to;
  }
}
fs.writeFileSync(new URL('../app/data/moved.json', import.meta.url), JSON.stringify(moved));
console.log(`moved stops: ${Object.keys(moved).length} (by "was" ${how.was}, by their things ${how.things}, by place ${how.near})`);
