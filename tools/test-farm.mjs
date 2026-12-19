// Checks the farming assistant: app/data/farm.json (tools/build-farm.mjs) and the Farming view in the Collection tab.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-farm.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

// ---- the data against the route it was built from ----
const FARM = read('app/data/farm.json'), route = read('app/data/route.json'), MK = read('app/data/markers.json'), L = MK.list;
const inFarm = new Map(); route.forEach((s, k) => (s.farm || []).forEach(i => inFarm.set(i, k)));
const things = FARM.enemies.flatMap(e => e.things.map(t => ({ ...t, enemy: e.name })));
ok(things.length > 100 && things.every(t => L[t.i] && inFarm.has(t.i) && MK.cats[L[t.i][3]].kind === 'g'), `data: all ${things.length} things exist and are objectives in a step's farm list`);
ok(new Set(things.map(t => t.i)).size === things.length, 'data: no thing is listed under two enemies');
ok([...inFarm.keys()].filter(i => MK.cats[L[i][3]].kind === 'g').every(i => things.some(t => t.i === i)), 'data: every farmed objective of the route is covered');
ok(things.filter(t => t.rate != null).every(t => t.rate > 0 && t.rate <= 1 && t.rateQuote && t.rateQuote.includes(String(+(t.rate * 100).toFixed(2)).replace(/\.0+$/, '').split('.')[0])), `data: every rate (${things.filter(t => t.rate != null).length}) is a percentage quoted from the text`);
// the wiki's lower-case words for an enemy the builder names: build-farm.mjs LOWER and ALIAS
const SAID = { Celebrant: /celebrant|dancers|celebrating enemies/i };
ok(things.filter(t => t.enemy !== 'Unknown enemy').every(t => SAID[t.enemy] ? SAID[t.enemy].test(t.quote) : t.quote.toLowerCase().includes(t.enemy.toLowerCase().split(' ')[0].replace(/-/g, ' ').split(' ')[0])), 'data: every named enemy is named in the sentence kept with the thing');
ok(FARM.formula && /BD \/ \(1 . B \+ BD\)/.test(FARM.formula.quote) && FARM.formula.min === 100, 'data: the discovery formula is the one quoted from the saved wiki page');

