// Dungeon floor maps, from the Fextralife wiki's own map pictures.
//
// The saved wiki pages (raw/places/*.html, raw/walkthrough.html, raw/Shadow_of_the_Erdtree_Walkthrough.html) link the
// wiki's floor maps as /File:<name>. Four name patterns are floor maps: "dungeon_map", "map_legacy_dungeons",
// "dungeon_legacy_map" and "complete_map". ("location_map" and "full_map" are the world map with the place marked:
// not used.) Nothing here is drawn or invented: a dungeon without such a picture on the wiki gets no map.
//
//   raw/dungeon-maps/sources.json : every picture with its wiki address, the page that links it and its original size
//   app/dmaps/<file>.webp         : the picture, at most 1400 px on its longer side
//   app/data/dmaps.json           : { note, dungeons: [{ key, name, source, regions, area, images: [{ file, caption, w, h }] }] }
//
// A dungeon applies to a route step when the step's `area` or its place title matches `area` (a pattern), or else
// when its `region` is one of `regions`, the step lies within `at.r` of the dungeon's own map marker (route chapters
// also hold the way there and the detours after) and its area does not match `except`.
// The app works that out itself, so a rebuilt route needs no rebuild here.
// Pictures already in app/dmaps are kept; only missing ones are fetched (plain GET, one at a time).
// Usage: node tools/build-dungeon-maps.mjs            (run any time; needs the network only for missing pictures)
import fs from 'node:fs';
import crypto from 'node:crypto';
import sharp from 'sharp';

const root = new URL('../', import.meta.url), at = p => new URL(p, root);
const read = p => fs.readFileSync(at(p), 'utf8');
const MAX = 1400, HOST = 'https://static0.fextralifeimages.com/file/eldenring/';

