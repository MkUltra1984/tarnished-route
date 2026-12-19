// Quest tracking in the Quests tab: the derived tables, the status card, syncing from a walkthrough action that names
// one stage beyond doubt, no syncing from a pin, confirming a choice, undo, history, the filter and what is saved.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-quests.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const E = read('app/data/extra.json'), QD = read('app/data/quests.json').quests, MK = read('app/data/markers.json'), ROUTE = read('app/data/route.json');
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

// ---- the tables ----
const lineIds = new Set(E.quests.flatMap(q => q.lines.map(l => l.id))), stepIds = new Set(ROUTE.map(s => s.id)), valid = i => Number.isInteger(i) && !!MK.list[i];
ok(Object.keys(QD).length === E.quests.length && E.quests.every(q => QD[q.name]), `every questline of the sheet has a table (${Object.keys(QD).length})`);
let badLine = 0, badMarker = 0, badChoice = 0, badStep = 0, choices = 0;
for (const q of E.quests) { const D = QD[q.name] || { lines: {}, choices: [], closes: [], j2: [], npc: [] }, own = new Set(q.lines.map(l => l.id));
  if (!D.npc.every(valid)) badMarker++;
  for (const [id, R] of Object.entries(D.lines)) { if (!own.has(id)) badLine++; for (const k of ['gives', 'needs', 'boss', 'place']) if (R[k] && !R[k].every(valid)) badMarker++; for (const k of ['at', 'auto']) if (R[k] != null && !valid(R[k])) badMarker++; if (R.at != null && !(MK.list[R.at][3] === 'NPCs' || (q.name === 'Melina' && MK.list[R.at][3] === 'Sites of Grace') || (MK.list[R.at][3] === 'Bosses' && MK.list[R.at][4].toLowerCase() === q.name.toLowerCase()))) badMarker++; }
  for (const c of D.choices) { choices++; if (c.options.length < 2 || (c.ask && !own.has(c.ask)) || c.options.some(o => !own.has(o.id) || o.lines.some(id => !own.has(id) || D.lines[id]?.opt !== o.id))) badChoice++; }
  for (const c of D.closes) if (!stepIds.has(c.at) || !ROUTE.find(s => s.id === c.at).closes || !c.why || !c.by.every(id => stepIds.has(id))) badStep++;
  for (const id of D.j2) if (!stepIds.has(id) || ROUTE.find(s => s.id === id).journey !== 2) badStep++; }
ok(badLine === 0 && lineIds.size > 500, `every table line is a line of its own quest (${lineIds.size} lines in the sheet)`);
ok(badMarker === 0, 'every item, boss, place and person named is a marker of the map, a person a person (Melina: the grace her line names; a person fought as a boss: that boss)');
ok(badChoice === 0 && choices >= 5, `choices have two or more options made of the quest's own lines (${choices})`);
ok(badStep === 0, 'deadlines are points of no return of the route, later-journey stops are Journey 2 stops');
// one reward, one line: nothing that syncs by itself is given by two lines
const autos = E.quests.flatMap(q => Object.entries(QD[q.name].lines).filter(([, R]) => R.auto != null).map(([id, R]) => [q.name, id, R.auto]));
ok(new Set(autos.map(a => a[2])).size === autos.length && autos.length > 50, `a reward that syncs belongs to one line only (${autos.length})`);

// what the walk through the app uses, picked from the tables and not by number
const stepWith = i => ROUTE.find(s => s.journey !== 2 && s.m.includes(i));
const rewards = autos.filter(([qn, id, i]) => !QD[qn].lines[id].opt && stepWith(i));
const talks = []; for (const q of E.quests) { const D = QD[q.name], per = new Map(); const st = a => ROUTE.find(s => [...s.m, ...s.n].includes(a));
  for (const l of q.lines) { const a = D.lines[l.id]?.at; if (a != null && st(a)) per.set(st(a).id, (per.get(st(a).id) || 0) + 1); }
  for (const l of q.lines) { const R = D.lines[l.id]; if (R && R.at != null && R.auto == null && !R.opt && st(R.at) && per.get(st(R.at).id) === 1) talks.push([q.name, l.id, st(R.at).id]); } }
