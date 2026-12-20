// Did a line of the completion sheet get the right one of several same-named things?
//
// The sheet names things, not markers: "Scadutree Fragment" stands for 46 markers, "Golden Rune [1]" for dozens. The
// matcher (tools/build-route-redmaw.mjs) takes the one whose place the sheet speaks of, else the nearest. Where it took
// a marker whose own wiki line names another place than the sheet's line, while a same-named marker names the sheet's
// place (or lies where the line is), the step ended up at the wrong spot: the Church District's fragment stood at an
// encampment in Scadu Altus. This module finds those matches; tools/validate-route.mjs fails on any that
// no row of data/sheet-picks.json settles (node tools/sheet-places.mjs lists them; --all also the settled ones).
import fs from 'node:fs';
const plain = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const norm = s => plain(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const strip = t => { let p; t = plain(t); do { p = t; t = t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').replace(/\s+[A-Z]$/, '').replace(/\s*-?\s*\d+x\b.*$/, '').trim(); } while (t !== p); return t; };
const short = t => { let p, x = plain(t); do { p = x; x = x.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim(); } while (x !== p); return x; };
const low = t => plain(t).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function sheetPlaceMismatches({ steps, lines, MK, picks }) {
  const L = MK.list, kind = i => MK.cats[L[i][3]].kind, mapOf = i => L[i][0], drop = new Set(Object.values(MK.drops || {}).flat());
  // places as they stand in running text: locations and sites of grace of the wiki's map
  const V = new Map(); L.forEach((a, i) => { if (!['Locations', 'Sites of Grace'].includes(a[3]) || a[0] < 0) return; const k = low(short(a[4])); if (k.replace(/[^a-z]/g, '').length < 8) return; if (!V.has(k)) V.set(k, []); V.get(k).push(i); });
  const names = [...V.keys()].sort((p, q) => q.length - p.length);
  const placesIn = t => { let x = ' ' + low(t) + ' '; const out = []; for (const n of names) { if (x.indexOf(' ' + n + ' ') < 0) continue; out.push(n); x = x.split(' ' + n + ' ').join(' # '); } return out; };
  const group = new Map(); L.forEach((a, i) => { if (a[0] < 0 || a[6] === 'rm' || kind(i) !== 'g') return; const k = norm(strip(a[4])); if (!group.has(k)) group.set(k, []); group.get(k).push(i); });
  const sib = i => group.get(norm(strip(L[i][4]))) || [i];
  const hint = i => plain(L[i][4]).slice(short(L[i][4]).length), hintPlaces = new Map(), allPlaces = new Map();
  const titled = i => { if (!hintPlaces.has(i)) hintPlaces.set(i, placesIn(hint(i))); return hintPlaces.get(i); };          // where its title says it is
  const told = i => { if (!allPlaces.has(i)) allPlaces.set(i, [...new Set([...titled(i), ...placesIn(plain(L[i][5]))])]); return allPlaces.get(i); };   // and the places its line speaks of
  // the section of the sheet that visits a place: where a step of the sheet itself names its marker
  const base = r => r.replace(/ · meeting.*$/, ''), sectionOf = new Map();
  for (const st of steps) for (const i of st.m) if (['Locations', 'Sites of Grace'].includes(L[i][3])) { const k = low(short(L[i][4])); if (!sectionOf.has(k)) sectionOf.set(k, new Set()); sectionOf.get(k).add(base(st.region)); }
  const sections = new Map(steps.map(st => [low(base(st.region)), base(st.region)]));
  // where a section is on the map: its one-of-a-kind things
  const ground = new Map(); for (const st of steps) { const r = base(st.region); if (!ground.has(r)) ground.set(r, []); for (const j of st.m) if (L[j][0] >= 0 && L[j][6] !== 'rm' && !drop.has(j) && sib(j).length === 1) ground.get(r).push({ m: mapOf(j), x: L[j][1], y: L[j][2] }); }
  const d = (i, p) => p.m === mapOf(i) ? Math.hypot(L[i][1] - p.x, L[i][2] - p.y) : 9, hits = [];
  const settled = new Set((picks || []).map(r => r.says)), dropsOf = MK.drops || {};
  for (const st of steps) { const ls = lines[st.id] || [], region = base(st.region);
    ls.forEach((l, q) => { if (settled.has(l.text) || settled.has(l.text.replace(/^Optional: /, ''))) return;
      for (const i of l.marks) { const g = sib(i).filter(j => j !== i); if (!g.length || L[i][6] === 'rm' || kind(i) !== 'g' || drop.has(i)) continue;
      // the line names what this one drops ("kill the Death Knight for Death Knight's Twin Axes"): it is the one
      if ((dropsOf[i] || []).some(j => l.marks.includes(j))) continue;
      const around = ls.slice(Math.max(0, q - 1), q + 2), said = placesIn(ls.slice(Math.max(0, q - 1), q + 1).map(x => x.text).join(' . '));     // the line and the one that leads to it
      // where the line is: the places it names, and the other things of this line and the lines next to it
      const where = []; for (const n of said) for (const j of V.get(n)) where.push({ m: mapOf(j), x: L[j][1], y: L[j][2] });
      for (const x of around) for (const j of x.marks) if (j !== i && L[j][6] !== 'rm' && L[j][0] >= 0 && !g.includes(j)) where.push({ m: mapOf(j), x: L[j][1], y: L[j][2] });
      if (!where.length) continue;
      const near = j => Math.min(...where.map(p => d(j, p))), far = near(i), agrees = j => told(j).some(n => said.includes(n));
      // A. a same-named marker's own line names the place the sheet's line names; this one's does not, and it is farther away
      let better = agrees(i) ? [] : g.filter(j => agrees(j) && near(j) + 0.012 < far), why = 'its own line names the place the sheet names';
      // B. this one is far from everything the line and its neighbours name, and a same-named one lies among them
      if (!better.length && far > 0.03) { better = g.filter(j => near(j) <= 0.012); why = 'lies where the line is'; }
      if (!better.length) continue;
      better.sort((a, b) => near(a) - near(b));
      hits.push({ step: st.id, region, line: l.text, marker: i, title: L[i][4], better: better[0], betterTitle: L[better[0]][4], why, far, nearBetter: near(better[0]) }); } }); }
  return hits;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tools/sheet-places.mjs')) {
  const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const hits = sheetPlaceMismatches({ steps: read('data/route-redmaw.json'), lines: read('data/sheet-lines.json'), MK: read('data/markers-base.json'), picks: process.argv.includes('--all') ? [] : read('data/sheet-picks.json').rows });
  for (const h of hits) console.log(`${h.step} [${h.region}] "${h.line.slice(0, 150)}"\n    has    ${h.marker} ${h.title} ${Math.round(h.far * 8192)} px\n    better ${h.better} ${h.betterTitle}: ${h.why} ${Math.round(h.nearBetter * 8192)} px`);
  console.log(hits.length + ' matches of the sheet at another place than the line names');
}