// prefix of the wiki file name -> the dungeon, the saved page that is its source, and the route steps it belongs to
const DUNGEONS = [
  { prefix: 'Stormveil_castle', name: 'Stormveil Castle', r: 0.04, page: 'raw/places/stormveil-castle.html', regions: ['Stormveil Castle', 'Stormveil revisited'] },
  { prefix: 'Academy_of_raya_lucaria', name: 'Raya Lucaria Academy', r: 0.045, page: 'raw/places/raya-lucaria-academy.html', regions: ['Academy of Raya Lucaria'] },
  { prefix: 'Volcano_manor', name: 'Volcano Manor', r: 0.032, page: 'raw/places/volcano-manor.html', regions: ['Volcano Manor', 'West Mountaintops', 'Leyndell, Royal Capital'], area: '^(The Volcano Manor|Returning to the Inhabitants of the Volcano Manor)$' },
  { prefix: 'Leyndell_royal_capital', name: 'Leyndell, Royal Capital', r: 0.035, page: 'raw/walkthrough.html', regions: ['Leyndell, Royal Capital'] },
  { prefix: 'Subterranean_shunning_grounds', name: 'Subterranean Shunning-Grounds', page: 'raw/places/subterranean-shunning-grounds.html', regions: [], area: '^Subterranean Shunning-Grounds$' },
  { prefix: "Miquella's_haligtree", name: "Miquella's Haligtree", r: 0.04, page: 'raw/places/miquella-s-haligtree.html', regions: ["Miquella's Haligtree"] },
  { prefix: 'Elphael_brace_of_the_haligtree', name: 'Elphael, Brace of the Haligtree', r: 0.03, page: 'raw/places/elphael-brace-of-the-haligtree.html', regions: ['Elphael, Brace of the Haligtree'] },
  { prefix: 'Crumbling_farum', name: 'Crumbling Farum Azula', r: 0.035, page: 'raw/places/crumbling-farum-azula.html', regions: ['Crumbling Farum Azula'] },
  { prefix: 'Belurat_tower_settlement', name: 'Belurat, Tower Settlement', r: 0.05, page: 'raw/places/belurat-tower-settlement.html', loc: 'Belurat Tower Settlement', regions: ['Belurat, Tower Settlement'], area: '^Belurat Tower Settlement' },
  { prefix: 'Castle_ensis', name: 'Castle Ensis', r: 0.025, page: 'raw/places/castle-ensis.html', regions: ['Castle Ensis'] },
  { prefix: 'Fog_rift_catacombs', name: 'Fog Rift Catacombs', page: 'raw/places/fog-rift-catacombs.html', regions: [], area: 'Fog Rift Catacombs' },
  { prefix: 'Dragons_pit', name: "Dragon's Pit", page: 'raw/places/dragon-s-pit.html', regions: [], area: "^(Heading to )?Dragon's Pit$" },
  { prefix: 'Bonny_gaol', name: 'Bonny Gaol', page: 'raw/places/bonny-gaol.html', regions: [], area: '^Bonny Gaol$' },
  { prefix: 'Fort_of_reprimand', name: 'Fort of Reprimand', page: 'raw/places/fort-of-reprimand.html', regions: [], area: 'Fort of Reprimand' },
  { prefix: 'Shadow_keep', name: 'Shadow Keep', r: 0.07, page: 'raw/places/shadow-keep.html', regions: ['Shadow Keep (Church District and Scadutree Base)', 'Shadow Keep Depths (Main Gate to Recluse River)', 'Shadow Keep (Main)'], area: '^(Shadow Keep|Storehouse,|Specimen Storehouse,|The Flooded Church District)', except: '^(Ruins of Unte|Recluses\' River Upstream|Path to Ruins of Unte|Boss: Furnace Golem|Eastern Nameless Mausoleum|Boss: Rakshasa|Village of Flies|Boss: Jori)' },
  { prefix: 'Darklight-catacombs', name: 'Darklight Catacombs', page: 'raw/places/darklight-catacombs.html', regions: [], area: '^Darklight Catacombs$' },
  { prefix: 'Midras_manse', name: "Midra's Manse", page: 'raw/places/midra-s-manse.html', regions: [], area: "^Midra('s Manse|'s Library|, Lord of Frenzied Flame)$|^Discussion Chamber$" },
  { prefix: 'Enir_ilim', name: 'Enir-Ilim', r: 0.055, page: 'raw/places/enir-ilim.html', regions: ['Enir-Ilim'] },
];
const FLOOR = /\/File:([^"'<> ]*?(?:dungeon_map|map_legacy_dungeons|dungeon_legacy_map|complete_map)[^"'<> ]*?\.(?:png|jpe?g|webp))/gi;
const TAIL = /_?(?:dungeon_map|map_legacy_dungeons|dungeon_legacy_map|complete_map|level_dungeon_map).*$/i;
const slug = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const title = s => s.replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/(?<=\S )(Of|The)\b/g, m => m.toLowerCase());
const sleep = ms => new Promise(r => setTimeout(r, ms));

// every floor map name the saved pages link, with the pages that link it
const pages = [...fs.readdirSync(at('raw/places')).filter(f => f.endsWith('.html')).map(f => 'raw/places/' + f), 'raw/walkthrough.html', 'raw/Shadow_of_the_Erdtree_Walkthrough.html'];
const linked = new Map();
for (const p of pages) for (const m of read(p).matchAll(FLOOR)) { const n = decodeURIComponent(m[1]); if (!linked.has(n)) linked.set(n, []); if (!linked.get(n).includes(p)) linked.get(n).push(p); }

fs.mkdirSync(at('app/dmaps'), { recursive: true }); fs.mkdirSync(at('raw/dungeon-maps'), { recursive: true });
const known = fs.existsSync(at('raw/dungeon-maps/sources.json')) ? JSON.parse(read('raw/dungeon-maps/sources.json')) : {};
const sources = {}, dungeons = [], used = new Set();
const MK = JSON.parse(read('app/data/markers.json')), MAPS = Object.keys(JSON.parse(read('app/tiles/meta.json')));
const mapName = i => (MK.maps && (MK.maps[i].name || MK.maps[i].id || MK.maps[i])) || MAPS[i];
let fetched = 0, bytes = 0;
for (const d of DUNGEONS) {
  const html = read(d.page), canon = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  // the pictures of this dungeon, in the order its own page shows them
  const names = [...linked.keys()].filter(n => n.startsWith(d.prefix + '_') || n.startsWith(d.prefix + '-')).sort((a, b) => { const ia = html.indexOf(encodeURI(a).replace(/'/g, '%27')), ib = html.indexOf(encodeURI(b).replace(/'/g, '%27')); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.localeCompare(b); });
  const images = [];
  for (const n of names) {
    used.add(n);
    const part = n.slice(d.prefix.length).replace(/\.[a-z]+$/i, '').replace(/_\d+px$/, '').replace(/^[_-]azula/, '').replace(TAIL, '').replace(/[_-]+/g, ' ').trim();
    const full = n.slice(d.prefix.length).replace(/\.[a-z]+$/i, '').replace(/_\d+px$/, '').replace(/^[_-]azula/, '').replace(/_?(?:dungeon_map|map_legacy_dungeons|dungeon_legacy_map|complete_map).*$/i, '').replace(/[_-]+/g, ' ').replace(/floor level/i, 'floor').trim();   // the caption keeps the word "level" the file name drops
    const caption = full ? title(full) : 'Map', file = slug(d.name) + (part ? '-' + slug(part) : '') + '.webp';
    const h = crypto.createHash('md5').update(n).digest('hex'), url = HOST + h[0] + '/' + h.slice(0, 2) + '/' + encodeURIComponent(n);
    let meta = known[file];
    if (!fs.existsSync(at('app/dmaps/' + file)) || !meta) {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) { console.log('NOT FETCHED', r.status, url); continue; }
      const buf = Buffer.from(await r.arrayBuffer()), m = await sharp(buf).metadata();
      await sharp(buf).resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toFile(fs.realpathSync(at('app/dmaps')) + '/' + file);
      meta = { name: n, url, pages: linked.get(n), ow: m.width, oh: m.height }; fetched++; await sleep(700);
    }
    const out = await sharp(fs.realpathSync(at('app/dmaps')) + '/' + file).metadata();
    sources[file] = { ...meta, name: n, url, pages: linked.get(n) }; bytes += fs.statSync(at('app/dmaps/' + file)).size;
    images.push({ file, caption, w: out.width, h: out.height });
  }
  // the dungeon's own marker on the wiki map: region steps count only within d.r of it
  let mark; if (d.r) { const m = MK.list.find(m => m[3] === 'Locations' && m[4] === (d.loc || d.name)); if (!m) console.log('NO MAP MARKER for', d.name); else mark = { map: mapName(m[0]), x: m[1], y: m[2], r: d.r }; }
  if (images.length) dungeons.push({ key: slug(d.name), name: d.name, source: canon, regions: d.regions, ...(d.area ? { area: d.area } : {}), ...(d.except ? { except: d.except } : {}), ...(mark ? { at: mark } : {}), images });
  else console.log('NO PICTURES for', d.name);
}
const unused = [...linked.keys()].filter(n => !used.has(n));
if (unused.length) console.log('floor map pictures no dungeon here claims:\n  ' + unused.join('\n  '));

