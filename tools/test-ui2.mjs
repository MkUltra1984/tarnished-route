// Checks the reading settings, the map tools (full screen, legend, your own pins), notes per step and "Later".
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-ui2.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

for (const [name, w, h] of [['phone', 390, 844], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `ui2-${name}-${n}.png`) });
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
  const title = () => page.locator('.title').innerText(), tab = t => page.locator(`.tab[data-t="${t}"]`).click();
  const inside = async sel => { const b = await page.locator(sel).boundingBox(); return b && b.x >= 0 && b.y >= 0 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5; };

  // ---- a save written before these features existed still loads ----
  await page.goto(base, { waitUntil: 'networkidle' });
  const route = await page.evaluate(() => fetch('data/route.json').then(r => r.json()).then(r => r.map(s => s.id)));
  await page.evaluate(([k, ids, n]) => localStorage.setItem(k, JSON.stringify({ st: { [ids[0]]: 'd', [ids[1]]: 'd', [ids[2]]: 'd' }, got: {}, skip: {}, chk: {}, marks: { [ids[5]]: true }, hist: [ids[0], ids[1], ids[2]], gotV: 3, startGiven: 1, routeV: n, size: 18, extras: false, all: false, tab: 'route' })), [KEY, route, route.length]);
  await page.reload({ waitUntil: 'networkidle' });
  ok(/^step 4 of/i.test(await page.locator('.over.gold').innerText()), `${name}: an older save opens where it was (${await page.locator('.over.gold').innerText()})`);
  let s = await saved(); ok(s.marks[route[5]] === true && s.st[route[0]] === 'd', `${name}: the older save keeps its steps and bookmark`);

  // ---- settings: text size and black background ----
  const dirSize = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.dir')).fontSize));
  const normal = await dirSize();
  const sizes = () => page.evaluate(() => Object.fromEntries(['#pane h1', '.tab span', '.done', '#later', '.steprow, .stepno, #pane .head small', '.chk .cn', '#layer'].map(s => { const e = document.querySelector(s); return [s, e ? parseFloat(getComputedStyle(e).fontSize) : 0]; })));
  await tab('route'); await page.waitForTimeout(200); const sz0 = await sizes();
  await tab('settings'); await page.locator('#ts .btn[data-v="l"]').click(); await page.locator('#ol .btn[data-v="1"]').click(); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.documentElement.dataset.text === 'l' && document.documentElement.classList.contains('oled')), `${name}: large text and the black background switch on`);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#pane')).backgroundColor) === 'rgb(0, 0, 0)', `${name}: the pane is black`);
  await shot('settings');
  await page.reload({ waitUntil: 'networkidle' }); await tab('route'); await page.waitForTimeout(300);
  const large = await dirSize(); ok(large > normal, `${name}: reading text is larger after reload (${normal}px -> ${large}px)`);
  for (const sel of ['.done', '#later', '#tabs']) ok(await inside(sel), `${name}: ${sel} fully visible with large text`);
  { const sz1 = await sizes(), kept = Object.keys(sz0).filter(k => sz0[k] && !(sz1[k] > sz0[k] * 1.1));
    ok(Object.values(sz0).filter(Boolean).length >= 5 && !kept.length, `${name}: large text enlarges titles, tabs, buttons and list rows too, not only the reading text${kept.length ? ' — unchanged: ' + kept.join(', ') : ''}`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: no sideways scrolling with large text`);
    for (const t of ['bosses', 'collection', 'quests', 'materials', 'settings']) { await tab(t); await page.waitForTimeout(150); const bad = await page.evaluate(() => { const vw = innerWidth; return document.documentElement.scrollWidth > vw + 1 || [...document.querySelectorAll('.tab')].some(e => { const s = e.querySelector('span'); return s.scrollWidth > e.clientWidth + 1; }); }); ok(!bad, `${name}: ${t} with large text fits the width, tab names not cut`); }
    await shot('large-settings'); await tab('route'); await page.waitForTimeout(200); }
  await shot('large-oled');
  await tab('settings'); await page.locator('#ts .btn[data-v="s"]').click(); await tab('route'); await page.waitForTimeout(200);
  ok(await dirSize() < normal, `${name}: small text is smaller (${await dirSize()}px)`);
  await tab('settings'); await page.locator('#ts .btn[data-v="m"]').click(); await page.locator('#ol .btn[data-v="0"]').click(); await tab('route'); await page.waitForTimeout(200);
  ok(await dirSize() === normal && !(await page.evaluate(() => document.documentElement.classList.contains('oled'))), `${name}: back to normal text and charcoal`);

  // ---- map: full screen ----
  const mapBox = () => page.locator('#map').boundingBox(); const small = await mapBox();
  for (const sel of ['#full', '#legendb', '#addpin', '#layer']) ok(await inside(sel), `${name}: ${sel} fully visible`);
  const lb = await page.locator('#layer').boundingBox(), pb = await page.locator('#addpin').boundingBox(); ok(lb.x + lb.width <= pb.x, `${name}: the layer chip does not run under the map buttons`);
  await page.locator('#full').click(); await page.waitForTimeout(400);
  let big = await mapBox(); ok(Math.abs(big.width - w) < 1 && Math.abs(big.height - h) < 1 && await page.locator('#pane').isHidden(), `${name}: the map fills the screen (${Math.round(big.width)}x${Math.round(big.height)})`);
  for (const sel of ['#full', '#recentre', '#zin', '#zout']) ok(await inside(sel), `${name}: ${sel} stays reachable in full screen`);
  await page.waitForTimeout(500); await shot('map-full');
  await page.locator('#full').click(); await page.waitForTimeout(400); big = await mapBox();
  ok(Math.abs(big.height - small.height) < 1 && await page.locator('#pane').isVisible(), `${name}: full screen closes again`);

  // ---- map: legend ----
  await page.locator('#legendb').click(); await page.waitForTimeout(200);
  ok(await page.locator('#legend').isVisible() && await page.locator('#legend div').count() >= 4, `${name}: the legend opens (${await page.locator('#legend div').count()} lines)`);
  const lg = await page.locator('#legend').boundingBox(), mb = await mapBox(); if (mb.width < 700) ok(lg.y >= mb.y + mb.height && lg.y + lg.height <= page.viewportSize().height, `${name}: the legend opens below the map and covers none of it`); else ok(lg.y + lg.height <= mb.y + mb.height + 0.5 && lg.x + lg.width <= mb.x + mb.width, `${name}: the legend stays inside the map`);
  await shot('legend');
  await page.locator('#legendb').click(); ok(await page.locator('#legend').isHidden(), `${name}: the legend folds away`);

  // ---- map: your own pins ----
  await page.locator('#recentre').click(); await page.waitForTimeout(400);   // the view the step opens with, so the pin is in view again after a reload
  await page.locator('#addpin').click(); ok(await page.locator('#maphint').isVisible(), `${name}: "add pin" asks for a spot on the map`);
  for (const [fx, fy] of [[0.25, 0.62], [0.4, 0.8], [0.15, 0.45]]) { await page.mouse.click(mb.x + mb.width * fx, mb.y + mb.height * fy); await page.waitForTimeout(250); if (await page.locator('#pinform').count()) break; }
  ok(await page.locator('#pinform').count() === 1 && await page.locator('#maphint').isHidden(), `${name}: tapping the map asks for a label`);
  await page.locator('#pinlabel').fill('Needs a Stonesword Key'); await shot('pin-form'); await page.locator('#pinsave').click(); await page.waitForTimeout(300);
  ok(await page.locator('.leaflet-marker-pane .flag').count() === 1 && (await saved()).pins.length === 1, `${name}: the pin is on the map and saved`);
  await page.reload({ waitUntil: 'networkidle' }); ok(await page.locator('.leaflet-marker-pane .flag').count() === 1, `${name}: the pin is still there after reload`);
  await page.locator('.leaflet-marker-pane .flag').click({ force: true }); await page.waitForTimeout(400);
  ok(/Needs a Stonesword Key/.test(await page.locator('.leaflet-popup-content').innerText()), `${name}: tapping the pin shows its label`); await shot('pin');
  await page.locator('[data-unpin]').click(); await page.waitForTimeout(200);
  ok(await page.locator('.leaflet-marker-pane .flag').count() === 0 && (await saved()).pins.length === 0, `${name}: the pin can be removed`);
  await page.mouse.click(mb.x + mb.width * 0.25, mb.y + mb.height * 0.62, { button: 'right' }); await page.waitForTimeout(300);
  ok(await page.locator('#pinform').count() === 1, `${name}: a long press (context menu) also adds a pin`); await page.locator('#pincancel').click();
  ok((await saved()).pins.length === 0, `${name}: cancelling places nothing`);

  // ---- notes per step ----
  const here = await title(), word = 'zebrafinch';
  await page.locator('#noted summary').click(); await page.locator('#note').fill(`Come back at night, ${word}`); await page.waitForTimeout(700);
  const id4 = route[3]; ok((await saved()).notes[id4]?.includes(word), `${name}: the note is saved with the step`);
  await page.locator('#noted').scrollIntoViewIfNeeded(); await shot('note');
  await page.reload({ waitUntil: 'networkidle' }); ok((await page.locator('#note').inputValue()).includes(word) && await page.locator('#noted').getAttribute('open') !== null, `${name}: the note is shown again after reload`);
  await page.locator('#browse').click(); await page.locator('[data-mode="Steps"]').click(); await page.locator('#atlas input').fill(word); await page.waitForTimeout(200);
  ok(await page.locator('#results .result').count() === 1 && (await page.locator('#results .result').innerText()).includes(here), `${name}: Jump to finds the step by its note`);
  await shot('note-search'); await page.locator('#close').click();

  // ---- Later: a return visit that completes and ticks nothing ----
  const boxes = await page.locator('.chk .box').count(); if (boxes) { await page.locator('.chk .box').first().click(); await page.waitForTimeout(150); }
  const before = await saved();
  await page.locator('#later').click(); await page.waitForTimeout(400);
  const after = await saved();
  ok(await title() !== here || route.length === 4, `${name}: Later moves on (${await title()})`);
  ok(after.later[id4] === 1 && after.st[id4] === undefined && JSON.stringify(after.got) === JSON.stringify(before.got), `${name}: Later completes nothing and keeps the ticks`);
  await page.locator('#browse').click(); await page.waitForTimeout(200);
  ok(/Return visits · 1/.test(await page.locator('#results').innerText()), `${name}: the route index offers the return visits`);
  await page.locator('#results [data-mode="Later"]').click(); await page.waitForTimeout(200);
  ok(await page.locator('#results .result').count() === 1, `${name}: the Later list has the step`); await shot('later-list');
  await page.locator('#results .result').click(); await page.waitForTimeout(400);
  ok(await title() === here && await page.locator('#later').getAttribute('aria-pressed') === 'true', `${name}: the list leads back to the step, marked`);
  if (boxes) ok(await page.locator('.chk.got').count() >= 1, `${name}: its tick is still set`);
  await page.locator('.foot').scrollIntoViewIfNeeded(); await shot('later');

  // ---- the backup carries all of it; restoring it brings it back ----
  const file = path.join(os.tmpdir(), `tr-ui2-${name}.json`); fs.writeFileSync(file, JSON.stringify({ app: KEY, state: await saved() }));
  await page.evaluate(k => localStorage.removeItem(k), KEY); await page.reload({ waitUntil: 'networkidle' });
  ok(/^step 1 of/i.test(await page.locator('.over.gold').innerText()), `${name}: without a save the route starts over`);
  await tab('settings'); await page.locator('#file').setInputFiles(file); await page.waitForLoadState('networkidle'); await page.waitForTimeout(600);
  s = await saved(); ok(s.notes[id4]?.includes(word) && s.later[id4] === 1 && s.st[route[0]] === 'd', `${name}: a restored backup has the note, the return visit and the progress`);
  fs.rmSync(file, { force: true });
  await tab('route'); await page.waitForTimeout(300);
  await page.locator('#later').click(); await page.waitForTimeout(200);
  ok(await page.locator('#later').getAttribute('aria-pressed') === 'false' && (await saved()).later[id4] === undefined, `${name}: tapping Later again takes the return visit back`);
  await page.locator('#browse').click(); await page.locator('[data-mode="Later"]').click(); await page.waitForTimeout(150);
  ok(/No return visits/.test(await page.locator('#results').innerText()), `${name}: the Later list is empty again`); await page.locator('#close').click();

  // painted toolbar emblems: every one is an image that loaded, no line glyph is left in the chrome
  await page.goto(base + '?step=3', { waitUntil: 'networkidle' }); await page.waitForSelector('.title'); await page.locator('.done').click(); await page.waitForSelector('#undo');
  const tb = await page.evaluate(() => { const q = s => [...document.querySelectorAll(s)]; const im = q('.mapbtn img, .tools img, #later img, #undo img'); return { n: im.length, bad: im.filter(e => !(e.complete && e.naturalWidth > 0)).map(e => e.getAttribute('src')), svg: q('.mapbtn svg, .tools svg, #later svg, #undo svg').length, small: im.filter(e => e.getBoundingClientRect().width < 16).length }; });
  ok(tb.n >= 11 && tb.bad.length === 0, `${name}: all ${tb.n} toolbar emblems loaded${tb.bad.length ? ' (missing ' + tb.bad.join(', ') + ')' : ''}`);
  ok(tb.svg === 0, `${name}: no line glyph is left in the map and step toolbars (${tb.svg})`);
  ok(tb.small === 0, `${name}: no toolbar emblem is drawn smaller than 16 px (${tb.small})`);
  await page.locator('#full').click(); await page.waitForTimeout(300);
  ok(await page.locator('#full img').evaluate(e => /tab-unfull/.test(e.src) && e.complete && e.naturalWidth > 0), `${name}: full screen shows the leave-full-screen emblem`);
  await page.locator('#full').click(); await page.waitForTimeout(300);
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