const CQ = E.quests.find(q => QD[q.name].choices.some(c => c.options.every(o => o.lines.length))), CC = QD[CQ.name].choices.find(c => c.options.every(o => o.lines.length));
const PQ = E.quests.find(q => { const R = QD[q.name].lines[q.lines[0].id]; return R && R.at != null; });   // its first line names where the person stands
ok(rewards.length > 20 && talks.length > 5 && CQ && PQ, `the tables give rewards (${rewards.length}), single conversations (${talks.length}), a choice (${CQ.name}) and a person to look up (${PQ.name})`);

const browser = await chromium.launch();
for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  const shot = n => page.screenshot({ path: path.join(dir, `quests-${name}-${n}.png`) });
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)) || {}, KEY);
  const tab = async t => { await page.locator(`.tab[data-t="${t}"]`).click(); await page.waitForTimeout(250); };
  const put = async o => { await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, o]); await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.tab'); };
  const quest = n => page.locator('.qline').nth(0).evaluateHandle((_, n) => [...document.querySelectorAll('.qline')].find(d => d.dataset.n === n), n);
  const open = async n => { const d = await quest(n); if (!await d.evaluate(x => x.open)) { await d.evaluate(x => x.querySelector('summary').scrollIntoView({ block: 'start' })); await (await d.evaluateHandle(x => x.querySelector('summary'))).asElement().click(); await page.waitForTimeout(250); } };
  const line = id => page.locator(`.qline[open] [data-q="${id}"]`);
  const fits = async sel => page.evaluate(([sel, w]) => [...document.querySelectorAll(sel)].every(e => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.left >= -0.5 && r.right <= w + 0.5); }), [sel, w]);

  // ---- the list ----
  await page.goto(base, { waitUntil: 'networkidle' }); await put({ st: {}, got: {}, hist: [], tab: 'quests' });
  await page.waitForSelector('.qline');
  ok(await page.locator('.qline').count() === E.quests.length && await page.locator('.q2f [data-qf]').count() === 5, `${name}: all ${E.quests.length} questlines and the five filters are listed`);
  ok(await page.locator('.q2f [data-qf="new"]').innerText() === `Not started ${E.quests.length}` && await page.locator('.q2tag').count() === 0, `${name}: a new save has every quest not started`);
  ok(await page.evaluate(() => { const l = document.querySelector('.list'); return l.scrollWidth <= l.clientWidth + 1; }), `${name}: the list does not scroll sideways`);
  await shot('list');

  // ---- a person's pin: looking is not talking ----
  await open(PQ.name); ok(await page.locator('.qline[open] .q2card').count() === 1, `${name}: an open quest shows where it stands`);
  ok(/^not started\s+0 of \d+ stages done/i.test(await page.locator('.q2card .q2top').innerText()) && (await page.locator('.q2card .q2next').innerText()).includes(PQ.lines[0].text.slice(0, 30)), `${name}: the card names the stage and the next thing to do`);
  ok(await page.locator('.q2card [data-qmap]').count() === 1 && await fits('.q2card, .q2card button'), `${name}: the card offers the person's place on the map and stays inside the screen`);
  await shot('card');
  await page.locator('.q2card [data-qmap]').click(); await page.waitForTimeout(700);
  const mapBox = await page.locator('#map').boundingBox(); ok(mapBox && mapBox.width > 100 && mapBox.height > 100 && await page.locator('dialog[open]').count() === 0, `${name}: the map stays in view after "Show on map"`);
  await shot('shown-on-map');
  await tab('quests'); const person = page.locator('.row').first(); await person.scrollIntoViewIfNeeded(); await person.click(); await page.waitForTimeout(600);
  let s = await saved(); ok(Object.keys(s.chk || {}).length === 0 && (s.qhist || []).length === 0 && Object.keys(s.qchoice || {}).length === 0, `${name}: showing a person on the map and opening their pin ticks nothing`);

  // ---- ticking the one reward of a stage ticks the stage ----
  let synced = null;
  for (const [qn, id, i] of rewards.slice(0, 12)) { await put({ st: {}, got: {}, hist: [], tab: 'route', cursor: stepWith(i).id });
    const box = page.locator(`.chk[data-i="${i}"] .box`); if (await box.count() !== 1) continue;
    await box.click(); await page.waitForTimeout(200); s = await saved(); ok((s.chk || {})[id] === 1, `${name}: the reward is ticked on the route, and its quest stage with it, before the Quests tab is opened`);
    await tab('quests'); synced = [qn, id, i]; break; }
  ok(!!synced, `${name}: a reward of one stage can be ticked on the route`);
  if (synced) { const [qn, id, i] = synced; s = await saved(); const e = (s.qhist || []).at(-1);
    ok(s.chk[id] === 1 && e && e.how === 'reward' && e.id === id && e.m === i, `${name}: the stage that gives it is ticked and noted as synced (${MK.list[i][4]})`);
    ok(Object.keys(s.chk).length === 1, `${name}: nothing else was ticked`);
    await open(qn); ok(await line(id).evaluate(b => b.classList.contains('got')) && /active|finished/i.test(await page.locator('.qline[open] summary .q2tag').innerText()), `${name}: the quest shows the tick and is no longer "not started"`);
    await page.locator('.qline[open] [data-qhist]').click(); await page.waitForTimeout(200);
    ok(/synced/i.test(await page.locator('.q2hist li').first().innerText()), `${name}: its history says where the tick came from`);
    await page.locator('.qline[open] .q2card').scrollIntoViewIfNeeded(); await shot('synced');
    // undo, and it stays undone
    await page.locator('.qline[open] [data-qundo]').click(); await page.waitForTimeout(200); s = await saved();
    ok(!s.chk[id] && s.qoff[id] === 1 && s.qhist.at(-1).u === 1, `${name}: Undo takes the synced tick back`);
    await tab('route'); await tab('quests'); s = await saved(); ok(!s.chk[id], `${name}: an undone sync is not made again`);
    await open(qn); await line(id).click(); await page.waitForTimeout(200); s = await saved(); ok(s.chk[id] === 1 && s.qhist.at(-1).how === 'tap', `${name}: the player can still tick it by hand`); }

  // ---- completing the step that holds one conversation ticks that conversation ----
  let talked = null;
  for (const [qn, id, stepId] of talks.slice(0, 15)) { await put({ st: { [stepId]: 'd' }, got: {}, hist: [stepId], tab: 'quests' }); s = await saved();
    if ((s.st || {})[stepId] !== 'd') continue; talked = [qn, id, s]; break; }
  ok(!!talked && talked[2].chk[talked[1]] === 1 && talked[2].qhist.at(-1).how === 'step', `${name}: a completed step that holds one conversation ticks it (${talked ? talked[0] : 'none'})`);
  if (talked) ok(Object.keys(talked[2].chk).length === E.quests.filter(q => q.lines.some(l => talked[2].chk[l.id])).length, `${name}: one step ticks at most one stage of a quest`);

  // ---- a choice is asked, never assumed ----
  const [A, B] = CC.options, key = A.id, child = A.lines[0];
  await put({ st: {}, got: {}, hist: [], tab: 'quests' }); await open(CQ.name);
  await line(child).scrollIntoViewIfNeeded(); await line(child).click(); await page.waitForTimeout(250);
  s = await saved(); ok(await page.locator('dialog.q2dlg[open] #q2yes').count() === 1 && !(s.chk || {})[child] && !(s.qchoice || {})[key], `${name}: a line inside an option asks before anything is saved`);
  ok(await fits('dialog.q2dlg, dialog.q2dlg button'), `${name}: the question fits the screen`); await shot('confirm');
  await page.locator('#q2no').click(); await page.waitForTimeout(200); s = await saved();
  ok(await page.locator('dialog[open]').count() === 0 && !(s.chk || {})[child] && !(s.qchoice || {})[key], `${name}: Cancel leaves the quest as it was`);
  await line(child).click(); await page.locator('#q2yes').click(); await page.waitForTimeout(250); s = await saved();
  ok(s.qchoice[key] === A.id && s.chk[child] === 1 && s.chk[A.id] === 1 && s.qhist.at(-1).how === 'choice', `${name}: confirming saves the choice and ticks the line`);
  ok(await line(B.id).evaluate(b => b.classList.contains('q2off')) && !await line(A.id).evaluate(b => b.classList.contains('q2off')), `${name}: the option not taken is dimmed`);
  ok((await page.locator('.qline[open] .q2card').innerText()).toLowerCase().includes('you chose'), `${name}: the card says what was chosen`);
  await page.locator('.qline[open] .q2card').scrollIntoViewIfNeeded(); await shot('chosen');
  // the other option afterwards: asked again, the first one's ticks cleared, and all of it undone in one step
  await line(B.lines[0]).click(); ok(/replaces/i.test(await page.locator('dialog.q2dlg').innerText()), `${name}: changing the choice says what it replaces`);
  await page.locator('#q2yes').click(); await page.waitForTimeout(250); s = await saved();
  ok(s.qchoice[key] === B.id && !s.chk[child] && !s.chk[A.id] && s.chk[B.lines[0]] === 1, `${name}: the new choice replaces the old one`);
  await page.locator('.qline[open] [data-qundo]').click(); await page.waitForTimeout(200); s = await saved();
  ok(s.qchoice[key] === A.id && s.chk[child] === 1 && s.chk[A.id] === 1 && !s.chk[B.lines[0]], `${name}: Undo brings the first choice and its ticks back`);
  await page.locator('.qline[open] [data-qundo]').click(); await page.waitForTimeout(200); s = await saved();
  ok(!s.qchoice[key] && !s.chk[child] && !s.chk[A.id], `${name}: a second Undo takes the choice back altogether`);
  await page.locator('.qline[open] [data-qhist]').click(); await page.waitForTimeout(200);
  ok(await page.locator('.q2hist li').count() === 2 && await page.locator('.q2hist li.u').count() === 2, `${name}: the history keeps both decisions, marked undone`);
  // the same choice from the card
  ok(await page.locator('.qline[open] .q2opt').count() === 0, `${name}: the choice is not offered before its turn`);

  // ---- a plain line ticks at once, the quest moves between the filters, and all of it is kept ----
  const first = CQ.lines.find(l => !QD[CQ.name].lines[l.id]?.opt);
  await line(first.id).scrollIntoViewIfNeeded(); await line(first.id).click(); await page.waitForTimeout(200); s = await saved();
  ok(await page.locator('dialog[open]').count() === 0 && s.chk[first.id] === 1, `${name}: a line outside a choice ticks without a question`);
  await page.locator('.qline[open] [data-qfail]').click(); await page.waitForTimeout(200); s = await saved();
  ok(s.qfail[CQ.name] === 1 && /closed/i.test(await page.locator('.qline[open] summary .q2tag').innerText()), `${name}: a quest can be marked closed`);
  await page.locator('.list').evaluate(l => l.scrollTop = 0); await page.locator('.q2f [data-qf="closed"]').click(); await page.waitForTimeout(250);
  ok(await page.locator('.qline').count() === 1 && (await saved()).qf === 'closed', `${name}: "Failed or closed" lists it alone`); await shot('filter-closed');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.qline'); s = await saved();
  ok(await page.locator('.qline').count() === 1 && await page.locator('.q2f [data-qf="closed"]').getAttribute('aria-pressed') === 'true' && s.qfail[CQ.name] === 1 && s.chk[first.id] === 1 && s.qhist.length >= 4, `${name}: filter, ticks, the closed mark and the history survive a reload`);
  await open(CQ.name); await page.locator('.qline[open] [data-qundo]').click(); await page.waitForTimeout(200); s = await saved();
  ok(!s.qfail[CQ.name], `${name}: closing a quest can be undone too`);
  await page.locator('.list').evaluate(l => l.scrollTop = 0); await page.locator('.q2f [data-qf="active"]').click(); await page.waitForTimeout(250);
  ok(await page.locator('.qline').count() === 1 && await page.locator('.qline').getAttribute('data-n') === CQ.name, `${name}: it is back under "Active"`);
  await page.locator('.q2f [data-qf="all"]').click(); await page.waitForTimeout(250);
  ok(await page.locator('.qline').first().getAttribute('data-n') === CQ.name && await page.locator('.qline').count() === E.quests.length, `${name}: in the full list the active quest comes first`);
  await shot('active-first');

  // ---- deadlines and the later journey, where the route has them ----
  const DQ = E.quests.find(q => QD[q.name].closes.length), JQ = E.quests.find(q => QD[q.name].j2.length);
  if (DQ) { await open(DQ.name); const t = ROUTE.find(x => x.id === QD[DQ.name].closes[0].at).title;
    ok((await page.locator('.qline[open] .q2dead').first().innerText()).includes(t) && await page.locator('.qline[open] .q2dead [data-qstep]').count() >= 1, `${name}: a quest with a deadline names the point of no return (${DQ.name}: ${t})`);
    await page.locator('.qline[open] .q2dead').first().scrollIntoViewIfNeeded(); await shot('deadline'); }
  if (JQ) { await open(JQ.name); ok(/journey 2/i.test(await page.locator('.qline[open] .q2card').innerText()), `${name}: a quest the Journey 2 route returns to says so (${JQ.name})`); }
  if (DQ) { await open(DQ.name); await page.locator('.qline[open] .q2dead [data-qstep]').first().click(); await page.waitForTimeout(500);
    ok((await saved()).cursor === QD[DQ.name].closes.map(c => c.at).sort((a, b) => ROUTE.findIndex(x => x.id === a) - ROUTE.findIndex(x => x.id === b))[0], `${name}: its step button opens that step of the route`); }
  ok(errors.length === 0, `${name}: no script errors${errors.length ? ' (' + errors.slice(0, 3).join(' | ') + ')' : ''}`);
  await ctx.close();
}
// ---- every quest card says where the person is: a point on the map, or a place by name when there is none ----
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 }); const page = await ctx.newPage();
  await page.goto(base + '?tab=quests', { waitUntil: 'networkidle' }); await page.evaluate(() => localStorage.clear()); await page.goto(base + '?tab=quests', { waitUntil: 'networkidle' }); await page.waitForSelector('.qline');
  const r = await page.evaluate(async () => { const out = { n: 0, none: [], off: [] };
    for (const d of [...document.querySelectorAll('#pane .qline')].map(d => d.dataset.n)) { const el = [...document.querySelectorAll('#pane .qline')].find(x => x.dataset.n === d); el.querySelector('summary').click(); await new Promise(r => setTimeout(r, 40));
      const card = [...document.querySelectorAll('#pane .qline')].find(x => x.dataset.n === d).querySelector('.q2card'); out.n++;
      const p = card && [...card.querySelectorAll('.q2p')].find(p => /^(Where they are|Last place named|Next place on the map)/i.test(p.innerText.trim()));
      if (!p || p.innerText.replace(/Where they are|Last place named|Next place on the map/i, '').trim().length < 4) out.none.push(d); else if (p.hasAttribute('data-qwhere')) { out.off.push(d); if (p.querySelector('[data-qmap]') || !/not on the map/.test(p.innerText)) out.none.push(d + ' (button or note wrong)'); } }
    return out; });
  ok(r.n === Object.keys(QD).length && r.none.length === 0, 'all ' + r.n + ' quest cards show a location' + (r.none.length ? ' (missing: ' + r.none.join(', ') + ')' : ''));
  ok(r.off.length > 0, 'people with no point on the map are placed by name, with no map button and a note why (' + r.off.join(', ') + ')');
  await page.locator('.qline', { hasText: r.off[0] || 'Hewg' }).first().scrollIntoViewIfNeeded().catch(() => {}); await page.screenshot({ path: path.join(dir, 'quests-offmap.png') }); await ctx.close(); }
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll quest tracking checks passed');
process.exit(fails ? 1 : 0);
