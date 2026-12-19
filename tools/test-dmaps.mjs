// Checks the dungeon floor maps: the button is on stops inside a dungeon the wiki has maps for and nowhere else,
// the viewer opens, changes floor, zooms (buttons, wheel, pinch), pans, closes by its button, Escape and Back without
// leaving history entries behind, and says so plainly when a picture cannot be loaded.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-dmaps.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots';
fs.mkdirSync(dir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const R = read('route.json'), D = read('dmaps.json').dungeons;
// the same rule as the app and the builder
const of = s => { const t = [s.area, s.place && s.place.title].filter(Boolean);
  return D.find(d => d.area && t.some(x => new RegExp(d.area).test(x))) || D.find(d => d.regions.includes(s.region) && (!d.at || (s.map === d.at.map && Math.hypot(s.x - d.at.x, s.y - d.at.y) <= d.at.r)) && !(d.except && t.some(x => new RegExp(d.except).test(x)))) || null; };
const storm = D.find(d => d.key === 'stormveil-castle'), inStorm = R.findIndex(s => of(s) === storm && /Wine Cellar|Rooftops|Courtyard/.test(s.area || ''));
const single = D.find(d => d.images.length === 1), inSingle = R.findIndex(s => of(s) === single);
const outside = R.findIndex((s, i) => i > 20 && !of(s) && s.map === 'overland');
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

// data: every picture named exists, has its size, and every dungeon is used by the route
for (const d of D) for (const im of d.images) if (!fs.existsSync(new URL('../app/dmaps/' + im.file, import.meta.url)) || !(im.w > 0 && im.h > 0) || !im.caption) { ok(false, `data: ${d.name} / ${im.file} is missing or has no size or caption`); }
ok(D.length >= 18 && D.every(d => d.images.length && d.source && /fextralife\.com/.test(d.source)), `data: ${D.length} dungeons, each with pictures and its wiki page as source`);
ok(D.every(d => R.some(s => of(s) === d)), 'data: every dungeon with maps has at least one stop on the route');
ok(inStorm >= 0 && inSingle >= 0 && outside >= 0, `data: test stops found (Stormveil ${inStorm + 1}, ${single.name} ${inSingle + 1}, outside ${outside + 1})`);

const browser = await chromium.launch();
for (const [name, w, h] of [['phone', 412, 915], ['desktop', 1366, 850]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: name === 'phone' });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const shot = n => page.screenshot({ path: path.join(dir, `dmaps-${name}-${n}.png`) });
  const open = async q => { await page.goto(base + q, { waitUntil: 'networkidle' }); await page.waitForSelector('.title'); await page.waitForTimeout(300); };
  const z = () => page.locator('.dmstage').evaluate(e => +e.dataset.z), tf = () => page.locator('#dmimg').evaluate(e => e.style.transform);
  const viewer = () => page.locator('#sheet .dmv').count(), sheetHidden = () => page.locator('#sheet').evaluate(e => e.hidden);
  const loaded = () => page.waitForFunction(() => { const i = document.querySelector('#dmimg'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }).then(() => true, () => false);
  await open(''); await page.evaluate(() => localStorage.clear());

  // ---- where the button is ----
  await open('?step=' + outside + '&tab=route');
  ok(await page.locator('[data-dmap]').count() === 0, `${name}: step ${outside + 1} (${R[outside].title}) is not in a dungeon with maps: no button`);
  await open('?step=' + inStorm + '&tab=route');
  const btn = page.locator('#pane [data-dmap]');
  ok(await btn.count() === 1 && /Dungeon map · Stormveil Castle · 5 maps/.test(await btn.innerText()), `${name}: step ${inStorm + 1} (${R[inStorm].title}) offers "Dungeon map · Stormveil Castle · 5 maps"`);
  const fits = await btn.evaluate(e => { const r = e.getBoundingClientRect(); return r.width > 100 && r.right <= innerWidth && r.height >= 30 && e.scrollWidth <= e.clientWidth + 1; });
  ok(fits, `${name}: the button fits the step and is large enough to tap`);
  await btn.scrollIntoViewIfNeeded(); await shot('button');

  // ---- the viewer ----
  const len0 = await page.evaluate(() => history.length);
  await btn.click(); await page.waitForTimeout(400);
  ok(await viewer() === 1 && await loaded(), `${name}: the viewer opens and the first map loads`);
  const tabs = await page.locator('.dmtabs button').allInnerTexts();
  ok(tabs.length === 5 && tabs[0] === storm.images[0].caption && await page.locator('.dmtabs button[aria-pressed="true"]').count() === 1, `${name}: five floors to choose from (${tabs.join(', ')})`);
  ok(/1 of 5/.test(await page.locator('#dmcap').innerText()) && /Source: Fextralife wiki/.test(await page.locator('.dmv footer').innerText()) && await page.locator('.dmv footer a').getAttribute('href') === storm.source, `${name}: the caption names the floor and the wiki page is given as the source`);
  const whole = await page.evaluate(() => { const s = document.querySelector('.dmstage').getBoundingClientRect(), i = document.querySelector('#dmimg').getBoundingClientRect(), v = document.querySelector('.dmv').getBoundingClientRect(); return i.left >= s.left - 1 && i.right <= s.right + 1 && i.top >= s.top - 1 && i.bottom <= s.bottom + 1 && v.width === innerWidth && v.height === innerHeight && s.height > innerHeight * 0.5; });
  ok(whole && await z() === 1, `${name}: the viewer fills the screen and the whole map fits the stage at first`);
  await shot('viewer');
  await page.locator('#dmin').click(); await page.locator('#dmin').click(); const z1 = await z();
  ok(z1 > 2, `${name}: + zooms in (${z1}x)`);
  const box = await page.locator('.dmstage').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const t0 = await tf(); await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 80, cy - 60, { steps: 4 }); await page.mouse.up(); const t1 = await tf();
  ok(t0 !== t1, `${name}: dragging moves the zoomed map`);
  const edge = await page.evaluate(() => { const s = document.querySelector('.dmstage').getBoundingClientRect(), i = document.querySelector('#dmimg').getBoundingClientRect(); return i.left <= s.left + 1 && i.right >= s.right - 1; });
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 3000, cy + 3000, { steps: 3 }); await page.mouse.up();
  const kept = await page.evaluate(() => { const s = document.querySelector('.dmstage').getBoundingClientRect(), i = document.querySelector('#dmimg').getBoundingClientRect(); return i.left <= s.left + 1 && i.top <= s.top + 1 && i.right >= s.right - 1; });
  ok(edge && kept, `${name}: the map cannot be dragged off the stage`);
  await shot('zoomed');
  await page.locator('#dmfit').click(); ok(await z() === 1, `${name}: Fit shows the whole map again`);
  if (name === 'desktop') { await page.mouse.move(cx, cy); await page.mouse.wheel(0, -300); await page.waitForTimeout(100); ok(await z() > 1, 'desktop: the wheel zooms in'); await page.mouse.wheel(0, 3000); await page.waitForTimeout(100); ok(await z() === 1, 'desktop: and never zooms out past the whole map'); }
  // two fingers moving apart
  const pinched = await page.evaluate(([cx, cy]) => { const st = document.querySelector('.dmstage'), ev = (t, id, x, y) => st.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
    ev('pointerdown', 11, cx - 30, cy); ev('pointerdown', 12, cx + 30, cy); ev('pointermove', 11, cx - 60, cy); ev('pointermove', 12, cx + 90, cy); ev('pointerup', 11, cx - 60, cy); ev('pointerup', 12, cx + 90, cy); return +st.dataset.z; }, [cx, cy]);
  ok(pinched > 1.8, `${name}: two fingers moving apart zoom in (${pinched}x)`);
  await page.locator('.dmtabs button').nth(2).click(); await page.waitForTimeout(200);
  ok(await loaded() && (await page.locator('#dmimg').getAttribute('src')).endsWith(storm.images[2].file) && await z() === 1 && /3 of 5/.test(await page.locator('#dmcap').innerText()), `${name}: another floor shows its own picture, whole`);
  const noSide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.dmv header, .dmv footer')].every(e => e.scrollWidth <= e.clientWidth + 1));
  ok(noSide, `${name}: nothing in the viewer runs off the side`);

  // ---- closing: button, Escape, Back ----
  await page.locator('#dmclose').click(); await page.waitForTimeout(900);
  ok(await sheetHidden() && await viewer() === 0 && await page.locator('.title').count() === 1, `${name}: × closes the viewer, the step is still there`);
  await btn.click(); await page.waitForTimeout(500);
  ok(/3 of 5/.test(await page.locator('#dmcap').innerText()), `${name}: opened again, it is on the floor it was left on`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(900);
  ok(await sheetHidden(), `${name}: Escape closes it`);
  await btn.click(); await page.waitForTimeout(600);
  await page.goBack(); await page.waitForTimeout(700);
  ok(await sheetHidden() && await page.locator('.title').count() === 1 && page.url().startsWith(base), `${name}: Back closes the viewer and stays in the app`);
  for (let i = 0; i < 6; i++) { await btn.click(); await page.waitForTimeout(450); await page.locator('#dmclose').click(); await page.waitForTimeout(900); }
  const len1 = await page.evaluate(() => history.length);
  ok(len1 <= len0 + 1 && await page.evaluate(() => (history.state && history.state.tr || 0) === 0), `${name}: opening and closing six more times leaves no history entries behind (${len0} -> ${len1})`);

  // ---- a dungeon with one map ----
  await open('?step=' + inSingle + '&tab=route');
  const b1 = page.locator('#pane [data-dmap]');
  ok(await b1.count() === 1 && (await b1.innerText()).includes(single.name) && !/maps/.test(await b1.innerText()), `${name}: step ${inSingle + 1} offers the single map of ${single.name}`);
  await b1.click(); await page.waitForTimeout(400);
  ok(await loaded() && await page.locator('.dmtabs').count() === 0, `${name}: one map, so no floor chooser`);
  await page.locator('#dmclose').click(); await page.waitForTimeout(900);

  // ---- a picture that cannot be loaded ----
  await page.route('**/dmaps/**', r => r.abort()); await ctx.setOffline(false);
  await open('?step=' + inStorm + '&tab=route'); await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }));
  await page.locator('#pane [data-dmap]').click(); await page.waitForTimeout(800);
  const off = await page.evaluate(() => { const m = document.querySelector('#dmmsg'), i = document.querySelector('#dmimg'); return { shown: !m.hidden && m.getBoundingClientRect().height > 20, text: m.textContent, img: i.hidden }; });
  ok(off.shown && off.img && /not saved for offline/.test(off.text), `${name}: offline and not saved yet: a plain message, no broken picture ("${off.text.slice(0, 40)}…")`);
  ok(await page.locator('.dmtabs button').count() === 5, `${name}: the floors can still be chosen`);
  await shot('offline'); await page.unroute('**/dmaps/**');
  await page.locator('#dmclose').click(); await page.waitForTimeout(600);
  ok(errors.length === 0, `${name}: no page errors (${errors.slice(0, 2).join(' | ')})`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
