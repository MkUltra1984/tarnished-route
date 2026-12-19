// Parses a saved Fextralife walkthrough page into ordered sections and links them to map markers.
// Usage: node tools/parse-walkthrough.mjs raw/walkthrough.html base
import fs from 'node:fs';
import * as cheerio from 'cheerio';
import { wrapLoose } from './loose-text.mjs';

const [file = 'raw/walkthrough.html', tag = 'base'] = process.argv.slice(2);
const $ = cheerio.load(fs.readFileSync(file, 'utf8'));
const root = $('#wiki-content-block').length ? $('#wiki-content-block') : $('body');
wrapLoose($, root);   // the prose that sits outside <p> and <li>

// marker index from every extracted map
const maps = ['overland', 'underground', 'ashen', 'shadow'].filter(n => fs.existsSync(`data/map-${n}.json`));
const byTitle = new Map();
const norm = s => s.toLowerCase().replace(/&amp;/g, '&').replace(/[‘’`]/g, "'").replace(/\s+/g, ' ').trim();
for (const n of maps) {
  const d = JSON.parse(fs.readFileSync(`data/map-${n}.json`, 'utf8'));
  for (const m of d.markers) { const k = norm(m.title); if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push({ map: n, id: m.id, cat: m.cat, x: m.x, y: m.y }); }
}

const STOP = /^(search|popular wikis|follow us|.* videos?|video walkthrough|.* trivia|.* maps?|.* guide|.* lore video|npcs in .*|bosses in .*|items in .*|enemies in .*|.* helpful links|.* route map|.* legacy dungeons walkthrough)$/i;
// Not walkthrough prose: a legacy dungeon's infobox (name, region, recommended levels, bosses) and the table of
// contents under "Main Quest Guide - ... Points of Interest". Their words are left out; their links still count, and a
// section that holds nothing else is kept (empty), so section numbers stay what tools/walk-images.mjs counts.
root.find('aside.portable-infobox, .er-legacy-dungeon-infobox').find('p, li').attr('data-skip', 'box');
root.find('p').each((_, p) => { if (/Main Quest Guide\s*-.*Points of Interest\s*$/i.test($(p).text().replace(/\s+/g, ' ').trim())) { $(p).attr('data-skip', '1'); $(p).next('ul').find('li').attr('data-skip', '1'); } });
const sections = [];
let cur = null;
// intro: the section opens a legacy dungeon or an area (it held an infobox or a table of contents)
const flush = () => { if (cur && (cur.text.length || cur.links.length || cur.skipped)) { if (cur.skipped) cur.intro = true; delete cur.skipped; sections.push(cur); } cur = null; };
root.find('h2, h3, p, li').each((_, el) => {
  const $el = $(el), name = el.tagName.toLowerCase();
  if (name === 'h2' || name === 'h3') {
    flush();
    const title = $el.text().replace(/\s+/g, ' ').trim();
    if (!title || STOP.test(title)) { cur = null; return; }
    cur = { i: sections.length, level: name, title, text: [], links: [] };
    return;
  }
  if (!cur) return;
  if (name === 'p' && $el.parents('li').length) return;
  if (name === 'li' && $el.find('li').length) return;
  const t = $el.text().replace(/\s+/g, ' ').trim();
  if ($el.attr('data-skip') === '1') { cur.skipped = true; $el.find('a.wiki_link, a[href^="/"]').each((__, a) => { const t = $(a).text().replace(/\s+/g, ' ').trim(); if (t && !(cur.toc ??= []).includes(t)) cur.toc.push(t); }); return; }   // neither its words nor its links: a table of contents is not where its things are
  if ($el.attr('data-skip')) cur.skipped = true; else if (t.length > 2) cur.text.push(t);   // an infobox: its links (the dungeon's bosses) still count
  $el.find('a.wiki_link, a[href^="/"]').each((__, a) => {
    const text = $(a).text().replace(/\s+/g, ' ').trim(), href = $(a).attr('href') || '';
    if (!text || /^(file|#)/i.test(href)) return;
    if (!cur.links.some(l => l.text === text)) cur.links.push({ text, href });
  });
});
flush();

let linked = 0, total = 0;
for (const s of sections) {
  s.markers = [];
  for (const l of s.links) {
    total++;
    const hit = byTitle.get(norm(l.text));
    if (hit) { linked++; l.m = hit.map(h => h.map + ':' + h.id); s.markers.push({ text: l.text, hits: hit }); }
  }
}
fs.writeFileSync(`data/walkthrough-${tag}.json`, JSON.stringify(sections));
console.log(`${tag}: sections ${sections.length}, links ${total}, links matching a map marker ${linked}`);
console.log(sections.slice(0, 12).map(s => `${s.i} [${s.level}] ${s.title} | paras ${s.text.length} | links ${s.links.length} | markers ${s.markers.length}`).join('\n'));
const cats = {};
for (const s of sections) for (const m of s.markers) { const c = m.hits[0].cat; cats[c] = (cats[c] || 0) + 1; }
console.log('marker mentions by category:', JSON.stringify(cats));
