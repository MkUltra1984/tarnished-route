// Checks the Progress screen: the three dashboard figures, area completion, recently visited steps and the trackers
// (Scadutree and Revered Spirit Ash blessing, flask, Larval Tears, bell bearings).
// Every expected figure is worked out here from route.json, markers.json and trackers.json, never from the page.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-progress.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const ROUTE = read('route.json'), MK = read('markers.json'), TRACK = read('trackers.json');

// ---- the same model the app builds, from the data files ----
const M = MK.list.map((a, i) => ({ i, cat: a[3], title: a[4], desc: a[5] || '', kind: MK.cats[a[3]].kind, alias: MK.alias[i] }));
const dropOf = new Set(Object.values(MK.drops || {}).flat());
const grab = s => [...new Set([...s.m, ...s.n])].map(i => M[i]).filter(m => m.kind === 'g' && !dropOf.has(m.i));
const chapter = s => s.region.split(' · meeting')[0], phase = s => s.journey === 2 ? 'Journey 2' : s.game === 'dlc' ? 'Shadow of the Erdtree' : 'Lands Between';
const chapters = []; ROUTE.forEach((s, i) => { const label = chapter(s); if (chapters.at(-1)?.label !== label) chapters.push({ label, start: i, phase: phase(s) }); chapters.at(-1).end = i; });
const stepOf = new Map(); ROUTE.forEach((s, k) => [...s.m, ...s.n, ...(s.sell || []), ...(s.farm || [])].forEach(i => { if (!stepOf.has(i)) stepOf.set(i, k); }));
// fragments and ashes: the number the wiki page gives per marker (trackers.json qty), one where it gives none
const qty = m => /^Scadutree Fragment/.test(m.title) ? TRACK.scadu.qty[m.i] || 1 : /^Revered Spirit Ash/.test(m.title) ? TRACK.ash.qty[m.i] || 1 : +((m.title.match(/ x(\d+)\b/) || m.desc.match(/x(\d+) (?:Scadutree Fragment|Revered Spirit Ash|Golden Seed|Larval Tear|Sacred Tear)/) || [0, 1])[1]);
const setOf = re => M.filter(m => m.alias == null && re.test(m.title) && m.kind === 'g' && stepOf.has(m.i)).sort((a, b) => stepOf.get(a.i) - stepOf.get(b.i));
const GEAR = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'g' && !['Bosses', 'NPCs', 'NPC Invaders'].includes(c));
const levelAt = (table, n) => table.levels.filter(x => x.total <= n).at(-1);
const FRAG = setOf(/^Scadutree Fragment/), ASH = setOf(/^Revered Spirit Ash/), LARVAL = setOf(/^Larval Tear/), SEED = setOf(/^Golden Seed/), TEAR = setOf(/^Sacred Tear/);
const BELLS = M.filter(m => m.alias == null && m.cat === 'Key Items' && /Bell Bearing/.test(m.title) && stepOf.has(m.i));
ok(FRAG.length > 30 && ASH.length > 15 && LARVAL.length > 15 && SEED.length > 25 && TEAR.length === TRACK.tears.total && BELLS.length > 20, `data: the markers carry ${FRAG.length} fragments, ${ASH.length} ashes, ${LARVAL.length} larval tears, ${SEED.length} seeds, ${TEAR.length} sacred tears, ${BELLS.length} bell bearings`);
ok(TRACK.scadu.levels.at(-1).level === 20 && TRACK.ash.levels.at(-1).level === 10 && TRACK.seeds.steps.length >= 8, 'data: trackers.json has the level tables');

