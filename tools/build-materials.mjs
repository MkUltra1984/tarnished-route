// Materials tab: one entry per material, however the wiki's map happened to title each place.
//   node tools/build-materials.mjs      after build-journey (it reads app/data/markers.json); writes app/data/materials.json
// The wiki's map titles a material place freely: "Arrow x10", "Crystal Dart 4x", "Dragonwound Grease -1x Atlus Plateau",
// "Smithing Stone (5) - 1x Mt. Gelmir", "Golden Rune [7]- Altus Tunnel". Grouped by title, one material became several
// entries. This reads the name and the count out of each title; markers.json itself is left as the route build wrote it.
// Only the map data and the saved wiki pages are read, nothing comes from memory:
//   name      the title up to the first " - " (a hyphen with a space on either side, or straight after "]" or ")"),
//             without its count, without a trailing "(...)" and without a trailing place letter ("... [4] B").
//             "(5)" after a material that also exists as "[5]" is the tier: "Smithing Stone (5)" = "Smithing Stone [5]".
//             A tier in square brackets, "+1" and "(Fletched)" belong to the name and are never merged away.
//   count     "xN" or "Nx" in the title; else "xN <name>" in the marker's own line; else 1
//   spelling  a name one letter away from (or equal but for capitals to) another name of the same list is the same
//             material; the spelling the map uses more often wins, the saved wiki pages decide a draw. Names that
//             differ in a digit are never merged.
//   category  a material the map files under two categories goes where most of its places are; a draw stays split.
//   drop      DROP: things the map files as a material that the saved place pages link as an item of their own.
// materials.json: { note, name: { i: name }, qty: { i: n } (only n > 1), cat: { i: category } (only when moved), drop: [i] }
//   i = marker index. Every marker of kind "x" has a name unless it is in drop.
import fs from 'node:fs';
const MK = JSON.parse(fs.readFileSync('app/data/markers.json', 'utf8'));
const DROP = new Set(['Dueling Shield']);   // raw/places/shadow-keep.html links it as /Dueling_Shield, an item page; the map only uses the upgrade icon for it
const KEEP = /^\((Fletched)\)$/i;
const SEP = /\s+-\s*|\s*-\s+|(?<=[\])])-/;

const rows = [];
MK.list.forEach((m, i) => { const c = MK.cats[m[3]]; if (c && c.kind === 'x' && !(MK.alias && MK.alias[i] != null)) rows.push({ i, cat: m[3], title: m[4], desc: m[5] || '' }); });

// which names carry a tier in square brackets somewhere on the map
const tiered = new Set(); for (const r of rows) { const t = r.title.match(/^(.+?) \[\d+\]/); if (t) tiered.add(t[1]); }

function read(title) {
  let qty = 0, t = title;
  t = t.replace(/(^|[\s-])x(\d+)\b|\b(\d+)x(?=\s|$)/i, (all, pre, a, b) => { qty = +(a || b); return pre === '-' ? '-' : ' '; });
  t = t.split(SEP)[0].replace(/\s*\([^)]*$/, '').replace(/\s+/g, ' ').trim();   // a bracket the split cut open: "Dragon Heart (Magma Wyrm - Mt. Gelmir Lava Pool)"
  for (let p; p !== t;) {
    p = t;
    const par = t.match(/\s*(\([^)]*\))$/);
    if (par && !KEEP.test(par[1])) {
      const n = par[1].match(/^\((\d+)\)$/), base = t.slice(0, par.index).trim();
      t = n && tiered.has(base) ? `${base} [${n[1]}]` : base;
    }
    t = t.replace(/\s+[A-Z]$/, '').trim();
  }
  return { name: t, qty };
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const r of rows) {
  const { name, qty } = read(r.title); r.name = name; r.qty = qty;
  if (!r.qty) {   // the marker's own line: "x6 Smithing Stone (1) can be looted", "3x can be obtained"
    const first = esc(name.split(' ')[0]), d = r.desc.match(new RegExp(`\\bx(\\d+)\\s+${first}`, 'i')) || r.desc.match(/^(\d+)x\b/);
    r.qty = d ? +d[1] : 1;
  }
}

// spelling: one letter apart, or the same but for capitals
const corpus = ['raw/walkthrough.html', 'raw/Shadow_of_the_Erdtree_Walkthrough.html', ...fs.readdirSync('raw/places').map(f => 'raw/places/' + f)].filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const inPages = n => corpus.split(n).length - 1;
const near = (a, b) => {
  if (a.toLowerCase() === b.toLowerCase()) return true;
  if (a.replace(/\d/g, '') !== a || b.replace(/\d/g, '') !== b) { if (a.replace(/\d+/g, '#') === b.replace(/\d+/g, '#')) return false; }
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
  return x - i + 1 <= 1 && y - i + 1 <= 1;
};
const count = new Map(); for (const r of rows) count.set(r.name, (count.get(r.name) || 0) + 1);
const names = [...count.keys()], spell = new Map(), merged = [];
for (const a of names) for (const b of names) {
  if (a >= b || !near(a, b)) continue;
  const ca = count.get(a), cb = count.get(b), win = ca !== cb ? (ca > cb ? a : b) : (inPages(a) >= inPages(b) ? a : b), lose = win === a ? b : a;
  spell.set(lose, win); merged.push(`${lose} -> ${win}`);
}
for (const r of rows) { let n = r.name, k = 0; while (spell.has(n) && k++ < 5) n = spell.get(n); r.name = n; }

