// Where a remembrance can be duplicated (PLAN.md section 03): the seven Walking Mausoleums and the three
// Remembrance Duplication Coffins, which of them have a bell, and which remembrances a bell-less one takes.
//   node tools/build-mausoleums.mjs      after build-journey; writes app/data/mausoleums.json
// Only saved wiki pages are read, nothing comes from memory:
//   raw/npc/walking-mausoleum.html                  the seven places ("Region, Bell: ..."), the starred list, the rules
//   raw/gaps/remembrance-duplication-coffin.html    the three coffins and "The coffins serve the same purpose as belled mausoleums."
// mausoleums.json: { sources, rules: { bell, noBell, starred, coffin, once }, anywhere: [remembrances a bell-less mausoleum takes],
//   all: [every remembrance the page lists], places: [{ i, kind: "mausoleum" | "coffin", bell, line }] }   i = marker index, places in the page's order
import fs from 'node:fs'; import * as cheerio from 'cheerio';
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const MK = read('app/data/markers.json'), L = MK.list, clean = t => t.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').replace(/\s*\[?(Elden Ring )?Map Link\]?/gi, '').trim();
const nrm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const page = f => { const $ = cheerio.load(fs.readFileSync(f, 'utf8')); return { $, root: $('#wiki-content-block').length ? $('#wiki-content-block') : $('body') }; };
const need = (text, re, what) => { const m = text.match(re); if (!m) throw new Error('the saved page no longer says ' + what); return clean(m[0]); };

const W = page('raw/npc/walking-mausoleum.html'), wt = clean(W.root.text());
const rules = { bell: need(wt, /Monuments with bells will duplicate any boss remembrance\./, 'what a bell means'), noBell: need(wt, /Monuments without bells will only duplicate the remembrance of a non-shard bearer boss\./, 'what no bell means'),
  starred: need(wt, /The two mausoleums without bells[^.]*can only duplicate the starred \(\*\) entries\./, 'the starred rule'), once: need(wt, /Only one use per Mausoleum\./, 'one use per mausoleum') };
const lis = W.root.find('li').map((_, e) => clean(W.$(e).text())).get();
const all = lis.filter(t => /^(Remembrance of|Elden Remembrance)/.test(t) && t.length < 60).map(t => t.replace(/\*$/, '')), anywhere = lis.filter(t => /^(Remembrance of|Elden Remembrance)[^.]*\*$/.test(t)).map(t => t.replace(/\*$/, ''));
const lines = lis.filter(t => /^[A-Z][A-Za-z' ]+, (No )?Bell:/.test(t)).map(t => ({ region: t.split(',')[0], bell: !/^[^:]*No Bell:/.test(t), line: t }));
if (lines.length !== 7 || !/total of 7 Wandering Mausoleums/.test(wt)) throw new Error('expected the seven mausoleums of the page, found ' + lines.length);

// the map's markers: "Walking Mausoleum (<region>)". One region with several: the line's named grace or place decides
const marks = L.flatMap((a, i) => /^Walking Mausoleum \(/.test(a[4]) ? [{ i, region: a[4].match(/\(([^)]*)\)/)[1] }] : []);
const placeNames = L.flatMap((a, i) => a[3] === 'Sites of Grace' || a[3] === 'Locations' ? [[nrm(a[4].replace(/\s*\([^)]*\)$/, '')), i]] : []).filter(([n]) => n.length > 8).sort((a, b) => b[0].length - a[0].length);
const namedIn = t => { const s = ' ' + nrm(t) + ' ', out = []; for (const [n, i] of placeNames) if (s.includes(' ' + n + ' ')) out.push(i); return out; };
const dist = (a, b) => L[a][0] === L[b][0] ? Math.hypot(L[a][1] - L[b][1], L[a][2] - L[b][2]) : 9;
const places = [], taken = new Set();
// lines with a bell first: the bell-less two share one compound, the belled one names its own grace
for (const ln of [...lines].sort((a, b) => b.bell - a.bell)) { const cand = marks.filter(m => !taken.has(m.i) && nrm(m.region).startsWith(nrm(ln.region).split(' ').slice(0, 2).join(' ')));
  if (!cand.length) throw new Error('no map marker for: ' + ln.line.slice(0, 60));
  const refs = namedIn(ln.line.split(':').slice(1).join(':')), best = cand.map(m => ({ m, d: refs.length ? Math.min(...refs.map(r => dist(m.i, r))) : 0 })).sort((a, b) => a.d - b.d)[0].m;
  taken.add(best.i); ln.i = best.i; }
for (const ln of lines) places.push({ i: ln.i, kind: 'mausoleum', bell: ln.bell, line: ln.line.slice(0, 400) });

const C = page('raw/gaps/remembrance-duplication-coffin.html'), ct = clean(C.root.text());
rules.coffin = need(ct, /The coffins serve the same purpose as belled mausoleums\./, 'that a coffin is like a belled mausoleum');
if (!/total of 3 Remembrance Duplication Coffins/.test(ct)) throw new Error('expected three coffins');
const coffins = L.flatMap((a, i) => /^Remembrance Duplication Coffin \(/.test(a[4]) ? [{ i, at: a[4].match(/\(([^)]*)\)/)[1] }] : []);
for (const t of C.root.find('li').map((_, e) => clean(C.$(e).text())).get().filter(t => /^(Cathedral of Manus Metyr|Finger Ruins of \w+)[^:]*:/.test(t))) { const c = coffins.find(c => nrm(t.split(':')[0]).includes(nrm(c.at)) || nrm(c.at).includes(nrm(t.split(':')[0].split(',')[0])));
  if (!c) throw new Error('no map marker for coffin: ' + t.slice(0, 50)); places.push({ i: c.i, kind: 'coffin', bell: true, line: t.slice(0, 400) }); }
if (places.length !== 10) throw new Error('expected ten places, got ' + places.length);
fs.writeFileSync('app/data/mausoleums.json', JSON.stringify({ sources: ['https://eldenring.wiki.fextralife.com/Walking+Mausoleum', 'https://eldenring.wiki.fextralife.com/Remembrance+Duplication+Coffin'], rules, anywhere, all, places }));
console.log(`${places.length} places: ${places.filter(p => p.bell).length} take any remembrance, ${places.filter(p => !p.bell).length} without a bell | ${all.length} remembrances, ${anywhere.length} can be duplicated anywhere`);
for (const p of places) console.log(' ', p.bell ? (p.kind === 'coffin' ? 'coffin ' : 'bell   ') : 'no bell', L[p.i][4], '<-', p.line.slice(0, 70));