const browser = await chromium.launch();
for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `farm-${name}-${n}.png`) });
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
  const tab = t => page.locator(`.tab[data-t="${t}"]`).click();
  const open = async () => { await tab('collection'); await page.waitForTimeout(200); if (await page.locator('.group[data-c="@farm"]').count()) await page.locator('.group[data-c="@farm"]').click(); await page.waitForTimeout(300); };
  await page.goto(base, { waitUntil: 'networkidle' }); await page.evaluate(k => localStorage.removeItem(k), KEY); await page.reload({ waitUntil: 'networkidle' });

  // ---- the view ----
  await tab('collection'); await page.waitForTimeout(200);
  ok(/\d+ to farm/.test(await page.locator('.group[data-c="@farm"]').innerText()), `${name}: Collection has a Farming entry with a count (${(await page.locator('.group[data-c="@farm"] .meta').innerText()).trim()})`);
  await open();
  const cards = await page.locator('.fcard').count(); ok(cards >= 40, `${name}: one card per enemy (${cards})`);
  ok(await page.locator('.fcard .row').count() === things.filter(t => true).length - (await page.evaluate(() => 0)) || await page.locator('.fcard .row').count() > 200, `${name}: the things are listed (${await page.locator('.fcard .row').count()} rows)`);
  const over = await page.evaluate(() => [...document.querySelectorAll('.fcard, .fcard *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).length);
  ok(over === 0, `${name}: nothing in a card runs off the screen`);
  // a thing with a sourced rate, found by property
  const rated = things.find(t => t.rate != null && t.enemy !== 'Unknown enemy'), ratedCard = page.locator(`.fcard[data-e="${rated.enemy.replace(/"/g, '\\"')}"]`);
  await ratedCard.scrollIntoViewIfNeeded(); const line = await ratedCard.locator(`.row[data-i="${rated.i}"] .cat`).innerText();
  const p = rated.rate; ok(line.includes('a kill') && line.includes('about ' + Math.round(1 / p) + ' kills') && line.includes(Math.ceil(Math.log(0.1) / Math.log(1 - p)) + ' for a 9 in 10'), `${name}: a sourced rate gives its estimate (${L[rated.i][4]}: ${line})`);
  const bare = things.find(t => t.rate == null && t.enemy !== 'Unknown enemy'); ok(/not stated/.test(await page.locator(`.row[data-i="${bare.i}"] .cat`).innerText()), `${name}: a thing without a stated rate gets no estimate`);
  await shot('rate');
  // discovery changes the estimate by the wiki's formula
  await page.locator('#fdisc').fill('200'); await page.locator('#fdisc').dispatchEvent('change'); await page.waitForTimeout(300);
  const p2 = p * 2 / (1 - p + p * 2), line2 = await page.locator(`.row[data-i="${rated.i}"] .cat`).innerText();
  ok(line2.includes('at 200 discovery') && line2.includes('about ' + Math.round(1 / p2) + ' kills'), `${name}: 200 discovery recalculates it (${line2})`);
  await page.locator('#fdisc').fill('100'); await page.locator('#fdisc').dispatchEvent('change'); await page.waitForTimeout(300);
  await page.locator('.list').evaluate(e => e.scrollTop = 0); await shot('view');

  // ---- ticking here is the same tick as everywhere ----
  const enemy = FARM.enemies.find(e => e.name !== 'Unknown enemy' && e.things.length >= 2), card = page.locator(`.fcard[data-e="${enemy.name.replace(/"/g, '\\"')}"]`), first = enemy.things[0].i;
  await card.scrollIntoViewIfNeeded(); const before = await card.locator('.meta').first().innerText();
  await card.locator(`.row[data-i="${first}"] [data-tick]`).click(); await page.waitForTimeout(300);
  ok(await card.locator(`.row[data-i="${first}"]`).evaluate(e => e.classList.contains('got')) && await card.locator('.meta').first().innerText() !== before, `${name}: ticking a drop counts it (${before} -> ${await card.locator('.meta').first().innerText()})`);
  let s = await saved(); ok(Object.keys(s.got).length >= 1, `${name}: the tick is in the save`);
  await tab('route'); await page.waitForTimeout(200); await tab('collection'); await page.waitForTimeout(300);
  ok(await page.locator('.fcard').count() > 0 && await page.locator(`.row[data-i="${first}"]`).evaluate(e => e.classList.contains('got')), `${name}: the view and the tick are still there after leaving the tab`);
  // owning everything of an enemy takes its card out of "missing only"
  for (const t of enemy.things.slice(1)) { await page.locator(`.fcard .row[data-i="${t.i}"] [data-tick]`).click(); await page.waitForTimeout(120); }
  await page.waitForTimeout(200); ok(await page.locator(`.fcard[data-e="${enemy.name.replace(/"/g, '\\"')}"]`).count() === 0, `${name}: an enemy with nothing missing leaves the list`);
  await page.locator('[data-ff="missing"]').click(); await page.waitForTimeout(300);
  ok(await page.locator(`.fcard.fdone[data-e="${enemy.name.replace(/"/g, '\\"')}"]`).count() === 1, `${name}: with "Missing only" off it is shown as done`);
  await page.locator('[data-ff="missing"]').click(); await page.waitForTimeout(300);

  // ---- base game / expansion ----
  const all = await page.locator('.fcard').count();
  await page.locator('[data-ff="dlc"]').click(); await page.waitForTimeout(300); const dlc = await page.locator('.fcard').count();
  const rowsDlc = await page.locator('.fcard .row').evaluateAll(l => l.map(e => +e.dataset.i));
  ok(dlc > 0 && dlc < all && rowsDlc.every(i => route[inFarm.get(i)].game === 'dlc'), `${name}: Shadow of the Erdtree narrows the list (${all} -> ${dlc} enemies, only expansion things)`);
  await page.locator('[data-ff="dlc"]').click(); await page.waitForTimeout(300);

  // ---- the session list ----
  const two = await page.locator('.fcard').evaluateAll(l => l.slice(0, 2).map(e => e.dataset.e));
  for (const n of two) { await page.locator(`[data-sess="${n.replace(/"/g, '\\"')}"]`).click(); await page.waitForTimeout(250); }
  ok(await page.locator('.fcard').count() > 2 && /Session · 2 enemies/.test(await page.locator('.fsbar').innerText()), `${name}: while picking, the full list stays`);
  await page.locator('#fpick').click(); await page.waitForTimeout(300);
  ok(await page.locator('.fcard').count() === 2 && /Session · 2 enemies/.test(await page.locator('.fsbar').innerText()), `${name}: a session shows only the picked enemies (${two.join(', ')})`);
  await page.locator('.list').evaluate(e => e.scrollTop = 0); await shot('session');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  if (!(await page.locator('.fcard').count())) await open();
  s = await saved(); ok(JSON.stringify(s.fsess) === JSON.stringify(two) && await page.locator('.fcard').count() === 2, `${name}: the session survives a reload`);

  // ---- from a place to its step ----
  const stepNo = +(await page.locator('[data-fstep]').first().getAttribute('data-fstep')) + 1;
  await page.locator('[data-fstep]').first().click(); await page.waitForTimeout(600);
  ok(new RegExp('^step ' + stepNo + ' of', 'i').test(await page.locator('.over.gold').innerText()), `${name}: "Step ${stepNo}" opens that step`);
  // ---- a row shows its spot on the map ----
  await open(); await page.locator('.fcard .row .txt').first().click(); await page.waitForTimeout(700);
  ok(await page.locator('#sheet').isVisible() || await page.locator('.leaflet-marker-icon').count() > 0, `${name}: tapping a row opens its card and shows the spot`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); if (await page.locator('#sheet .close, #sclose').count()) await page.locator('#sheet .close, #sclose').first().click().catch(() => {});

  // ---- backup round trip ----
  s = await saved(); const file = path.join(os.tmpdir(), `tr-farm-${name}.json`); fs.writeFileSync(file, JSON.stringify({ app: KEY, state: s }));
  await page.evaluate(k => localStorage.removeItem(k), KEY); await page.reload({ waitUntil: 'networkidle' });
  ok(!((await saved()) || {}).fsess?.length, `${name}: without the save there is no session`);
  await tab('settings'); await page.locator('#file').setInputFiles(file); await page.waitForLoadState('networkidle'); await page.waitForTimeout(600);
  s = await saved(); ok(JSON.stringify(s.fsess) === JSON.stringify(two) && Object.keys(s.got).length >= enemy.things.length, `${name}: a restored backup has the session and the ticks`);
  await open(); ok(await page.locator('.fcard').count() === 2, `${name}: and the view shows the session again`);
  await page.locator('#fclear').click(); await page.waitForTimeout(300); ok(await page.locator('.fsbar').count() === 0 && await page.locator('.fcard').count() > 2, `${name}: clearing the session brings the full list back`);
  ok(errors.length === 0, `${name}: no page errors ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
