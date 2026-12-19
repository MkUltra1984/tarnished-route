// Farming assistant (PLAN.md section 05): which enemy drops each farmed thing, where, and how often.
//   node tools/build-farm.mjs      after build-journey; writes app/data/farm.json
// Only saved wiki text is read, nothing comes from memory:
//   the things     every objective in a step's "farm" list of app/data/route.json
//   the enemy      the thing's own map line (markers.json list[i][5]), then the "where" lines of its wiki page
//                  (cards.json): "dropped by X", "drops from X", "chance to drop from X", "X drop the ...".
//                  A sentence that names no enemy leaves the thing under "Unknown enemy": no guessing.
//   the rate       only a percentage the same text states for the drop, kept with its sentence
//   the formula    raw/farm/discovery.html (the wiki's Discovery page, fetched once): BD / (1 - B + BD)
// farm.json: { formula: { quote, source, min, max }, enemies: [{ name, things: [{ i, rate?, quote, from }] }] }
//   i = marker index; the place of a thing is its step (the app knows it); enemies in route order.
import fs from 'node:fs'; import * as cheerio from 'cheerio';
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const route = read('app/data/route.json'), MK = read('app/data/markers.json'), C = read('app/data/cards.json'), L = MK.list;
const clean = t => t.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

// ---- the formula, from the saved page ----
const DISC = 'raw/farm/discovery.html';
if (!fs.existsSync(DISC)) { fs.mkdirSync('raw/farm', { recursive: true });
  const r = await fetch('https://eldenring.wiki.fextralife.com/Discovery', { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36' } });
  if (r.ok) fs.writeFileSync(DISC, await r.text()); else console.log('Discovery page not fetched:', r.status); }
let formula = null;
if (fs.existsSync(DISC)) { const $ = cheerio.load(fs.readFileSync(DISC, 'utf8')), t = clean(($('#wiki-content-block').length ? $('#wiki-content-block') : $('body')).text());
  const m = t.match(/B: Item.s base drop rate.*?Formula: BD \/ \(1 . B \+ BD\)/), range = t.match(/Discovery stat divided by 100, from (\d(?:\.\d+)?) to (\d(?:\.\d+)?)/);
  if (m && range) formula = { quote: m[0], source: 'https://eldenring.wiki.fextralife.com/Discovery', min: Math.round(range[1] * 100), max: Math.round(range[2] * 100) }; }

// ---- enemy and rate ----
const NAME = "((?:[A-Z][\\w'-]+)(?:(?:\\s+of\\s+the|\\s+of|\\s+the)?\\s+[A-Z][\\w'-]+){0,4})";
const LEAD = "(?i:the\\s+|any\\s+|all\\s+|all other\\s+|an?\\s+|one of the\\s+(?:multiple\\s+)?|some\\s+|several\\s+|two specific\\s+|regular\\s+|spectral\\s+|phantom\\s+|larger of the\\s+|flying\\s+|celebrating\\s+|certain\\s+|most\\s+|various\\s+)*";
const PATTERNS = [
  new RegExp('(?i:dropp?ed|drops?|drop|looted|farmed|obtained|loot|dropping)\\s+(?:as (?:a )?drops?\\s+)?(?:by|from|off of|off)\\s+' + LEAD + NAME),
  new RegExp('(?:by|from) killing\\s+' + LEAD + NAME),
  new RegExp('^' + LEAD.replace('(?:', '(?:The\\s+|') + NAME + '\\s+(?:drop|drops|can drop|may drop)\\b'),
];
// what such a sentence can name that is no enemy
const NOT = /^(Elden|Site|Sites|Map|Shadow|Erdtree|Liurnia|Limgrave|Caelid|Altus|Leyndell|Stormveil|Raya Lucaria Academy|Castle|Fort|Mt|Mountaintops|Weeping|Siofra|Ainsel|Nokron|Nokstella|Dragonbarrow|Gelmir|Consecrated|Miquella's Haligtree|Farum|Journey|NG|Video|Location|Armor|Weapon|Set|There|This|These|They|It|The|You|Random|Chance|Possible|Dropped|Drops|Note|See|Thet|Can|Also|Has|Most|Each|One|Both|All|Any|Some|Soldier|Soldiers|Enemies|Patches|Second)$/;
const singular = n => n.replace(/\s+(Fastest|Easily|Found|Can|That|Who|When|And|In|At|On|Near|Around|Inside|Wielding|Using|Scattered)$/, '').replace(/\bSwordstresses\b/, 'Swordstress').replace(/\bSwordsmen\b/, 'Swordsman').replace(/^Second Generation/, 'Second-Generation').replace(/\s+(enemies|enemy|Enemies|Enemy)$/, '').replace(/\b(\w+?)(ies)$/, (m, a) => /Enem$/.test(a) ? m : m).replace(/(Knight|Soldier|Monk|Page|Omen|Imp|Guardian|Commoner|Sellsword|Albinauric|Envoy|Warrior|Militiaman|Mage|Assassin|Archer|Golem|Skeleton|Noble|Footsoldier|Foot Soldier|Perfumer|Servant|Troll|Giant|Wolf|Rat|Bat|Dog|Crab|Miner|Digger|Zombie|Beastman|Cleanrot Knight|Curseblade|Bloodfiend|Marionette|Avionette|Sorcerer|Swordstress|Clayman|Highwayman|Bandit|Exile|Duelist|Shaman|Follower|Demi-Human|Demi-human|Misbegotten|Kindred|Snail|Revenant|Burial Watchdog|Man-Serpent|Serpent|Oracle|Celebrant|Villager|Prisoner|Lordsworn|Redmane|Mausoleum Knight|Banished Knight|Priest|Hunter|Battlemage|Scarab|Wraith|Slug|Ant|Knights? of the Solitary Gaol)s\b/g, '$1').replace(/\bHighwaymen\b/, 'Highwayman').replace(/\bMilitiamen\b/, 'Militiaman').replace(/\bBeastmen\b/, 'Beastman').replace(/\bClaymen\b/, 'Clayman').replace(/\bWolves\b/, 'Wolf').trim();
const sentences = t => clean(t).split(/(?<=[.!?])\s+(?=[A-Z(])/).filter(Boolean);
function enemyOf(text) { for (const s of sentences(text)) { const one = s.trim(); for (const re of PATTERNS) { const m = one.match(re); if (!m) continue; let n = singular(m[1].trim()); const first = n.split(' ')[0];
      if (NOT.test(first) && n.split(' ').length === 1 || NOT.test(n) || /^(Site of Grace|Elden Ring)/.test(n) || n.length < 3) continue; return { name: n, quote: one }; } } return null; }
function rateOf(text) { for (const s of sentences(text)) { if (!/drop|chance|loot|farm/i.test(s)) continue; const m = s.match(/(\d+(?:\.\d+)?)\s?%/); if (m && +m[1] > 0 && +m[1] <= 100) return { rate: +m[1] / 100, quote: s.trim() }; } return null; }

const by = new Map(), order = []; let named = 0, rated = 0; const unknown = [];
route.forEach(s => (s.farm || []).forEach(i => { if (MK.cats[L[i][3]].kind !== 'g') return;
  const own = L[i][5] || '', page = C.pages[C.by[L[i][4]]], where = ((page && page.where) || []).join(' ');
  const e = enemyOf(own) || enemyOf(where), r = rateOf(own) || rateOf(where);
  const thing = { i, quote: (e ? e.quote : sentences(own)[0] || '').slice(0, 300), from: e ? (enemyOf(own) ? 'map' : 'page') : null };
  if (r) { thing.rate = r.rate; thing.rateQuote = r.quote.slice(0, 300); rated++; }
  const name = e ? e.name : 'Unknown enemy'; if (e) named++; else unknown.push(L[i][4]);
  if (!by.has(name)) { by.set(name, []); order.push(name); } by.get(name).push(thing); }));
// one spelling per enemy: "Godrick Soldier" and "Godrick Soldiers" were merged above; merge names that differ only in case
// ... and two the wiki spells two ways: "Raya Lucarian Soldier", and a Lesser Cleanrot Knight named by its weapon
const ALIAS = { 'raya lucarian soldier': 'Raya Lucaria Soldier', 'scythe-wielding lesser cleanrot knight': 'Lesser Cleanrot Knight' };
const merged = new Map(); for (const n0 of order) { const n = ALIAS[n0.toLowerCase()] || n0; if (n !== n0) by.set(n, [...(by.get(n) || []), ...by.get(n0)]), by.delete(n0); }
for (const n of [...by.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b))) { const k = n.toLowerCase(); if (!merged.has(k)) merged.set(k, { name: n, things: [] }); merged.get(k).things.push(...by.get(n)); }
const enemies = [...merged.values()].filter(e => e.name !== 'Unknown enemy'); const unk = merged.get('unknown enemy'); if (unk) enemies.push(unk);
fs.writeFileSync('app/data/farm.json', JSON.stringify({ formula, enemies }));
const total = enemies.reduce((n, e) => n + e.things.length, 0);
console.log(`${total} farmed things | ${named} with an enemy (${enemies.length - (unk ? 1 : 0)} enemies) | ${rated} with a stated rate | ${unknown.length} unknown enemy`);
console.log('formula:', formula ? formula.quote.slice(-60) + ' | discovery ' + formula.min + '-' + formula.max : 'not found on the saved page');
if (process.argv.includes('--list')) { for (const e of enemies) console.log(e.name.padEnd(34), e.things.map(t => L[t.i][4] + (t.rate ? ' ' + (t.rate * 100) + '%' : '')).join(', ').slice(0, 200)); console.log('unknown:', unknown.join(' | ')); }
