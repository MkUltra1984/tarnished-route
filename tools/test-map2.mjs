// Checks the map's route line (previous stop -> this stop -> next stop, travel symbol where you do not walk), the
// numbered things of a step, and the bubbles that gather crowded markers of the "show everything" layer.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-map2.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const route = JSON.parse(fs.readFileSync('app/data/route.json', 'utf8')), MK = JSON.parse(fs.readFileSync('app/data/markers.json', 'utf8')), L = MK.list;
const drops = new Set(Object.values(MK.drops || {}).flat()), goal = i => MK.cats[L[i][3]].kind === 'g' && !drops.has(i);
const px = (a, b) => 8192 * Math.hypot(a.x - b.x, a.y - b.y), walk = (a, b) => a.map === b.map && !b.travel && px(a, b) <= 320;
const here = s => [...new Set([...s.m, ...s.n])].filter(i => goal(i) && s.m.includes(i));
// steps found by what they are, never by their number
const kWalk = route.findIndex((s, k) => k > 0 && route[k + 1] && walk(route[k - 1], s) && walk(s, route[k + 1]) && px(route[k - 1], s) > 40 && px(s, route[k + 1]) > 40 && here(s).length >= 3 && [...s.m, ...s.n].some(i => goal(i) && !s.m.includes(i)));
const kJump = route.findIndex((s, k) => k > 0 && s.travel && route[k - 1].map === s.map && here(s).length === 1);
const kMap = route.findIndex((s, k) => k > 0 && route[k - 1].map !== s.map);
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
ok(kWalk > 0 && kJump > 0 && kMap > 0, `the route has a walked stop, a travelled stop and a change of map (steps ${kWalk + 1}, ${kJump + 1}, ${kMap + 1})`);

