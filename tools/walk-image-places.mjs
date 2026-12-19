// Where in the wiki walkthrough each picture sits: the paragraph it belongs to (the one it is in or follows) and the
// one after it. tools/build-journey.mjs uses this to show a picture on the stop that holds that paragraph.
// Reads the saved pages only, downloads nothing. File names are made exactly as tools/walk-images.mjs makes them.
//   data/walk-image-places.json : { base: { "file.jpg": { prev, next } }, dlc: {...} }
// Usage: node tools/walk-image-places.mjs
import fs from 'node:fs';
import * as cheerio from 'cheerio';
import { wrapLoose } from './loose-text.mjs';

const out = {};
for (const [tag, file] of [['base', 'raw/walkthrough.html'], ['dlc', 'raw/Shadow_of_the_Erdtree_Walkthrough.html']]) {
  const $ = cheerio.load(fs.readFileSync(file, 'utf8'));
  const root = $('#wiki-content-block').length ? $('#wiki-content-block') : $('body');
  wrapLoose($, root);
  // the same two blocks tools/parse-walkthrough.mjs leaves out are no paragraph a picture could belong to
  root.find('aside.portable-infobox, .er-legacy-dungeon-infobox').find('p, li').attr('data-skip', '1');
  root.find('p').each((_, p) => { if (/Main Quest Guide\s*-.*Points of Interest\s*$/i.test($(p).text().replace(/\s+/g, ' ').trim())) { $(p).attr('data-skip', '1'); $(p).next('ul').find('li').attr('data-skip', '1'); } });
  const res = out[tag] = {}; let prev = '', waiting = [];
  root.find('h2, h3, p, li, img').each((_, el) => {
    const $el = $(el), name = el.tagName.toLowerCase();
    if (name === 'h2' || name === 'h3') { prev = ''; waiting = []; return; }
    if (name === 'img') {
      const src = $el.attr('src') || $el.attr('data-src') || ''; if (!/fextralifeimages\.com\/file\//.test(src)) return;
      const full = src.replace(/\/thumb\/(.+?\.(?:png|jpe?g|webp))\/[^/]+$/i, '/$1');
      const f = decodeURIComponent(full.split('/').pop()).toLowerCase().replace(/\.(png|jpe?g|webp)$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90) + '.jpg';
      if (!fs.existsSync('app/walk/' + f) || res[f]) return;
      res[f] = { prev, next: '' }; waiting.push(res[f]); return;
    }
    if (name === 'li' && $el.find('li').length || $el.attr('data-skip')) return;
    const t = $el.text().replace(/\s+/g, ' ').trim(); if (t.length < 25 || /click on the image/i.test(t.slice(0, 80)) && t.length < 200) return;
    for (const w of waiting) w.next = t.slice(0, 400); waiting = [];
    prev = t.slice(0, 400);
  });
  console.log(tag, Object.keys(res).length, 'pictures,', Object.values(res).filter(r => !r.prev).length, 'at the start of a section');
}
fs.writeFileSync('data/walk-image-places.json', JSON.stringify(out));
