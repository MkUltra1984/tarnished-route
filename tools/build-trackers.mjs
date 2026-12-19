// The tables behind the trackers of the Progress screen: how many Scadutree Fragments / Revered Spirit Ashes a blessing
// level takes, how many Golden Seeds a flask charge takes, what each bell bearing unlocks.
//   node tools/build-trackers.mjs      writes app/data/trackers.json
// Everything is read from the wiki's own pages, saved once in raw/trackers/ (never fetched twice; one page per 800 ms):
//   Scadutree Fragment, Revered Spirit Ash (their level tables), Golden Seed (the "You need n Seeds ..." sentences),
//   Sacred Tear (the "+12" and "A total of 12" sentences), Bell Bearings (the table of what each one unlocks).
// A page without the expected table gives no levels: the app then shows counts only.
import fs from 'node:fs';
import * as cheerio from 'cheerio';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const PAGES = ['Scadutree Fragment', 'Revered Spirit Ash', 'Golden Seed', 'Sacred Tear', 'Bell Bearings'];
const fileOf = n => 'raw/trackers/' + n.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.html', url = n => 'https://eldenring.wiki.fextralife.com/' + n.replace(/ /g, '+');
fs.mkdirSync('raw/trackers', { recursive: true });
for (const n of PAGES) if (!fs.existsSync(fileOf(n))) { const r = await fetch(url(n), { headers: { 'User-Agent': UA } }); if (r.ok) fs.writeFileSync(fileOf(n), await r.text()); else console.log('FAILED', n, r.status); await new Promise(r => setTimeout(r, 800)); }
const load = n => { if (!fs.existsSync(fileOf(n))) return null; const $ = cheerio.load(fs.readFileSync(fileOf(n), 'utf8')); $('script,style').remove(); return $; };
const clean = t => t.replace(/\s+/g, ' ').trim(), num = t => parseFloat(String(t).replace(/[^0-9.]/g, ''));
const cells = ($, tr) => $(tr).find('td,th').map((_, c) => clean($(c).text())).get();
const out = { note: 'Built by tools/build-trackers.mjs from the wiki pages saved in raw/trackers/.' };

// level tables: a table whose head has "Level" and "Total ... required up to this level"
function levels(page, dealtRe, takenRe) { const $ = load(page); if (!$) return null; let got = null;
  $('table').each((_, t) => { if (got) return; const rows = $(t).find('tr').get(), head = cells($, rows[0]), iL = head.findIndex(h => /^Level$/i.test(h)), iT = head.findIndex(h => /Total .*required/i.test(h)); if (iL < 0 || iT < 0) return;
    const iD = head.findIndex(h => dealtRe.test(h)), iR = head.findIndex(h => takenRe.test(h));
    const list = rows.slice(1).map(r => cells($, r)).filter(c => /^\d+$/.test(c[iL])).map(c => ({ level: +c[iL], total: num(c[iT]), dealt: iD >= 0 ? num(c[iD]) : null, taken: iR >= 0 ? num(c[iR]) : null }));
    if (list.length > 2 && list.every((l, k) => !k || l.total > list[k - 1].total)) got = { levels: list, source: url(page), head: head.join(' | ') }; });
  return got; }
out.scadu = levels('Scadutree Fragment', /^Damage Dealt$/i, /^Damage Rec(ie|ei)ved$/i);
out.ash = levels('Revered Spirit Ash', /^Damage Dealt ?\(Melee\)$/i, /^Damage Taken$/i);

