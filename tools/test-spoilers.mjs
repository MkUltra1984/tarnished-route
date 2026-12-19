// Checks "Hide what lies ahead" on every screen: with spoilers hidden, no screen names a boss the player has not
// reached, hidden rows are revealed by a tap, search does not find what is hidden, and what is reached stays readable.
// The names looked for are read from markers.json (bosses whose stop lies ahead), never typed in here.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-spoilers.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const ROUTE = read('route.json'), MK = read('markers.json'), EXTRA = read('extra.json');
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

// ---- the model: where the player stands, which bosses lie ahead, what they are called ----
const AT = 60, dropOf = new Map(); for (const b in MK.drops || {}) for (const i of MK.drops[b]) dropOf.set(i, +b);
const owner = i => { while (dropOf.has(i)) i = dropOf.get(i); return i; };
const stepOf = new Map(); ROUTE.forEach((s, k) => [...s.m, ...s.n, ...(s.sell || []), ...(s.farm || [])].forEach(i => { if (!stepOf.has(i)) stepOf.set(i, k); }));
const bosses = MK.list.map((a, i) => ({ i, title: a[4], cat: a[3] })).filter(m => m.cat === 'Bosses' && !(i => i in (MK.alias || {}))(m.i));
const nameOf = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').split(',')[0].trim();
// names with a comma in the title are proper names ("Malenia, Blade of Miquella" -> "Malenia"); ahead = every boss of that name is
const proper = new Map(); for (const b of bosses) if (/,/.test(b.title)) { const n = nameOf(b.title); if (n.length > 3 && !/ /.test(n)) { if (!proper.has(n)) proper.set(n, []); proper.get(n).push(b); } }
const allOf = n => bosses.filter(b => new RegExp('(^|[^a-z])' + n + '(?![a-z])', 'i').test(b.title));
const AHEAD = [...proper.keys()].filter(n => allOf(n).every(b => stepOf.get(b.i) > AT));
const leak = t => AHEAD.filter(n => new RegExp('(^|[^A-Za-z])' + n + '(?![a-z])').test(t));
ok(AHEAD.length >= 12, `data: ${AHEAD.length} bosses with a proper name lie ahead of step ${AT + 1} (${AHEAD.slice(0, 8).join(', ')} …)`);
// a late boss with a drop, an item named after a late boss that is not its drop, a quest line that names one
const late = bosses.filter(b => stepOf.get(b.i) > 900 && (MK.drops[b.i] || []).length && AHEAD.includes(nameOf(b.title))).at(-1), drop = MK.list[MK.drops[late.i][0]][4];
const qline = EXTRA.quests.flatMap(q => q.lines.map(l => ({ q, l }))).find(x => leak(x.l.text).length && !x.l.opt);
const save0 = { st: Object.fromEntries(ROUTE.slice(0, AT).map(s => [s.id, 'd'])), got: {}, skip: {}, chk: {}, marks: {}, hist: ROUTE.slice(0, AT).map(s => s.id), startGiven: 1, routeV: ROUTE.length, profile: 'comp', cursor: ROUTE[AT].id, tab: 'route', spoil: true };