// ---- a constructed save: everything up to the middle of the third chapter done and ticked, plus some fragments ----
const upto = chapters[2].start + Math.max(1, Math.floor((chapters[2].end - chapters[2].start) / 2));   // this step and later are open
const st = {}, got = {}; ROUTE.slice(0, upto).forEach(s => { st[s.id] = 'd'; grab(s).forEach(m => { got[m.i] = 1; }); });
const fragTicked = FRAG.slice(0, 4); fragTicked.forEach(m => { got[m.i] = 1; });
// a boss's own drops are ticked together with the boss
const ownerOf = new Map(); for (const b in MK.drops) for (const i of MK.drops[b]) ownerOf.set(i, +b);
const owner = i => { while (ownerOf.has(i)) i = ownerOf.get(i); return i; }, withDrops = g => { for (const i of ownerOf.keys()) if (g[owner(i)]) g[i] = 1; return g; };
const got0 = { ...withDrops(got) };
const have = l => l.filter(m => got[m.i]).reduce((n, m) => n + qty(m), 0), total = l => l.reduce((n, m) => n + qty(m), 0);
const save0 = { st, got, skip: {}, chk: {}, marks: {}, hist: ROUTE.slice(0, upto).map(s => s.id), startGiven: 1, routeV: ROUTE.length, profile: 'comp', cursor: ROUTE[upto].id };