fs.writeFileSync(at('raw/dungeon-maps/sources.json'), JSON.stringify(sources, null, 1) + '\n');
fs.writeFileSync(at('app/data/dmaps.json'), JSON.stringify({ note: 'Built by tools/build-dungeon-maps.mjs from the floor map pictures the saved Fextralife wiki pages link. Pictures: eldenring.wiki.fextralife.com.', dungeons }) + '\n');

// which steps each dungeon gets on the current route (the app applies the same rule)
const ROUTE = JSON.parse(read('app/data/route.json')), count = {};
const inD = (d, s, t) => (d.area && t.some(x => new RegExp(d.area).test(x))) || (d.regions.includes(s.region) && (!d.at || (s.map === d.at.map && Math.hypot(s.x - d.at.x, s.y - d.at.y) <= d.at.r)) && !(d.except && t.some(x => new RegExp(d.except).test(x))));
for (const s of ROUTE) { const t = [s.area, s.place && s.place.title].filter(Boolean); const d = dungeons.find(d => d.area && t.some(x => new RegExp(d.area).test(x))) || dungeons.find(d => inD(d, s, t)); if (d) count[d.key] = (count[d.key] || 0) + 1; }
console.log(dungeons.map(d => `${d.name}: ${d.images.length} pictures, ${count[d.key] || 0} steps`).join('\n'));
console.log(`Dungeon maps: ${dungeons.length} dungeons, ${dungeons.reduce((n, d) => n + d.images.length, 0)} pictures (${fetched} fetched now), ${(bytes / 1048576).toFixed(1)} MB, ${Object.values(count).reduce((a, b) => a + b, 0)} steps`);
