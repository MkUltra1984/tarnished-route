// Completion profiles (PLAN.md section 02): which steps the Story needs, which things the achievements need.
//   node tools/build-profiles.mjs      after build-journey; writes app/data/profiles.json
// Sources, both saved pages, nothing from memory:
//   story  raw/Game_Progress_Route.html and raw/Shadow_of_the_Erdtree_Walkthrough.html are not a list of "required"
//          things, so Story is defined narrowly and stated in "note": the steps that hold a boss the wiki's Game
//          Progress Route names in its numbered lists, the chapters Starting Out and Endings, and the steps the
//          journey plan orders by hand around them. In the expansion: the remembrance bosses.
//   ach    raw/redmaw/achievements.html: the bosses, shardbearers and legendary weapons / ashes / spells / talismans
//          the base game's achievements ask for (the expansion has none).
import fs from 'node:fs'; import * as cheerio from 'cheerio';
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const route = read('app/data/route.json'), MK = read('app/data/markers.json'), L = MK.list;
const nrm = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/\bthe\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
const KEYS = ['m', 'n', 'sell', 'farm'], stepOf = new Map(); route.forEach(s => KEYS.forEach(k => (s[k] || []).forEach(i => stepOf.set(i, s))));
const report = [];

// ---- achievements ----
const A = cheerio.load(fs.readFileSync('raw/redmaw/achievements.html', 'utf8')), ach = new Set(), unmatched = [];
const find = (name, cats) => { const n = nrm(name); const hit = L.flatMap((a, i) => cats.includes(a[3]) && (nrm(base(a[4])) === n || nrm(a[4]) === n || nrm(base(a[4])).replace(/ ashes$/, '') === n || nrm(base(a[4])).split(' ')[0] === n.split(' ')[0] && nrm(base(a[4])).includes(n)) ? [i] : []); return hit; };
A('h2,h3').each((_, h) => { const head = A(h).text().trim(); const cats = /Bosses|Shardbearers/.test(head) ? ['Bosses'] : /Weapons/.test(head) ? ['Weapons'] : /Ashes/.test(head) ? ['Spirit Ashes'] : /Spells/.test(head) ? ['Spells'] : /Talismans/.test(head) ? ['Talismans'] : null; if (!cats) return;
  let n = A(h).next(); while (n.length && !n.is('h2,h3')) { n.find('input[type=checkbox]').each((_, b) => { const line = A(b).closest('li').text().replace(/\s+/g, ' ').trim(), name = line.split(':')[0].replace(/^MISSABLE\s+/, '').replace(/^Shardbearer\s+/, '');
      // a shardbearer is named by first name only; the line after the colon names the boss in full
      let hit = find(name, cats); if (!hit.length && cats[0] === 'Bosses') hit = L.flatMap((a, i) => a[3] === 'Bosses' && nrm(a[4]).split(' ')[0] === nrm(name).split(' ')[0] && nrm(line).includes(nrm(base(a[4]).split(',')[0])) ? [i] : []);
      // "Maliketh the Black Blade" is "Beast Clergyman / Maliketh, The Black Blade" on the map; Hoarah Loux is the second Godfrey
      if (!hit.length && cats[0] === 'Bosses') hit = L.flatMap((a, i) => a[3] === 'Bosses' && nrm(a[4]).includes(nrm(name)) ? [i] : []);
      if (!hit.length && /^Hoarah Loux/.test(name)) hit = L.flatMap((a, i) => a[3] === 'Bosses' && /^Godfrey, First Elden Lord/.test(a[4]) && /Hoarah Loux/i.test(a[4] + ' ' + (a[5] || '')) ? [i] : []);
      hit = hit.filter(i => stepOf.has(i) || MK.hold.includes(i)); if (hit.length) hit.forEach(i => ach.add(i)); else unmatched.push(head.replace(/\d.*$/, '') + ': ' + name); }); n = n.next(); } });
report.push(`achievements: ${ach.size} markers; not matched: ${unmatched.join(' | ') || 'none'}`);

