// Checks the Back button (browser / Android): it closes what is open on top, one layer at a time, and leaves the
// app only from a tab's own first level; opening and closing by the app's own buttons never piles up history.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-back.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots';
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

for (const [name, w, h] of [['phone', 412, 915], ['desktop', 1366, 850]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: name === 'phone' });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const back = async () => { await page.evaluate(() => history.back()); await wait(450); };
  const inApp = () => page.url().startsWith(base) && !page.url().includes('leave.html');
  const depth = () => page.evaluate(() => history.state && history.state.tr || 0), len = () => page.evaluate(() => history.length);
  const sheetOpen = () => page.evaluate(() => !document.querySelector('#sheet').hidden), dialogOpen = () => page.evaluate(() => !!document.querySelector('dialog[open]'));
  const h1 = () => page.locator('#pane .listhead h1').innerText().catch(() => '');
  const tab = async t => { await page.locator(`.tab[data-t="${t}"]`).click(); await wait(); };
  // a page before the app, so "Back leaves the app" can be seen (the same server, a file that does not exist)
  const start = async (q = '') => { await page.goto(base + 'leave.html', { waitUntil: 'domcontentloaded' }).catch(() => {}); await page.goto(base + q, { waitUntil: 'networkidle' }); await wait(400); };

  await start(); await page.evaluate(() => localStorage.clear()); await start();
  const len0 = await len();
  ok(await depth() === 0, `${name}: nothing open, no history entry of the app's own`);

  // ---- a card: Back closes it, the app is still there ----
  await tab('bosses'); await page.locator('#pane .row .txt').first().click(); await wait(400);
  ok(await sheetOpen() && await depth() === 1, `${name}: a boss card is open and has one history entry`);
  await page.screenshot({ path: path.join(dir, `back-${name}-card.png`) });
  await back();
  ok(!(await sheetOpen()) && inApp() && await h1() === 'Bosses' && await depth() === 0, `${name}: Back closes the card, the Bosses list is still there`);
  await tab('route'); ok(await depth() === 0, `${name}: switching tabs adds no entry`);

  // ---- Jump to (dialog) ----
  await page.locator('#browse').click(); await wait(400);
  ok(await dialogOpen() && await depth() === 1, `${name}: Jump to is open with one entry`);
  await back(); ok(!(await dialogOpen()) && inApp() && await depth() === 0, `${name}: Back closes Jump to`);

  // ---- nested: Collection group, then a card in it: one at a time ----
  await tab('collection'); await page.locator('#pane .group[data-c="Armor"]').click(); await wait(400);
  ok(await h1() === 'Armor' && await depth() === 1, `${name}: an opened Collection group is one entry`);
  await page.locator('#pane .row .txt').first().click(); await wait(400);
  ok(await sheetOpen() && await depth() === 2, `${name}: a card inside it is a second entry`);
  await back(); ok(!(await sheetOpen()) && await h1() === 'Armor' && await depth() === 1, `${name}: Back closes the card, the group stays`);
  await back(); ok(await h1() === 'Collection' && inApp() && await depth() === 0, `${name}: Back again returns to the Collection's first level`);

  // ---- Progress, the plan from it, and a gear row from it ----
  await tab('route'); await page.locator('.steprow .meta').click(); await wait(400);
  ok(await h1() === 'Progress' && await depth() === 1, `${name}: Progress is one entry`);
  await page.locator('#pgplan').click(); await wait(400);
  ok(await h1() === 'Journey 2 plan' && await depth() === 2, `${name}: the plan opened from Progress is a second entry (${await h1()})`);
  await back(); ok(await h1() === 'Progress' && await depth() === 1, `${name}: Back from the plan returns to Progress`);
  await page.locator('#pggear .pgrow').first().click(); await wait(400);
  const cat = await h1(); ok(cat !== 'Progress' && await depth() === 2, `${name}: a gear row opens its Collection list (${cat})`);
  await page.locator('#pane .back').click(); await wait(500);
  ok(await h1() === 'Progress' && await depth() === 1, `${name}: its own back button returns to Progress and gives the entry back`);
  await page.locator('.tab[data-t="route"]').click(); await wait(500);
  ok(await page.locator('#pane h1.title').count() === 1 && await depth() === 0, `${name}: a tap on the Route tab leaves Progress for the route`);

  // ---- map: full screen and legend ----
  await page.locator('#full').click(); await wait(400); await page.locator('#legendb').click(); await wait(400);
  ok(await depth() === 2 && await page.evaluate(() => document.querySelector('#app').classList.contains('mapfull') && !document.querySelector('#legend').hidden), `${name}: full screen map with the legend is two entries`);
  await back(); const afterOne = await page.evaluate(() => [document.querySelector('#app').classList.contains('mapfull'), !document.querySelector('#legend').hidden]);
  ok(afterOne.filter(Boolean).length === 1 && await depth() === 1, `${name}: Back closes one of them`);
  await back(); ok(await page.evaluate(() => !document.querySelector('#app').classList.contains('mapfull') && document.querySelector('#legend').hidden) && inApp() && await depth() === 0, `${name}: Back again closes the other`);

  // ---- a quest ----
  await tab('quests'); await page.locator('#pane .qline summary').first().click(); await wait(500);
  ok(await page.locator('#pane .qline[open]').count() === 1 && await depth() === 1, `${name}: an opened quest is one entry`);
  await back(); ok(await page.locator('#pane .qline[open]').count() === 0 && await h1() === 'Quests' && await depth() === 0, `${name}: Back closes the quest`);

  // ---- open and close by the app's own buttons twenty times: history does not grow, one Back then leaves ----
  await tab('bosses'); const lenA = await len();
  for (let k = 0; k < 20; k++) { await page.locator('#pane .row .txt').first().click(); await wait(120); await page.locator('#sheet .cx').click(); await wait(180); }
  await wait(500);
  ok(await depth() === 0 && await len() <= lenA + 1, `${name}: twenty cards opened and closed by their button: history ${lenA} -> ${await len()}, depth ${await depth()}`);
  ok(inApp(), `${name}: still in the app`);
  await back(); await wait(300);
  ok(!inApp(), `${name}: one Back at a tab's first level leaves the app (${page.url().replace(base, '/')})`);

  // ---- a ?step= link, a reload with something open, steps ----
  await start('?step=40&tab=route'); await wait(300);
  const t40 = await page.locator('.over.gold').innerText(); ok(/step 41 /i.test(t40) && await depth() === 0, `${name}: ?step=40 still opens that step (${t40})`);
  await page.locator('#browse').click(); await wait(400); ok(page.url().includes('step=40') && await depth() === 1, `${name}: a layer over a ?step= link keeps the address`);
  await back(); ok(!(await dialogOpen()) && page.url().includes('step=40') && inApp(), `${name}: Back closes it and the link's step is still shown`);
  await start(); await tab('route'); const lenS = await len(); for (let k = 0; k < 5; k++) { await page.locator('#forward').click(); await wait(80); }
  ok(await depth() === 0 && await len() === lenS, `${name}: plain step moves add no entries`);
  await page.locator('#browse').click(); await wait(400); await page.reload({ waitUntil: 'networkidle' }); await wait(700);
  ok(!(await dialogOpen()) && await depth() === 0 && inApp(), `${name}: a reload with Jump to open comes back clean (depth ${await depth()})`);
  await back(); await wait(300); ok(!inApp(), `${name}: and Back then leaves, with nothing left over`);

  // ---- switching character with the legend and the full-screen map open leaves no entry behind ----
  await start(); await tab('settings'); await page.locator('#cadd').click(); await wait(150); await page.locator('#nname').fill('Other');
  await Promise.all([page.waitForEvent('load'), page.locator('#ncreate').click()]); await wait(500);
  await start();
  await page.locator('#legendb').click(); await wait(400); await page.locator('.tab[data-t="settings"]').dispatchEvent('click'); await wait(400); const dS = await depth();   /* the open legend may lie over the row: the tap is sent to the button itself */
  await Promise.all([page.waitForEvent('load'), page.locator('#chars [data-switch]').first().dispatchEvent('click')]); await wait(900);
  ok(dS >= 1 && await depth() === 0, `${name}: a switch with the legend open (depth ${dS}) starts the other character at the app's first entry`);   /* history.length also counts the entry ahead, so it is not compared */
  await back(); ok(!inApp(), `${name}: one Back after that switch leaves the app`);

  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