for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `progress-${name}-${n}.png`) });
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
  const h1 = () => page.locator('#pane .listhead h1').innerText(), stepNo = async () => +(await page.locator('.over.gold').innerText()).match(/step (\d+)/i)[1];
  const text = sel => page.locator(sel).innerText();
  const openFromHeader = async () => { if (await page.locator('.steprow .meta').count()) await page.locator('.steprow .meta').click(); await page.waitForTimeout(200); };
  const ticks = async () => Object.keys((await saved()).got).length;
  // ticks set through the save: written by marker number, the way a save without gotV is read
  const inject = async ids => { ids.forEach(i => { got[i] = 1; }); const s = await saved(); await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, { ...s, got, gotV: undefined }]); await page.reload({ waitUntil: 'networkidle' }); };
  const card = t => page.locator(`.pgcard[data-pgt="${t}"]`);

  await page.goto(base, { waitUntil: 'networkidle' });
  for (const i in got) delete got[i]; Object.assign(got, got0);
  await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, save0]);
  await page.reload({ waitUntil: 'networkidle' });
  ok(await stepNo() === upto + 1, `${name}: the constructed save opens at step ${upto + 1}`);

  // ---- entries: the percent in the step header, the bar, and a row at the top of Jump to ----
  await openFromHeader(); ok(await h1() === 'Progress', `${name}: a tap on the percent opens Progress`);
  await page.locator('#pane .back').click(); await page.waitForTimeout(200); ok(await stepNo() === upto + 1, `${name}: Back returns to the same step`);
  await page.locator('.head .bar').click({ force: true }); await page.waitForTimeout(200); ok(await h1() === 'Progress', `${name}: a tap on the progress bar opens Progress`);
  await page.locator('#pane .back').click(); await page.locator('#browse').click(); await page.waitForTimeout(250);
  const first = page.locator('dialog .resume').first(); ok(await first.getAttribute('data-prog') === '1', `${name}: Progress is the first row of Jump to`);
  await first.click(); await page.waitForTimeout(250);
  ok(await h1() === 'Progress' && !(await page.locator('dialog').evaluate(d => d.open)), `${name}: the Jump to row opens Progress and closes the dialog`);
  ok(await page.locator('.tab').count() === 6, `${name}: still six tabs`);

  // ---- nothing covers the map or its buttons ----
  const mb = await page.locator('#map').boundingBox(), pb = await page.locator('#pane').boundingBox();
  if (w < 700) ok(pb.y >= mb.y + mb.height - 1, `${name}: the screen sits below the map (map ends ${Math.round(mb.y + mb.height)}, pane starts ${Math.round(pb.y)})`); else ok(pb.x >= mb.x + mb.width - 1 || pb.x + pb.width <= mb.x + 1, `${name}: the screen sits beside the map`);
  const clear = await page.evaluate(() => ['#full', '#legendb', '#addpin', '#zin', '#zout'].filter(s => document.querySelector(s)).every(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return t === e || e.contains(t); }));
  ok(clear, `${name}: the map buttons stay on top and reachable`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`);
  await shot('dashboard');

  // ---- 1. dashboard figures ----
  const figs = await page.locator('.pgfigs button').allInnerTexts();
  const done = Object.keys(st).length, gearAll = M.filter(m => m.alias == null && GEAR.includes(m.cat)), own = gearAll.filter(m => got[m.i]).length;
  ok(figs[0].replace(/\s+/g, ' ').includes(`${upto + 1} of ${ROUTE.length}`) && (figs[0].includes(Math.round(done / ROUTE.length * 100) + '%') || figs[0].includes(Math.round(done / ROUTE.length * 1000) / 10 + '%')), `${name}: walkthrough figure is step ${upto + 1} of ${ROUTE.length}, ${Math.round(done / ROUTE.length * 100)}% (${figs[0].replace(/\s+/g, ' ')})`);
  ok(figs[1].replace(/\s+/g, ' ').startsWith(String(gearAll.length - own)) && figs[1].includes(`${own} of ${gearAll.length} owned`), `${name}: gear figure is ${gearAll.length - own} missing, ${own} of ${gearAll.length} owned`);
  await page.locator('.tab[data-t="collection"]').click(); await page.waitForTimeout(200);
  ok((await text('#cnt')).replace(/\s+/g, ' ').includes(`${own}`), `${name}: the Collection tab reports the same owned count (${await text('#cnt')})`);
  await page.locator('.tab[data-t="route"]').click(); await page.waitForTimeout(200); await openFromHeader();
  // the third figure equals the Journey 2 plan page's own number
  const third = +(figs[2].match(/\d+/) || ['-1'])[0];
  await page.locator('#pgplan').click(); await page.waitForTimeout(250);
  ok(await h1() === 'Journey 2 plan', `${name}: the plan link opens the Journey 2 plan`);
  ok((await page.locator('#pane .back').innerText()).includes('Back to Progress'), `${name}: opened from Progress, the plan's back button says so`);
  await page.locator('#pane .back').click(); await page.waitForTimeout(250); ok(await h1() === 'Progress', `${name}: … and returns to Progress`);
  await page.locator('#pane .back').click(); await page.locator('#browse').click(); await page.waitForTimeout(250);
  const planRow = await page.locator('dialog [data-plan]').innerText(); ok(+planRow.match(/(\d+) for another journey/)[1] === third, `${name}: "need another journey" (${third}) equals the plan's own count`);
  await page.locator('dialog [data-prog]').click(); await page.waitForTimeout(250);

  // gear by category: owned / total, and the tap lands on that category filtered to Missing
  const rows = await page.locator('#pggear .pgrow').evaluateAll(l => l.map(b => [b.dataset.pgc, b.querySelector('em').textContent.trim()]));
  const wantRows = GEAR.map(c => { const l = gearAll.filter(m => m.cat === c); return [c, `${l.filter(m => got[m.i]).length} / ${l.length}`]; }).filter(r => !r[1].endsWith('/ 0'));
  ok(JSON.stringify(rows) === JSON.stringify(wantRows), `${name}: ${rows.length} gear categories show owned / total from markers.json`);
  const pick = wantRows.map(r => [r[0], ...r[1].split(' / ').map(Number)]).find(r => r[1] > 0 && r[2] - r[1] > 0);
  await page.locator(`#pggear .pgrow[data-pgc="${pick[0]}"]`).click(); await page.waitForTimeout(300);
  ok(await h1() === pick[0] && await page.locator('.tab[data-t="collection"]').getAttribute('aria-selected') !== 'false', `${name}: a gear row opens the Collection on "${pick[0]}"`);
  ok(await page.locator('.listhead .filters select').first().inputValue() === 'missing', `${name}: the status filter is Missing`);
  ok((await text('#cnt')).includes(`${pick[2] - pick[1]} shown`), `${name}: it lists the ${pick[2] - pick[1]} missing ones (${await text('#cnt')})`);
  ok(await page.locator('.list .row.got').count() === 0, `${name}: no owned row in the Missing list`);
  await page.locator('.tab[data-t="route"]').click(); await page.waitForTimeout(200);

  // ---- 2. areas ----
  await openFromHeader();
  const areas = await page.locator('.pgarea .pgrow').evaluateAll(l => l.map(b => ({ k: +b.dataset.pga, ph: b.closest('details').dataset.pgph, t: b.querySelector('small').textContent, pct: b.querySelector('em').textContent })));
  ok(areas.length === chapters.length, `${name}: ${areas.length} areas listed, one per chapter`);
  let bad = 0; for (const a of areas) { const c = chapters[a.k], steps = ROUTE.slice(c.start, c.end + 1), things = steps.flatMap(grab);
    const want = `${steps.filter(s => st[s.id]).length} of ${steps.length} stops · ${things.filter(m => got[m.i]).length} of ${things.length} things`;
    if (a.t !== want || a.ph !== c.phase || a.pct !== Math.round(steps.filter(s => st[s.id]).length / steps.length * 100) + '%') { bad++; if (bad < 4) console.log('   ', c.label, '| page:', a.t, a.pct, a.ph, '| want:', want, c.phase); } }
  ok(bad === 0, `${name}: every area shows its stops and things done, under the right game`);
  const groups = await page.locator('.pgarea').evaluateAll(l => l.map(d => d.dataset.pgph)); ok(groups[0] === 'Lands Between' && groups.includes('Shadow of the Erdtree'), `${name}: base game and expansion are separate groups (${groups.join(' | ')})`);
  ok(await page.locator(`.pgarea .pgrow[data-pga="2"] small`).innerText() !== '' && areas[0].pct === '100%' && areas[2].pct !== '100%' && areas[2].pct !== '0%', `${name}: a finished area reads 100%, the current one is partial (${areas[2].pct})`);
  await page.locator('.pgarea[data-pgph="Lands Between"]').evaluate(d => { d.open = true; d.scrollIntoView(); }); await shot('areas');

  // ---- 3. recently visited: newest first, distinct, at most ten ----
  const dlc = chapters.findIndex(c => c.phase === 'Shadow of the Erdtree'), visit = [chapters[4], chapters[dlc], chapters[1], chapters[4]];
  for (const c of visit) { await page.locator(`.pgarea[data-pgph="${c.phase}"]`).evaluate(d => { d.open = true; }); await page.locator(`.pgarea .pgrow[data-pga="${chapters.indexOf(c)}"]`).click(); await page.waitForTimeout(250);
    ok(await stepNo() === c.start + 1, `${name}: the area "${c.label}" jumps to its first step ${c.start + 1}`); await openFromHeader(); }
  const rec = await page.locator('.pgrec').evaluateAll(l => l.map(b => +b.dataset.pgo));
  ok(JSON.stringify(rec.slice(0, 4)) === JSON.stringify([chapters[4].start, chapters[1].start, chapters[dlc].start, upto]), `${name}: recent list is newest first without repeats (${rec.map(k => k + 1).join(', ')})`);
  ok(JSON.stringify((await saved()).recent) === JSON.stringify(rec.map(k => ROUTE[k].id)), `${name}: the list is kept in the save as step ids`);
  await page.locator('.pgrec').nth(2).click(); await page.waitForTimeout(250); ok(await stepNo() === chapters[dlc].start + 1, `${name}: a recent row opens that step`);
  for (let k = 0; k < 12; k++) { await page.locator('#forward').click(); await page.waitForTimeout(40); }
  await openFromHeader(); const rec2 = await page.locator('.pgrec').evaluateAll(l => l.map(b => +b.dataset.pgo));
  ok(rec2.length === 10 && new Set(rec2).size === 10 && rec2[0] === chapters[dlc].start + 12 && rec2[1] === rec2[0] - 1, `${name}: after twelve more steps the list holds the last ten (${rec2.map(k => k + 1).join(', ')})`);
  await page.reload({ waitUntil: 'networkidle' }); await openFromHeader();
  ok(JSON.stringify(await page.locator('.pgrec').evaluateAll(l => l.map(b => +b.dataset.pgo))) === JSON.stringify(rec2), `${name}: the list survives a reload`);
  await page.locator('.pgrec').first().scrollIntoViewIfNeeded(); await shot('recent');

  // ---- 4. trackers ----
  const lv0 = levelAt(TRACK.scadu, have(FRAG));
  let t = (await card('Scadutree Blessing').innerText()).replace(/\s+/g, ' ');
  ok(t.includes(`Level ${lv0.level} of 20`) && t.includes(`${have(FRAG)} of ${total(FRAG)} Scadutree Fragments`), `${name}: ${have(FRAG)} fragments ticked -> Scadutree Blessing level ${lv0.level} (${t.slice(0, 90)})`);
  const nx = TRACK.scadu.levels.find(x => x.level === lv0.level + 1); ok(t.includes(`Level ${nx.level} at ${nx.total} (${nx.total - have(FRAG)} more)`), `${name}: it says how many more for level ${nx.level}`);
  ok(/Level 0 of 10/.test(await card('Revered Spirit Ash Blessing').innerText()), `${name}: no ashes ticked -> Revered Spirit Ash Blessing level 0`);
  ok((await card('Golden Seeds').innerText()).includes(`${have(SEED)} of ${total(SEED)}`) && (await card('Sacred Tears').innerText()).includes(`${have(TEAR)} of ${total(TEAR)}`) && (await card('Larval Tears').innerText()).replace(/\s+/g, ' ').includes(`${have(LARVAL)} of ${total(LARVAL)}`), `${name}: seeds ${have(SEED)}/${total(SEED)}, sacred tears ${have(TEAR)}/${total(TEAR)}, larval tears ${have(LARVAL)}/${total(LARVAL)}`);
  const seedStep = TRACK.seeds.steps.filter(x => x.seeds <= have(SEED)).at(-1); ok((await card('Golden Seeds').innerText()).includes(`${seedStep ? seedStep.charges : TRACK.seeds.start} of ${TRACK.seeds.steps.at(-1).charges} flask charges`), `${name}: ${have(SEED)} seeds -> ${seedStep ? seedStep.charges : TRACK.seeds.start} flask charges`);
  ok((await card('Sacred Tears').innerText()).includes(`Flask +${Math.min(have(TEAR), TRACK.tears.max)} of +${TRACK.tears.max}`), `${name}: ${have(TEAR)} sacred tears -> flask +${Math.min(have(TEAR), TRACK.tears.max)}`);
  // "next on the route" lands on the step that holds the next unticked piece
  const nextFrag = FRAG.find(m => !got[m.i]), nextLarval = LARVAL.find(m => !got[m.i]);
  ok(+(await card('Larval Tears').locator('.pgnext button').first().getAttribute('data-pgo')) === stepOf.get(nextLarval.i), `${name}: the next Larval Tear is at step ${stepOf.get(nextLarval.i) + 1}`);
  await card('Scadutree Blessing').scrollIntoViewIfNeeded(); await shot('trackers');
  await card('Scadutree Blessing').locator('.pgnext button').first().click(); await page.waitForTimeout(300);
  ok(await stepNo() === stepOf.get(nextFrag.i) + 1 && await page.locator(`#pane .chk[data-i="${nextFrag.i}"]`).count() > 0, `${name}: the next fragment's link lands on step ${stepOf.get(nextFrag.i) + 1}, which lists it`);
  // tick fragments in the app until the level must change
  const need = nx.total - have(FRAG); let added = 0; const more = [];
  for (const m of FRAG.filter(m => !got[m.i])) { if (added >= need) break; more.push(m); added += qty(m); }
  const before = await ticks(), haveBefore = have(FRAG), gotBefore = Object.keys(got).length;
  await page.locator(`#pane .chk[data-i="${more[0].i}"] .box`).click(); await page.waitForTimeout(150);
  ok(await ticks() === before + 1, `${name}: ticked "${more[0].title}" on its step`); got[more[0].i] = 1;
  if (more.length > 1) await inject(more.slice(1).map(m => m.i));
  await openFromHeader(); t = (await card('Scadutree Blessing').innerText()).replace(/\s+/g, ' ');
  const lv1 = levelAt(TRACK.scadu, have(FRAG));
  ok(lv1.level === lv0.level + 1 && t.includes(`Level ${lv1.level} of 20`) && have(FRAG) === haveBefore + added && t.includes(`${have(FRAG)} of ${total(FRAG)}`), `${name}: ${added} more fragment(s) -> level ${lv1.level} (${t.slice(0, 90)})`);
  const x = n => String(n); ok(t.includes(`Damage dealt ${x(lv1.dealt)}x`) && t.includes(`damage taken ${x(lv1.taken)}x`), `${name}: level ${lv1.level} shows the wiki's multipliers (${lv1.dealt}x dealt, ${lv1.taken}x taken)`);
  // an ash ticked through the save moves the other blessing
  const ashNeed = TRACK.ash.levels[1].total; let an = 0; const ashes = []; for (const m of ASH) { if (an >= ashNeed) break; ashes.push(m.i); an += qty(m); }
  await inject(ashes); await openFromHeader();
  ok(new RegExp(`Level ${levelAt(TRACK.ash, an).level} of 10`).test(await card('Revered Spirit Ash Blessing').innerText()), `${name}: ${an} ash(es) ticked -> Revered Spirit Ash Blessing level ${levelAt(TRACK.ash, an).level}`);
  // bell bearings
  const bellGot = BELLS.filter(m => got[m.i]).length;
  ok((await text('.pgbells summary')).includes(`${bellGot} of ${BELLS.length}`), `${name}: bell bearings ${bellGot} of ${BELLS.length}`);
  await page.locator('.pgbells').evaluate(d => { d.open = true; });
  ok(await page.locator('.pgbell').count() === BELLS.length && await page.locator('.pgbell.got').count() === bellGot, `${name}: every bell bearing is listed, the ticked ones marked`);
  const withUnlocks = await page.locator('.pgbell small').evaluateAll(l => l.filter(e => /^Unlocks: \S/.test(e.textContent)).length); ok(withUnlocks >= BELLS.length - 8, `${name}: ${withUnlocks} of ${BELLS.length} bell bearings say what they unlock`);
  await page.locator('.pgbells').scrollIntoViewIfNeeded(); await shot('bells');
  const fb = BELLS.slice().sort((a, b) => stepOf.get(a.i) - stepOf.get(b.i))[0]; await page.locator('.pgbell button').first().click(); await page.waitForTimeout(250);
  ok(await stepNo() === stepOf.get(fb.i) + 1, `${name}: a bell bearing row opens its step ${stepOf.get(fb.i) + 1}`);

  // ---- the screen never changes ticks or steps ----
  const end = await saved();
  ok(Object.keys(end.st).length === done && Object.keys(end.got).length === before + more.length + ashes.length && Object.keys(got).length === gotBefore + more.length + ashes.length, `${name}: steps and ticks are exactly what was set (${Object.keys(end.st).length} steps)`);
  // everything ticked: both blessings reach the wiki's highest level, and the wording tells pieces from pickups
  { const all = [...FRAG, ...ASH].map(m => m.i), owners = Object.entries(MK.drops || {}).filter(([, l]) => l.some(i => all.includes(i))).map(([b]) => +b);   /* a boss's drop is ticked with its boss */
    await inject([...all, ...owners]); await openFromHeader(); }
  t = (await card('Scadutree Blessing').innerText()).replace(/\s+/g, ' '); const ta = (await card('Revered Spirit Ash Blessing').innerText()).replace(/\s+/g, ' ');
  ok(total(FRAG) === TRACK.scadu.levels.at(-1).total && t.includes('Level 20 of 20') && t.includes(`${total(FRAG)} of ${total(FRAG)} Scadutree Fragments, from ${FRAG.length} of ${FRAG.length} pickups`) && t.includes('Highest level') && !/more\)/.test(t), `${name}: every fragment ticked -> level 20 of 20, ${total(FRAG)} pieces from ${FRAG.length} pickups (${t.slice(0, 110)})`);
  ok(total(ASH) === TRACK.ash.levels.at(-1).total && ta.includes('Level 10 of 10') && ta.includes(`${total(ASH)} of ${total(ASH)} Revered Spirit Ashes, from ${ASH.length} of ${ASH.length} pickups`) && ta.includes('Highest level'), `${name}: every ash ticked -> level 10 of 10, ${total(ASH)} pieces from ${ASH.length} pickups`);
  ok((await text('.pgfigs')).includes('Collection items missing'), `${name}: the dashboard figure is named after the Collection`);
  await card('Scadutree Blessing').scrollIntoViewIfNeeded(); await shot('trackers-full');
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