for (const [name, w, h] of [['phone', 412, 915], ['desktop', 1366, 850]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: name === 'phone' });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `spoil-${name}-${n}.png`) });
  const tab = async t => { await page.locator(`.tab[data-t="${t}"]`).click(); await page.waitForTimeout(350); };
  const pane = () => page.locator('#pane').innerText(), veils = sel => page.locator(sel || '#pane [data-rv]').count();
  const clean = async (screen, extra = '') => { const t = await pane() + extra, l = leak(t); ok(l.length === 0, `${name}: ${screen} names no boss that lies ahead${l.length ? ' — LEAKS ' + l.slice(0, 6).join(', ') : ''}`); };
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, save0]);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);

  // ---- Bosses ----
  await tab('bosses'); await clean('Bosses'); ok(await veils('#pane .veilrow') > 100, `${name}: Bosses hides the ones ahead (${await veils('#pane .veilrow')})`);
  // ---- Collection: every list, the search, the Roundtable, farming ----
  await tab('collection'); await page.locator('.group[data-c="@search"]').click(); await page.waitForTimeout(600);
  const hidden = await veils('#pane .veilrow'); await clean('Collection > Search all items'); ok(hidden > 20, `${name}: it hides the things named after them or dropped by them (${hidden})`); await shot('collection');
  const di = MK.drops[late.i][0];
  ok(await page.locator(`#pane .veilrow[data-reveal="m${di}"]`).count() === 1, `${name}: "${drop}", dropped by a boss at step ${stepOf.get(late.i) + 1}, is hidden`);
  await page.locator('.listhead input[type=search]').fill(nameOf(late.title)); await page.waitForTimeout(400);
  ok(await page.locator('#pane .veilrow').count() === 0 && leak(await pane()).length === 0, `${name}: searching "${nameOf(late.title)}" finds nothing that is hidden`);
  await page.locator('.listhead input[type=search]').fill(''); await page.waitForTimeout(400);
  await page.locator(`#pane .veilrow[data-reveal="m${di}"]`).click(); await page.waitForTimeout(400);
  ok(await page.locator(`#pane .row[data-i="${di}"]`).count() === 1 && await veils('#pane .veilrow') === hidden - 1, `${name}: a tap reveals that one row and no other`);
  await page.locator('#pane .back').click(); await page.waitForTimeout(300); await page.locator('.group[data-c="@hold"]').click(); await page.waitForTimeout(500);
  await page.locator('#pane details').evaluateAll(l => l.forEach(d => { if (!d.hidden) d.open = true; })); await page.waitForTimeout(200);
  await clean('Roundtable Hold'); ok(await veils() > 10, `${name}: the Roundtable hides remembrances and rewards of bosses ahead (${await veils()})`); await shot('roundtable');
  await page.locator('#pane .back').click(); await page.waitForTimeout(300);
  if (await page.locator('.group[data-c="@farm"]').count()) { await page.locator('.group[data-c="@farm"]').click(); await page.waitForTimeout(600);
    await clean('Farming'); ok(await veils('#pane .fplace [data-rv]') > 5, `${name}: farming hides the stops ahead (${await veils('#pane .fplace [data-rv]')})`); await shot('farming');
    const fv = await veils('#pane .fplace [data-rv]'); await page.locator('#pane .fplace [data-rv]').first().click(); await page.waitForTimeout(400); ok(await veils('#pane .fplace [data-rv]') < fv && await page.locator('#pane .listhead h1').innerText() === 'Farming', `${name}: a tap on a hidden stop reveals it in place`);
    await page.locator('#pane .back').click(); await page.waitForTimeout(300); }
  // ---- Quests ----
  await tab('quests'); await clean('Quests (list)'); await shot('quests-list');
  if (qline) { await page.locator('#pane .qline').evaluateAll((l, n) => { const d = l.find(x => x.dataset.n === n); if (d) d.querySelector('summary').click(); }, qline.q.name); await page.waitForTimeout(600);
    const btn = page.locator(`#pane .qline [data-q="${qline.l.id}"]`);
    ok(await btn.locator('[data-rv]').count() === 1 && leak(await btn.innerText()).length === 0, `${name}: the line "${qline.l.text.slice(0, 50)}…" of ${qline.q.name} is hidden`);
    await clean('Quests (an open quest)'); await btn.scrollIntoViewIfNeeded(); await shot('quests-open');
    await btn.locator('[data-rv]').click(); await page.waitForTimeout(400);
    const chk = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).chk || {}, KEY);
    ok(leak(await page.locator(`#pane .qline [data-q="${qline.l.id}"]`).innerText()).length > 0 && !chk[qline.l.id], `${name}: a tap reveals the line and does not tick it`); }
  // ---- Materials ----
  await tab('materials'); let mv = 0;
  for (let g = 0; g < 3 && !mv; g++) { await page.locator('#pane .group').nth(g).click(); await page.waitForTimeout(300); const n = Math.min(6, await page.locator('#pane .group').count());
    for (let k = 0; k < n && !mv; k++) { await page.locator('#pane .group').nth(k).click(); await page.waitForTimeout(300); mv = await veils(); if (mv) { await clean('Materials (the places of one material)'); await shot('materials'); } await page.locator('#pane .back').click(); await page.waitForTimeout(200); }
    await page.locator('#pane .back').click().catch(() => {}); await page.waitForTimeout(200); }
  ok(mv > 0, `${name}: Materials hides the stops ahead in a material's places (${mv})`);
  // ---- Jump to ----
  await tab('route'); await page.locator('#browse').click(); await page.locator('[data-mode="Steps"]').click(); await page.waitForTimeout(400);
  ok(leak(await page.locator('#results').innerText()).length === 0, `${name}: Jump to > Steps names no boss ahead`);
  await page.locator('dialog input[type=search]').fill(nameOf(late.title)); await page.waitForTimeout(400);
  ok(await page.locator('#results .result[data-veil]').count() === 0, `${name}: searching "${nameOf(late.title)}" there does not point at a hidden stop`); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // ---- Progress: a step looked at far ahead, then back ----
  await page.evaluate(([k, ids]) => { const s = JSON.parse(localStorage.getItem(k)); s.recent = ids; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, [ROUTE[stepOf.get(late.i)].id, ROUTE[AT].id, ROUTE[AT - 1].id]]); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  await page.locator('.steprow .meta').click(); await page.waitForTimeout(500); await page.locator('#pane details').evaluateAll(l => l.forEach(d => { d.open = true; })); await page.waitForTimeout(200);
  await clean('Progress'); ok(await veils('#pane .pgrec [data-rv]') >= 1, `${name}: a step that was only looked at ahead is hidden under "Recently visited"`); await page.locator('.pgrec').first().scrollIntoViewIfNeeded(); await shot('progress');
  // ---- Journey 2 plan ----
  await page.locator('#pgplan').click(); await page.waitForTimeout(500); await page.locator('#pane details').evaluateAll(l => l.slice(-6).forEach(d => { d.open = true; })); await page.waitForTimeout(500);
  await clean('Journey 2 plan'); ok(await veils() > 10, `${name}: the plan hides rewards and bosses ahead (${await veils()})`); await page.locator('#pane [data-rv]').first().scrollIntoViewIfNeeded(); await shot('plan');
  // ---- the map with every marker ----
  await page.locator('.tab[data-t="route"]').click(); await page.waitForTimeout(300);
  await page.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.all = true; s.layer = 'Bosses'; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(900);
  const titles = await page.locator('#map .leaflet-marker-icon').evaluateAll(l => l.map(e => e.title || e.getAttribute('aria-label') || '').join(' | '));
  ok(leak(titles).length === 0, `${name}: no marker on the map carries the name of a boss ahead${leak(titles).length ? ' — ' + leak(titles).join(', ') : ''}`); await shot('map');
  // ---- what is reached stays readable ----
  await page.evaluate(([k, i]) => { const s = JSON.parse(localStorage.getItem(k)); s.all = false; s.gotV = undefined; s.got = { [i]: 1 }; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, late.i]); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  await tab('bosses'); await page.locator('.listhead input[type=search]').fill(nameOf(late.title)); await page.waitForTimeout(400);
  ok(await page.locator(`#pane .row[data-i="${late.i}"]`).count() === 1, `${name}: a boss that is ticked is named again, and found by search`);
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 4).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
