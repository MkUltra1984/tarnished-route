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
    for (const r of rows.slice(1)) { const tds = $(r).find('td,th').get(); if (tds.length <= iU) continue; const name = clean($(tds[iN]).text());
      // the things a bell bearing unlocks are links (or lines) inside the cell
      const items = c => { const links = $(c).find('a').map((_, a) => clean($(a).text())).get().filter(x => x.length > 1); return links.length ? links : clean($(c).text()).split(/\s{2,}|, /).filter(x => x.length > 1 && x !== '-'); };
      const unlocks = [...new Set([...items(tds[iU]), ...(tds[iU + 1] && /Unlocks Cont/i.test(head[iU + 1]) ? items(tds[iU + 1]) : [])])].filter(u => /[A-Za-z]/.test(u));   /* an empty cell reads "--" */
      if (name && /Bell Bearing/.test(name)) bells[name] = { unlocks, kept: iK >= 0 && tds[iK] ? clean($(tds[iK]).text()) : '' }; } });
  if (Object.keys(bells).length) out.bells = { list: bells, source: url('Bell Bearings') }; }

fs.writeFileSync('app/data/trackers.json', JSON.stringify(out));
console.log('scadu levels', out.scadu?.levels.length ?? 'none', '| ash levels', out.ash?.levels.length ?? 'none', '| seed steps', out.seeds?.steps.length ?? 'none', '| tears', out.tears ? out.tears.total + ' -> +' + out.tears.max : 'none', '| bell bearings', out.bells ? Object.keys(out.bells.list).length : 'none');
