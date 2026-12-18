// Saves the wiki's own pages for the people and items the hand-written route notes in tools/journey.cjs speak of, so
// those notes can be checked against the wiki instead of memory.
//   raw/npc/<slug>.html : the saved pages (cache; never fetched twice)     data/npc-text.json : { "<Name>": [paragraphs] }
// Usage: node tools/fetch-npcs.mjs      (polite: one page per 700 ms)
import fs from 'node:fs';
import * as cheerio from 'cheerio';
import { wrapLoose } from './loose-text.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const PAGES = ['White Mask Varre', 'Seluvis', 'Nepheli Loux', 'Dung Eater', 'Blackguard Big Boggart', 'Millicent', 'Iron Fist Alexander', 'Patches', 'Hyetta',
  'Ranni the Witch', 'Needle Knight Leda', 'Hornsent', 'Sir Ansbach', 'Thiollier', 'Redmane Freyja', 'Moore', 'Igon', 'Count Ymir', 'Swordhand of Night Jolan',
  'Dragon Communion Priestess', 'Heart of Bayle', 'Iris of Grace', 'Iris of Occultation', 'Fire Knight Queelign', 'Jar Bairn', 'Sir Gideon Ofnir, The All-Knowing', 'Dung Eater Puppet', 'Warrior Jar Shard', 'Sword of Milos', 'Bolt of Gransax', 'Rotten Winged Sword Insignia', 'Miquella\'s Needle',
  'Pidia, Carian Servant', 'Nepheli Loux Puppet', 'Seluvis\'s Potion', 'Remembrance', 'Walking Mausoleum', 'Dryleaf Dane', 'St. Trina', 'Mohg, Lord of Blood', 'Shadow of the Erdtree'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync('raw/npc', { recursive: true });
const out = {};
for (const name of PAGES) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), file = `raw/npc/${slug}.html`;
  if (!fs.existsSync(file)) {
    const r = await fetch('https://eldenring.wiki.fextralife.com/' + encodeURIComponent(name).replace(/%20/g, '+'), { headers: { 'User-Agent': UA } });
    if (!r.ok) { console.log('FAILED', name, r.status); await sleep(700); continue; }
    fs.writeFileSync(file, await r.text()); await sleep(700);
  }
  const $ = cheerio.load(fs.readFileSync(file, 'utf8')), root = $('#wiki-content-block').length ? $('#wiki-content-block') : $('body');
  wrapLoose($, root);
  const paras = [];
  root.find('h2, h3, p, li').each((_, el) => { const $el = $(el), n = el.tagName.toLowerCase(); if (n === 'li' && $el.find('li').length) return; if (n === 'p' && $el.parents('li').length) return;
    const t = $el.text().replace(/\s+/g, ' ').trim(); if (t.length > 2) paras.push((n[0] === 'h' ? '## ' : '') + t); });
  out[name] = paras; console.log(name, paras.length, 'paragraphs');
}
fs.writeFileSync('data/npc-text.json', JSON.stringify(out));