for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  const shot = n => page.screenshot({ path: path.join(dir, `map2-${name}-${n}.png`) });
  const count = sel => page.locator(sel).count();
  const open = async (k, more = {}) => { await page.goto(base, { waitUntil: 'networkidle' });
    await page.evaluate(([key, id, n, more]) => localStorage.setItem(key, JSON.stringify({ st: {}, got: {}, skip: {}, chk: {}, hist: [], gotV: 3, startGiven: 1, routeV: n, cursor: id, tab: 'route', all: false, extras: false, ...more })), [KEY, route[k].id, route.length, more]);
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(500); };
  const inside = async sel => { const b = await page.locator(sel).boundingBox(); return b && b.x >= 0 && b.y >= 0 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5; };

  // ---- a stop you walk to and from ----
  await open(kWalk); const s = route[kWalk];
  ok(await page.locator('.title').innerText() === s.title, `${name}: the walked stop is open (${s.title})`);
  ok(await count('path.way.from') === 1 && await count('path.way.to') === 1, `${name}: a line from the stop before and a line to the next stop`);
  ok(await count('.stopmk.toprev') === 1 && await count('.stopmk.tonext') === 1 && await count('.warpmk') === 0, `${name}: markers for the previous and the next stop, no travel symbol`);
  // numbers: on the map and on the rows, in the list's order
  const want = here(s).length, nums = await page.locator('.numsym .num').allInnerTexts();
  ok(nums.length === want && nums.map(Number).sort((a, b) => a - b).every((n, i) => n === i + 1), `${name}: the ${want} things of the step are numbered on the map (${nums.join(',')})`);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#todo ~ .chk')].map(e => [e.dataset.i, getComputedStyle(e, '::before').content, !!e.previousElementSibling && [...document.querySelectorAll('#todo ~ .sechead')].some(h => h.compareDocumentPosition(e) & 4)]));
  ok(rows.filter(r => !r[2]).length === want && rows.filter(r => !r[2]).every(r => r[1] !== 'none') && rows.filter(r => r[2]).every(r => r[1] === 'none'), `${name}: the rows of "Here" carry a number, the rows of "Nearby" none (${rows.filter(r => !r[2]).length} + ${rows.filter(r => r[2]).length})`);
  const first = rows[0][0];
  const firstTitle = L[+first][4]; ok(await page.locator(`.numsym[title="${firstTitle.replace(/"/g, '\\"')}"] .num`).first().innerText() === '1', `${name}: row 1 and marker 1 are the same thing (${firstTitle})`);
  for (const sel of ['#full', '#legendb', '#addpin', '#layer', '#zin', '#zout', '#recentre']) ok(await inside(sel), `${name}: ${sel} still fully visible`);
  await shot('way');
  // legend names the new symbols and, on a phone, stays off the map
  await page.locator('#legendb').click(); await page.waitForTimeout(200); const lt = await page.locator('#legend').innerText();
  ok(/Previous stop/.test(lt) && /Next stop/.test(lt) && /travel/i.test(lt) && /Several markers/.test(lt), `${name}: the legend explains the new symbols`);
  const lg = await page.locator('#legend').boundingBox(), mb = await page.locator('#map').boundingBox();
  if (mb.width < 700) ok(lg.y >= mb.y + mb.height, `${name}: the legend opens below the map`);
  await shot('legend'); await page.locator('#legendb').click();
  // ticking a thing keeps its number
  await page.locator('#todo ~ .chk .box').first().click(); await page.waitForTimeout(300);
  ok(await count('.numsym .num') === want && await count('.numsym .sym.got') === 1, `${name}: a ticked thing keeps its number and fades`);
  // the next stop's marker leads there
  await page.locator('.stopmk.tonext').click({ force: true }); await page.waitForTimeout(400);
  ok(/Next stop/.test(await page.locator('.leaflet-popup-content').innerText()), `${name}: tapping the next stop says what it is`);
  await shot('next-popup');
  await page.locator('[data-goto]').click(); await page.waitForTimeout(900);
  ok(await page.locator('.title').innerText() === route[kWalk + 1].title, `${name}: "Go to this step" opens it (${route[kWalk + 1].title})`);

  // ---- a stop you travel to ----
  await open(kJump);
  ok(await count('.warpmk') === 1 && await count('path.way.from') === 0, `${name}: a travelled stop shows the travel symbol and no line from the stop before (${route[kJump].title})`);
  ok(await count('.numsym') === 0, `${name}: a single thing gets no number`);
  await page.locator('.warpmk').click({ force: true }); await page.waitForTimeout(400);
  ok((await page.locator('.leaflet-popup-content').innerText()).includes(route[kJump].travel), `${name}: the travel symbol names the grace (${route[kJump].travel})`);
  await shot('travel');
  await open(kMap);
  ok(await count('.warpmk') === 1 && await count('.stopmk.toprev') === 0 && await count('path.way.from') === 0, `${name}: after a change of map there is no line and no previous stop, only the travel symbol`);

  // ---- crowded markers ----
  await open(kWalk, { all: true }); for (let i = 0; i < 3; i++) { await page.locator('#zout').click(); await page.waitForTimeout(500); }
  const far = await count('.cluster'), sum = (await page.locator('.cluster b').allInnerTexts()).reduce((n, t) => n + +t, 0);
  ok(far > 0 && sum >= far * 2, `${name}: zoomed out, crowded markers gather in bubbles (${far} bubbles for ${sum} markers)`);
  ok(await count('.numsym .num') === want, `${name}: the step's own things are never gathered`);
  const overlaps = await page.evaluate(() => { const r = [...document.querySelectorAll('.cluster, .leaflet-marker-icon.sym.far')].map(e => e.getBoundingClientRect()), c = r.map(b => [b.x + b.width / 2, b.y + b.height / 2]); let n = 0; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1]) < r[i].width * 0.5) n++; return n; });
  ok(overlaps === 0, `${name}: no two of them lie on top of each other (${overlaps})`);
  await shot('clusters');
  const zoom = () => page.evaluate(() => { const c = [...document.querySelectorAll('.leaflet-tile-container')].sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0))[0], src = c?.querySelector('img')?.getAttribute('src') || ''; return +(src.match(/tiles\/[^/]+\/(\d+)\//) || [])[1] || 0; });
  // a bubble that is on screen, clear of the map's buttons
  const spot = await page.evaluate(() => { const m = document.querySelector('#map').getBoundingClientRect(); for (const e of document.querySelectorAll('.cluster')) { const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2; if (x > m.x + 30 && x < m.right - 70 && y > m.y + 70 && y < m.bottom - 30 && document.elementFromPoint(x, y)?.closest('.cluster') === e) return [x, y]; } return null; });
  ok(!!spot, `${name}: a bubble is in view`); const z0 = await zoom(); if (spot) await page.touchscreen.tap(...spot); await page.waitForTimeout(900);
  const z1 = await zoom(), pop = await count('.leaflet-popup-content .cl');
  ok(z1 > z0 || pop > 0, `${name}: tapping a bubble zooms in or lists what is there (zoom ${z0} -> ${z1}, ${pop} listed)`);
  for (let i = 0; i < 7; i++) { await page.locator('#zin').click(); await page.waitForTimeout(350); }
  const near = await count('.cluster'); ok(near <= far, `${name}: zoomed in, the bubbles come apart (${far} -> ${near})`);
  if (near) { await page.locator('.cluster').first().dispatchEvent('click'); await page.waitForTimeout(500); ok(await count('.leaflet-popup-content .cl') >= 2, `${name}: at the deepest zoom a bubble lists its markers`); await shot('cluster-list'); }
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}
// ---- a sweep: on a phone no marker of the step (its numbered things, its pin, the stop before and after) lies under a control ----
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true }); const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' }); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('tarnished-route-v2', JSON.stringify({ st: {}, got: {}, hist: [], tab: 'route', intro: 1 })); });
  const castle = route.findIndex(s => /Castle Morne/.test(s.title) && /Claymore/.test(s.title)), pick = [...new Set([castle, kWalk, kJump, kMap, ...route.map((s, k) => k).filter(k => k % 29 === 7)])].filter(k => k >= 0);
  const bad = []; let seen = 0, stops = 0;
  for (const k of pick) { await page.goto(base + '?step=' + k + '&tab=route', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('#pane .head'); await page.waitForTimeout(900);
    const r = await page.evaluate(() => { const mp = document.querySelector('#map').getBoundingClientRect(), ctrl = [...document.querySelectorAll('#layer, #layersb, #full, #legendb, #addpin, #zin, #zout, #recentre, #maphandle')].filter(e => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden').map(e => [e.id, e.getBoundingClientRect()]);
      const out = { under: [], n: 0, stops: 0, off: 0 };
      for (const e of document.querySelectorAll('#map .numsym, #map .leaflet-marker-icon.sym:not(.far), #map .stopmk, #map svg.pin')) { const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = e.matches('svg.pin') ? b.bottom - 2 : b.top + b.height / 2, own = !e.matches('.stopmk');
        const inside = x >= mp.left && x <= mp.right && y >= mp.top && y <= mp.bottom; if (!inside) { if (own) out.off++; continue; } out.n++; if (!own) out.stops++;
        const c = ctrl.find(([, q]) => x >= q.left - 2 && x <= q.right + 2 && y >= q.top - 2 && y <= q.bottom + 2); if (c) out.under.push((e.className.baseVal || e.className) + ' under #' + c[0]); }
      return out; });
    seen += r.n; stops += r.stops; if (r.under.length || r.off) bad.push('step ' + (k + 1) + ': ' + [...r.under, r.off ? r.off + ' of its own markers outside the map' : ''].filter(Boolean).join(', '));
    if (k === castle) { await page.screenshot({ path: path.join(dir, 'map2-sweep-castle.png') });
      if (await page.locator('.stopmk.tonext').count()) { await page.locator('.stopmk.tonext').click({ timeout: 5000 }).catch(() => bad.push('step ' + (k + 1) + ': the next stop cannot be tapped')); await page.waitForTimeout(300);
        ok(/Next stop/.test(await page.locator('.leaflet-popup-content').innerText().catch(() => '')), 'sweep: at ' + route[k].title + ' the next stop can be tapped without force and says what it is'); } } }
  ok(bad.length === 0 && seen > pick.length, 'sweep: on ' + pick.length + ' steps of a 412 px phone, none of ' + seen + ' markers (' + stops + ' of them stops before or after) lies under a map control' + (bad.length ? ' (' + bad.slice(0, 4).join(' | ') + ')' : ''));
  await ctx.close(); }
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