// ---- story ----
const G = cheerio.load(fs.readFileSync('raw/Game_Progress_Route.html', 'utf8')), said = nrm(G('ol li').map((_, e) => G(e).text()).get().join(' . '));
const names = {}; L.forEach((a, i) => { if (a[3] === 'Bosses') (names[nrm(base(a[4]))] ??= []).push(i); });
const story = new Set();
for (const [n, ids] of Object.entries(names)) { const first = n.split(' ')[0];   // "Fight Margit": the page names some bosses by first name only
  if (n.length < 6 || !said.includes(n) && !(first.length >= 6 && n !== first && new RegExp('(fight|defeat|face|kill) ' + first + '\\b').test(said))) continue; const here = ids.map(i => stepOf.get(i)).filter(s => s && s.game === 'base' && !s.journey).sort((a, b) => route.indexOf(a) - route.indexOf(b));
  // a name the map uses more than twice is a field boss met again and again (Night's Cavalry): not the story's,
  // unless the page names it by first name ("Fight Margit"): then the first one the route meets
  for (const s of ids.length <= 2 ? here : said.includes(n) ? [] : here.slice(0, 1)) story.add(s.id); }
for (const s of route) { if (s.journey) continue; if (/^(Starting Out|Endings)$/.test(s.region)) story.add(s.id);
  // the expansion: its remembrance bosses
  if (s.game === 'dlc' && KEYS.some(k => (s[k] || []).some(i => L[i][3] === 'Remembrances'))) story.add(s.id);
  if (s.id === 'arrival:shadow' || s.closes) story.add(s.id); }
// a boss whose own wiki page says it cannot be skipped ("This is not an optional boss"): Sir Gideon Ofnir, whom the
// Game Progress Route only names in a paragraph, and the first phase of Messmer. The lines are read from the saved
// boss pages (raw/cards/, not in the repository) and kept in data/boss-required.json, which is read when they are absent.
const REQ_FILE = 'data/boss-required.json', C = read('app/data/cards.json'), slugOf = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
let required = fs.existsSync(REQ_FILE) ? read(REQ_FILE) : {};
if (fs.existsSync('raw/cards')) { required = {}; for (const pg of new Set(L.filter(a => a[3] === 'Bosses').map(a => C.by[a[4]]).filter(Boolean))) { const f = 'raw/cards/' + slugOf(pg) + '.html'; if (!fs.existsSync(f)) continue;
    const $ = cheerio.load(fs.readFileSync(f, 'utf8')), line = $('#mw-content-text li').map((_, e) => $(e).text().replace(/\s+/g, ' ').trim()).get().find(t => /\bnot an optional boss\b|\bboss is not optional\b/i.test(t) && t.length < 200 && !/does not have to be defeated/i.test(t));   /* the Grafted Scion of the tutorial: met again later as an ordinary enemy */
    if (line) required[pg] = line; }
  fs.writeFileSync(REQ_FILE, JSON.stringify(Object.fromEntries(Object.entries(required).sort()), null, 1)); }
const byPage = []; L.forEach((a, i) => { if (a[3] !== 'Bosses' || !required[C.by[a[4]]]) return; const s = stepOf.get(i); if (s && !s.journey) { if (!story.has(s.id)) byPage.push(a[4]); story.add(s.id); } });
report.push('story, added because the boss page says it is not optional: ' + (byPage.join(' | ') || 'none') + ' (pages: ' + Object.keys(required).join(', ') + ')');
report.push(`story: ${story.size} of ${route.length} steps`);
const out = { note: "Story: the steps holding a boss that the wiki's Game Progress Route names in its numbered lists (a name the map uses more than twice is left out, unless the page names the boss by first name: then the first one the route meets), the chapters Starting Out and Endings, the points of no return, and in Shadow of the Erdtree the remembrance bosses; and every boss whose own wiki page says \"This is not an optional boss\" (" + Object.entries(required).map(([k, v]) => k + ': \"' + v + '\"').join('; ') + "). Achievements: the bosses and legendary weapons, ashes, spells and talismans on the completion sheet's achievements page.",
  story: route.filter(s => story.has(s.id)).map(s => s.id), ach: [...ach].sort((a, b) => a - b) };
fs.writeFileSync('app/data/profiles.json', JSON.stringify(out));
console.log(report.join('\n'));
console.log(out.story.map(id => route.find(s => s.id === id).title).join(' | '));