// How many pieces one map marker stands for. The page's own location lines say it ("x2 Scadutree Fragments can be found
// at the Church of Consolation ..."); a marker is matched to its line by the words the two share, because the marker's
// text is that same line without a reliable "x2". Several markers on one line (the five at the Scadutree Chalice) share
// its number. A marker without a line counts what its own text says, else 1. Only numbers above 1 are written.
function pieces(page, titleRe, nameRe) { const $ = load(page); if (!$ || !fs.existsSync('app/data/markers.json')) return null;
  const MK = JSON.parse(fs.readFileSync('app/data/markers.json', 'utf8')), words = t => new Set(clean(t).toLowerCase().replace(nameRe, ' ').replace(/[^a-z' ]+/g, ' ').split(' ').filter(w => w.length > 3 && !/^(elden|ring|link|video|location|shadow|erdtree|from|that|this|with|will|your|found|looted|site|grace)$/.test(w)));
  const lines = $('li').get().filter(e => !$(e).find('li').length).map(e => clean($(e).text())).map(t => { const q = t.match(new RegExp('x(\\d+) (?:' + nameRe.source + ')', 'i')) || t.match(/^x(\d+)\b/); return q ? { t, q: +q[1], w: words(t), ms: [] } : null; }).filter(Boolean);
  const own = a => +((a[4].match(/ x(\d+)\b/) || (a[5] || '').match(new RegExp('(?:x|^)(\\d+) (?:' + nameRe.source + ')', 'i')) || [0, 1])[1]);
  const set = MK.list.map((a, i) => ({ a, i })).filter(x => titleRe.test(x.a[4]) && MK.cats[x.a[3]].kind === 'g' && !(MK.alias && x.i in MK.alias)), qty = {}, log = [];
  for (const m of set) { const w = words(m.a[5] || ''); let best = null, bs = 0; for (const l of lines) { const sh = [...w].filter(x => l.w.has(x)).length, s = sh / Math.max(1, Math.min(w.size, l.w.size)); if (sh >= 4 && s > bs) { bs = s; best = l; } } if (best && bs >= 0.6) best.ms.push(m); else m.q = own(m.a); }
  for (const l of lines) for (const m of l.ms) m.q = l.ms.length === 1 ? l.q : Number.isInteger(l.q / l.ms.length) ? l.q / l.ms.length : own(m.a);
  for (const m of set) if (m.q > 1) { qty[m.i] = m.q; log.push(m.a[4] + ' x' + m.q); }
  return { qty, markers: set.length, pieces: set.reduce((n, m) => n + m.q, 0), log }; }
for (const [k, page, re, nm] of [['scadu', 'Scadutree Fragment', /^Scadutree Fragment/, /scadutree fragments?|fragments?/], ['ash', 'Revered Spirit Ash', /^Revered Spirit Ash/, /revered spirit ash(?:es)?/]]) { const p = out[k] && pieces(page, re, nm); if (!p) continue;
  out[k].qty = p.qty; out[k].pieces = p.pieces; const max = out[k].levels.at(-1).total;
  console.log(k + ':', p.markers, 'markers,', p.pieces, 'pieces, the level table ends at', max, p.pieces === max ? '(agree)' : '(DISAGREE)', '|', p.log.join('; ')); }

// Golden Seeds: "You start with 4 Flask charges. You need 1 Seed for upgrades increasing to 6 total Flasks. (Subtotal 2 Seeds.) ..."
{ const $ = load('Golden Seed'), t = $ ? clean($('body').text()) : '', start = t.match(/You start with (\d+) Flask charges/), tiers = [...t.matchAll(/You need (\d+) Seeds? for upgrades increasing to (\d+) total Flasks\. \((?:Subtotal|Total) (\d+) Seeds?\.\)/g)];
  if (start && tiers.length) { const steps = []; let charges = +start[1], seeds = 0;
    for (const m of tiers) { const each = +m[1], to = +m[2], sub = +m[3]; while (charges < to) { charges++; seeds += each; steps.push({ seeds, charges }); } if (seeds !== sub) { steps.length = 0; break; } }   // the page's own subtotals must come out
    if (steps.length) out.seeds = { start: +start[1], steps, source: url('Golden Seed'), quote: t.slice(start.index, t.indexOf(tiers.at(-1)[0]) + tiers.at(-1)[0].length) }; } }
// Sacred Tears: the page states the ceiling and the number that exist, no table
{ const $ = load('Sacred Tear'), t = $ ? clean($('body').text()) : '', a = t.match(/upgrade the Crimson and Cerulean Flask Potency to \+(\d+)/), b = t.match(/A total of (\d+) Sacred Tears/);
  if (a && b) out.tears = { max: +a[1], total: +b[1], source: url('Sacred Tear'), quote: a[0] + ' … ' + b[0] }; }
// Bell bearings: Name | Item Unlocks | Item Unlocks Cont. | Location | Requires | NG+
{ const $ = load('Bell Bearings'), bells = {}; if ($) $('table').each((_, t) => { const rows = $(t).find('tr').get(), head = cells($, rows[0]), iN = head.findIndex(h => /^Name$/i.test(h)), iU = head.findIndex(h => /^Item Unlocks/i.test(h)), iK = head.findIndex(h => /^NG\+$/i.test(h)); if (iN < 0 || iU < 0) return;
    for (const r of rows.slice(1)) { const tds = $(r).find('td,th').get(); if (tds.length <= iU) continue; const name = clean($(tds[iN]).text()).replace(/'s(?=Bell Bearing)/, "'s ");   /* the table writes three names without the space */
      // the things a bell bearing unlocks are links (or lines) inside the cell
      const items = c => { const links = $(c).find('a').map((_, a) => clean($(a).text())).get().filter(x => x.length > 1); return links.length ? links : clean($(c).text()).split(/\s{2,}|, /).filter(x => x.length > 1 && x !== '-'); };
      const unlocks = [...new Set([...items(tds[iU]), ...(tds[iU + 1] && /Unlocks Cont/i.test(head[iU + 1]) ? items(tds[iU + 1]) : [])])].filter(u => /[A-Za-z]/.test(u));   /* an empty cell reads "--" */
      if (name && /Bell Bearing/.test(name)) bells[name] = { unlocks, kept: iK >= 0 && tds[iK] ? clean($(tds[iK]).text()) : '' }; } });
  // the map writes "[2]" where the table writes "(2)", and the app reads a marker's name without a bracket at its end:
  // the same entry under the name the app asks for
  { const MKb = JSON.parse(fs.readFileSync('app/data/markers.json', 'utf8')), nrm = x => x.toLowerCase().replace(/[^a-z0-9]/g, ''), byN = new Map(Object.keys(bells).map(k => [nrm(k), k]));
    for (const m of MKb.list) if (m[3] === 'Key Items' && /Bell Bearing/.test(m[4])) { const key = m[4].replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, ''); if (bells[key]) continue;
      const hit = byN.get(nrm(key)) || byN.get(nrm(m[4].replace(/\s+-\s+.*$/, ''))) || byN.get(nrm(key) + '1'); if (hit) bells[key] = bells[hit]; else console.log('bell bearing on the map without a row in the table:', m[4]); } }
  if (Object.keys(bells).length) out.bells = { list: bells, source: url('Bell Bearings') }; }

fs.writeFileSync('app/data/trackers.json', JSON.stringify(out));
console.log('scadu levels', out.scadu?.levels.length ?? 'none', '| ash levels', out.ash?.levels.length ?? 'none', '| seed steps', out.seeds?.steps.length ?? 'none', '| tears', out.tears ? out.tears.total + ' -> +' + out.tears.max : 'none', '| bell bearings', out.bells ? Object.keys(out.bells.list).length : 'none');
