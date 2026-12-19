// Checks the small fixes of the independent review: same-named rows are told apart, long names wrap, the Boss badge
// of "Next:" stays visible, the two step counters agree after "forget", units and labels are named, quests reorder at once.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-polish.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const R = read('route.json'), MK = read('markers.json'), L = MK.list;
const drop = new Set(Object.values(MK.drops).flat()), grab = s => [...new Set([...s.m, ...s.n])].filter(i => MK.cats[L[i][3]].kind === 'g' && !drop.has(i));
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const twinStep = R.findIndex(s => { const t = grab(s).map(i => L[i][4]); return new Set(t).size < t.length; });
const longStep = R.findIndex(s => grab(s).some(i => L[i][4].length > 48));
const bossNext = R.findIndex((s, k) => R[k + 1] && R[k + 1].boss && R[k + 1].title.length > 34);
const twoStep = R.findIndex(s => grab(s).filter(i => s.m.includes(i)).length === 3 && grab(s).length === 3);
const bossTitles = L.map((a, i) => ({ i, t: a[4], c: a[3] })).filter(m => m.c === 'Bosses' && !(m.i in (MK.alias || {}))), dupBoss = bossTitles.find(a => bossTitles.filter(b => b.t === a.t).length > 1);

for (const [name, w, h] of [['phone', 412, 915], ['desktop', 1366, 850]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: name === 'phone' });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `polish-${name}-${n}.png`) });
  const open = async q => { await page.goto(base + q, { waitUntil: 'networkidle' }); await page.waitForTimeout(400); };
  const tab = async t => { await page.locator(`.tab[data-t="${t}"]`).click(); await page.waitForTimeout(300); };
  await open(''); await page.evaluate(() => localStorage.clear());

  // ---- same name twice in one step ----
  await open('?step=' + twinStep + '&tab=route');
  const tw = grab(R[twinStep]).filter(i => grab(R[twinStep]).filter(j => L[j][4] === L[i][4]).length > 1);
  const rows = await page.locator('#pane .chk[data-i]').evaluateAll((l, tw) => l.filter(b => tw.includes(+b.dataset.i)).map(b => b.querySelector('.cn').innerText.replace(/\s+/g, ' ').trim()), tw);
  ok(rows.length === tw.length && new Set(rows).size === rows.length, `${name}: step ${twinStep + 1} has two things of one name, and every row reads differently (${rows.slice(0, 2).join(' | ')})`);
  await page.locator('#todo').scrollIntoViewIfNeeded(); await shot('twins');
  // ---- long names wrap ----
  await open('?step=' + longStep + '&tab=route');
  const cut = await page.locator('#pane .chk[data-i] .cn').evaluateAll(l => l.filter(e => { const t = e.querySelector('.nm') || e; return t.scrollWidth > t.clientWidth + 1; }).length);
  ok(cut === 0, `${name}: no checklist name of step ${longStep + 1} is cut off sideways`);
  // ---- "Next:" keeps its Boss badge ----
  await open('?step=' + bossNext + '&tab=route');
  const badge = await page.locator('.undo .next em').evaluate(e => { const r = e.getBoundingClientRect(), p = e.closest('.next').getBoundingClientRect(); return r.width > 10 && r.right <= p.right + 1 && r.left >= p.left; }).catch(() => false);
  ok(badge, `${name}: the Boss badge of "Next: ${R[bossNext + 1].title}" is inside the line`); await shot('next-boss');
  // ---- forget: the two counters agree ----
  await open('?step=' + twoStep + '&tab=route');
  await page.locator('#pane .chk[data-i] .cn').nth(1).click(); await page.waitForTimeout(250); await page.getByText('Not for me: forget this one').click(); await page.waitForTimeout(300);
  const todo = (await page.locator('#jump').innerText()).match(/(\d+) of (\d+)/), here = (await page.locator('#todo .over').innerText()).match(/(\d+) of (\d+)/i);
  ok(todo && here && todo[1] === here[1] && todo[2] === here[2] && todo[2] === '2', `${name}: after "forget this one" both counters say ${here && here[0]} (To do: ${todo && todo[0]})`);
  // ---- Bosses: a name that occurs twice carries its place ----
  await open('?tab=bosses'); await page.locator('.listhead input[type=search]').fill(dupBoss.t); await page.waitForTimeout(400);
  const bn = (await page.locator('#pane .row .name').allInnerTexts()).filter(t => t.startsWith(dupBoss.t));
  ok(bn.length > 1 && new Set(bn).size === bn.length && bn.every(t => /\(.+\)$/.test(t)), `${name}: the ${bn.length} bosses called "${dupBoss.t}" each say where (${bn.join(' | ')})`); await shot('bosses-same-name');
  // ---- Progress: labels, areas, flask wording; the Route tab leaves it ----
  await open('?tab=route'); await page.locator('.steprow .meta').click(); await page.waitForTimeout(400);
  const areas = await page.locator('#pane .pgarea .pgrow b').allTextContents();
  ok(new Set(areas).size === areas.length, `${name}: every area of the Progress screen has its own label (${areas.length}; a second visit says so: ${areas.filter(a => /\(visit \d\)/.test(a)).length})`);
  const seeds = await page.locator('.pgcard[data-pgt="Golden Seeds"]').innerText();
  ok(/Flask charge \d+ comes at 1 seed \(/.test(seeds) || /comes at \d+ seeds \(/.test(seeds), `${name}: the flask line reads "${(seeds.match(/Flask charge[^.]*\./) || [''])[0]}"`);
  const fig = await page.locator('.pgfigs').innerText(); await page.locator('#pgplan').click(); await page.waitForTimeout(400); const fig2 = await page.locator('.j2figs').innerText();
  ok(/Collection items missing/.test(fig) && /Route objectives left in Journey 1/.test(fig2), `${name}: the two "missing" figures are named after what they count`);
  await tab('route'); ok(await page.locator('#pane h1.title').count() === 1, `${name}: a tap on Route leaves the plan for the step`);
  // ---- Quests: units, and the order follows the first tick at once ----
  await tab('quests');
  const sums = await page.locator('#pane .qline summary').allInnerTexts(); ok(sums.every(t => /\d+ of \d+ lines/.test(t)) && /lines ticked/.test(await page.locator('.listhead').innerText()), `${name}: quest rows count "lines", the card counts "stages"`);
  const last = page.locator('#pane .qline').last(), ln = await last.getAttribute('data-n'); await last.locator('summary').click(); await page.waitForTimeout(500);
  await page.locator(`#pane .qline[open] [data-q]`).first().click(); await page.waitForTimeout(600);
  if (await page.locator('dialog[open]').count()) { await page.keyboard.press('Escape'); ok(true, `${name}: (the first line of ${ln} asks for a choice; order check skipped)`); }
  else { const order = await page.locator('#pane .qline').evaluateAll(l => l.map(d => d.dataset.n)); const inView = await page.locator('#pane .qline[open]').evaluate(e => { const r = e.getBoundingClientRect(), p = e.closest('.list').getBoundingClientRect(); return r.top >= p.top - 2 && r.top < p.bottom; });
    ok(order.indexOf(ln) < order.length - 1 && inView, `${name}: "${ln}" moved up from the last place at its first tick (now ${order.indexOf(ln) + 1} of ${order.length}) and is still in view`); await shot('quests-order'); }
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 4).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