// What the map data cannot settle is read from the item's own saved wiki page (raw/gaps/, tools/fetch-gaps.mjs);
// the sentence must be on the page or the build stops.
//   a name the wiki has no page for, and the page that is the same thing
//   the category of a material the map files half and half
const gap = (slug, must) => { const f = 'raw/gaps/' + slug + '.html'; if (!fs.existsSync(f)) throw new Error('page not saved: ' + f + ' (run node tools/fetch-gaps.mjs)'); if (!fs.readFileSync(f, 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').includes(must)) throw new Error(f + ' no longer says: ' + must); };
const PAGE_NAME = { 'Ghosflame Bloom': ['Ghostflame Bloom', 'ghostflame-bloom', 'Ghostflame Bloom is a Crafting Material'],   // no page "Ghosflame Bloom"
  'Immunized Meat': ['Immunizing Cured Meat', 'immunizing-cured-meat', 'Siofra River Well'] };                                 // no page "Immunized Meat"; the marker is a corpse in Siofra River, a place that page lists
const PAGE_CAT = { 'Root Resin': ['Crafting Materials', 'root-resin', 'Root Resin is a Crafting Material'], 'Immunizing Cured Meat': ['Consumables', 'immunizing-cured-meat', 'Immunizing Cured Meat is a Consumable Item'] };
for (const [from, [to, slug, must]] of Object.entries(PAGE_NAME)) { if (!rows.some(r => r.name === from)) continue; gap(slug, must); for (const r of rows) if (r.name === from) r.name = to; merged.push(`${from} -> ${to} (the wiki's page)`); }

// category: where most of a material's places are
const moved = [];
const byName = new Map(); for (const r of rows) { if (!byName.has(r.name)) byName.set(r.name, []); byName.get(r.name).push(r); }
for (const [n, l] of byName) {
  const per = {}; for (const r of l) per[r.cat] = (per[r.cat] || 0) + 1;
  const top = Object.entries(per).sort((a, b) => b[1] - a[1]);
  if (PAGE_CAT[n]) { const [to, slug, must] = PAGE_CAT[n]; gap(slug, must); for (const r of l) if (r.cat !== to) r.to = to; if (l.some(r => r.to)) moved.push(`${n}: ${top.map(x => x.join(' ')).join(', ')} -> ${to} (the wiki's page: "${must}")`); continue; }
  if (top.length < 2) continue;
  if (top[0][1] === top[1][1]) { moved.push(`${n}: split stays (${top.map(x => x.join(' ')).join(', ')})`); continue; }
  for (const r of l) if (r.cat !== top[0][0]) r.to = top[0][0];
  moved.push(`${n}: ${top.slice(1).map(x => x.join(' ')).join(', ')} -> ${top[0][0]}`);
}

const out = { note: 'Built by tools/build-materials.mjs from app/data/markers.json: the material and the count read from each map title.', name: {}, qty: {}, cat: {}, drop: [] };
for (const r of rows) {
  if (DROP.has(r.name)) { out.drop.push(r.i); continue; }
  out.name[r.i] = r.name; if (r.qty > 1) out.qty[r.i] = r.qty; if (r.to) out.cat[r.i] = r.to;
}
fs.writeFileSync('app/data/materials.json', JSON.stringify(out));

const kept = rows.filter(r => !DROP.has(r.name)), per = {};
for (const r of kept) (per[r.to || r.cat] ??= new Set()).add(r.name);
const groups = new Map(); for (const r of kept) { const k = (r.to || r.cat) + ' / ' + r.name; if (!groups.has(k)) groups.set(k, new Set()); groups.get(k).add(r.title.split(SEP)[0].trim()); }
const report = ['Materials: ' + kept.length + ' places, ' + Object.entries(per).map(([c, s]) => `${c} ${s.size}`).join(', '), '', 'Spelling:', ...merged.map(x => '  ' + x), '', 'Category:', ...moved.map(x => '  ' + x), '', 'Dropped: ' + [...DROP].join(', '), '', 'Titles read as one material:',
  ...[...groups].filter(([, s]) => s.size > 1).sort().map(([k, s]) => `  ${k}  <=  ${[...s].join(' | ')}`)];
fs.writeFileSync('data/materials-report.txt', report.join('\n') + '\n');
console.log(report[0] + '; spelling ' + merged.length + ', category ' + moved.length + ', dropped ' + out.drop.length + '; ' + Object.keys(out.qty).length + ' places with a count');
