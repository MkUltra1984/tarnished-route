// Checks the collection filters and the completion profiles (Story, Achievements, Completionist, Absolute 100%, Custom).
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-profiles.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `prof-${name}-${n}.png`) });
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
  const tab = t => page.locator(`.tab[data-t="${t}"]`).click();
  const title = () => page.locator('.title').innerText();
  const jump = async n => { await tab('route'); await page.locator('#browse').click(); await page.locator('#atlas input').fill(String(n)); await page.waitForTimeout(250); await page.keyboard.press('Enter'); await page.waitForTimeout(500); };

  await page.goto(base, { waitUntil: 'networkidle' });
  const [R, MK, PROF] = await page.evaluate(() => Promise.all(['route', 'markers', 'profiles'].map(f => fetch(`data/${f}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({})))));
  const L = MK.list, kind = i => MK.cats[L[i][3]].kind, all = s => [...s.m, ...s.n, ...(s.sell || []), ...(s.farm || [])];
  const dropOf = new Map(); for (const b in MK.drops || {}) for (const i of MK.drops[b]) dropOf.set(i, +b); const owner = i => { while (dropOf.has(i)) i = dropOf.get(i); return i; };
  const stepOf = new Map(); R.forEach((s, k) => all(s).forEach(i => { if (!stepOf.has(i)) stepOf.set(i, k); }));
  // the things the Collection search lists
  const things = L.map((a, i) => i).filter(i => kind(i) === 'g' && !['Bosses', 'NPCs', 'NPC Invaders'].includes(L[i][3]) && MK.alias[i] == null);
  const grab = s => [...new Set([...s.m, ...s.n])].filter(i => kind(i) === 'g' && !dropOf.has(i));

  // ---- a save from before profiles existed is Completionist ----
  await page.evaluate(([k, ids, n, open]) => localStorage.setItem(k, JSON.stringify({ st: { [ids[0]]: open[0], [ids[1]]: open[1], [ids[2]]: open[2] }, got: {}, skip: {}, chk: {}, marks: { [ids[5]]: true }, hist: [ids[0], ids[1], ids[2]], gotV: 3, startGiven: 1, routeV: n, size: 18, extras: false, all: false, tab: 'route' })), [KEY, R.map(s => s.id), R.length, R.slice(0, 3).map(x => grab(x).some(i => L[i][7] !== 'start') ? 'l' : 'd')]);   // a passed step is 'l' while something in it is open
  await page.reload({ waitUntil: 'networkidle' });
  await tab('settings'); await tab('route');
  let s = await saved(); ok(s.profile === 'comp' && await page.locator('#ptag').count() === 0, `${name}: an older save opens as Completionist, with no profile label on the step`);
  ok(/^step 4 of/i.test(await page.locator('.over.gold').innerText()), `${name}: and where it was (${await page.locator('.over.gold').innerText()})`);

  // ================= collection filters =================
  await tab('collection'); await page.locator('.group[data-c="@search"]').click(); await page.waitForTimeout(400);
  const shown = async () => +(await page.locator('#cnt').innerText()).match(/(\d+) shown/)[1];
  const rows = () => page.locator('.list .row').evaluateAll(l => l.map(r => +r.dataset.i));
  const chip = k => page.locator(`#fchips [data-f="${k}"]`);
  ok(await page.locator('#fchips .fchip').count() === 8 && await shown() === things.length, `${name}: the search lists all ${things.length} things, with eight filter chips`);
  // what each filter must keep, worked out here from the data files
  const inStep = (i, f) => R.some(s => f(s) && all(s).includes(i)), root = (i, f) => f(i) || dropOf.has(i) && L[owner(i)][3] === 'Bosses' && f(owner(i));
  const want = {
    miss: i => root(i, j => inStep(j, s => !!s.miss)),
    farm: i => L[i][7] === 'farm' || R.some(s => (s.farm || []).includes(i)),
    buy: i => L[i][7] === 'sold' || R.some(s => (s.sell || []).includes(i)),
    boss: i => dropOf.has(i) && L[owner(i)][3] === 'Bosses',
    quest: i => /\b(given by|gift from|reward(ed)? (from|by|for)|received? from|gives you)\b/i.test(L[i][5] || ''),
    dlc: i => root(i, j => inStep(j, s => s.game === 'dlc')) || !stepOf.has(owner(i)) && (MK.maps[L[i][0]] === 'shadow' && !MK.hold.includes(i) || /SOTE/.test(L[i][5] || '')),
  };
  want.base = i => !want.dlc(i);
  for (const k of ['miss', 'farm', 'buy', 'boss', 'quest', 'dlc', 'base']) {
    await chip(k).click(); await page.waitForTimeout(250);
    const got = await rows(), exp = things.filter(want[k]);
    ok(got.length === exp.length && got.length > 0 && got.length < things.length && got.every(i => want[k](i)) && await shown() === exp.length, `${name}: "${await chip(k).innerText()}" keeps ${got.length} things, each of them one (expected ${exp.length}; e.g. ${L[exp[0]][4]})`);
    if (k === 'miss' && name === 'phone') await shot('filter-missable');
    await chip(k).click(); await page.waitForTimeout(150);
  }
  // second journey: everything in a journey-2 step is in, nothing of an ordinary first-journey step is
  await chip('j2').click(); await page.waitForTimeout(250);
  { const got = await rows(), j2 = things.filter(i => inStep(i, s => s.journey === 2)), j1 = new Set(things.filter(i => stepOf.has(i) && R[stepOf.get(i)].journey !== 2 && !dropOf.has(i)));
    ok(j2.length > 0 && j2.every(i => got.includes(i)) && !got.some(i => j1.has(i)) && got.filter(i => MK.hold.includes(i)).length > 0, `${name}: "Second journey" keeps the ${j2.length} things of the second-journey stops and ${got.filter(i => MK.hold.includes(i)).length} Roundtable rewards left for it`);
    await chip('j2').click(); }
  // two filters together, and with the Missing / Done choice
  await chip('miss').click(); await chip('dlc').click(); await page.waitForTimeout(250);
  { const got = await rows(), exp = things.filter(i => want.miss(i) && want.dlc(i)); ok(got.length === exp.length && exp.length > 0, `${name}: Missable + Shadow of the Erdtree together keep ${got.length} (expected ${exp.length})`);
    await page.locator('.row [data-tick]').first().click(); await page.waitForTimeout(250);
    await page.locator('.filters select').first().selectOption('done'); await page.waitForTimeout(250);
    const done = await rows(); ok(done.length >= 1 && done.length < exp.length, `${name}: with "Done" only the ticked of them stay (${done.length})`);
    await page.locator('.filters select').first().selectOption('missing'); await page.waitForTimeout(250); ok((await rows()).length === exp.length - done.length, `${name}: with "Missing" the other ${exp.length - done.length}`);
    await chip('base').click(); await page.waitForTimeout(200); ok(await chip('dlc').getAttribute('aria-pressed') === 'false' && await chip('base').getAttribute('aria-pressed') === 'true', `${name}: Base game and Shadow of the Erdtree exclude each other`);
    await chip('base').click(); await chip('dlc').click(); await page.waitForTimeout(200);
    // kept across a reload
    await page.reload({ waitUntil: 'networkidle' }); await tab('collection'); await page.locator('.group[data-c="@search"]').click(); await page.waitForTimeout(400);
    ok(await chip('miss').getAttribute('aria-pressed') === 'true' && await chip('dlc').getAttribute('aria-pressed') === 'true' && await page.locator('.filters select').first().inputValue() === 'missing' && (await rows()).length === exp.length - done.length, `${name}: the filters are still set after a reload`);
    await shot('filters');
    // a row still opens its card and ticks
    const first = (await rows())[0]; await page.locator(`.row[data-i="${first}"] [data-tick]`).click(); await page.waitForTimeout(250);
    ok(!(await rows()).includes(first), `${name}: ticking a row under "Missing" takes it off the list`);
    await page.locator('.filters select').first().selectOption('all'); await chip('miss').click(); await chip('dlc').click(); await page.waitForTimeout(200); ok(await shown() === things.length, `${name}: all filters off shows everything again`); }
  // the Bosses tab keeps its plain list
  await tab('bosses'); ok(await page.locator('#fchips').count() === 0, `${name}: the Bosses tab has no item filters`);

  // ================= profiles =================
  const story = new Set(PROF.story || []), ach = new Set((PROF.ach || []).map(owner));
  await tab('settings');
  const offered = await page.locator('#pf .btn').evaluateAll(l => l.map(b => b.dataset.v));
  ok(same(offered, story.size && ach.size ? ['story', 'ach', 'comp', 'abs', 'custom'] : story.size ? ['story', 'comp', 'abs', 'custom'] : ['comp', 'abs', 'custom']) && await page.locator('#pf .btn.on').getAttribute('data-v') === 'comp', `${name}: Settings offers ${offered.join(', ')}; Completionist is chosen`);
  const pick = async p => { await tab('settings'); await page.locator(`#pf .btn[data-v="${p}"]`).click(); await page.waitForTimeout(350); };
  const figure = async () => (await page.locator('#pfnote').innerText()).match(/(\d+) of (\d+) stops/).slice(1).map(Number);
  await shot('settings');
  // some progress to carry around: a note, a tick, a few steps
  await jump(7); await page.locator('#noted summary').click(); await page.locator('#note').fill('profile test note'); await page.locator('#note').blur();
  const box = page.locator('.chk [data-tick]').first(); if (await box.count()) await box.click();
  await page.waitForTimeout(300);
  const before = await saved(), keep = x => ({ got: x.got, skip: x.skip, notes: x.notes, marks: x.marks, hist: x.hist, chk: x.chk, later: x.later });

  if (story.size) {
    await pick('story'); let a = await saved();
    ok(a.profile === 'story' && same(keep(a), keep(before)), `${name}: switching to Story changes no tick, note, bookmark or history`);
    const [dn, tot] = await figure(), expTot = R.filter(x => story.has(x.id)).length; ok(tot === expTot && tot < R.length, `${name}: Story counts ${tot} stops (expected ${expTot} of ${R.length})`);
    await tab('route');
    const tag = await page.locator('#ptag').innerText(); ok(/Story/i.test(tag), `${name}: the step says which profile is on ("${tag}")`);
    await shot('story-step');
    // Jump to: other stops are dimmed and still open
    await page.locator('#browse').click(); await page.locator('#atlas [data-mode="Steps"]').click(); await page.waitForTimeout(300);
    const dim = await page.locator('#atlas .result.outp').count(), lit = await page.locator('#atlas .result:not(.outp)').count();
    ok(lit === expTot && dim === R.length - expTot, `${name}: Jump to shows ${lit} stops of the profile and ${dim} dimmed ones`); await shot('story-index');
    const outIdx = R.findIndex(x => !story.has(x.id)); await page.locator(`#atlas .result[data-go="${outIdx}"]`).click(); await page.waitForTimeout(500);
    ok(await title() === R[outIdx].title && /outside/i.test(await page.locator('#ptag').innerText()), `${name}: a dimmed stop still opens, marked as outside the profile`);
    // back to Completionist: exactly the picture from before
    await pick('comp'); a = await saved();
    ok(a.profile === 'comp' && same(a.st, before.st) && same(keep(a), keep(before)) && a.cursor === before.cursor, `${name}: back on Completionist every step state, tick and the position are as before`);
    // Story again: Done / Next walks only story stops
    await pick('story'); await tab('route');
    const ids = R.map(x => x.id), sIdx = ids.map((id, i) => story.has(id) ? i : -1).filter(i => i >= 0), from = sIdx.find((i, k) => !before.st[ids[i]] && sIdx[k + 1] > i + 1 && !before.st[ids[sIdx[k + 1]]]);   // a story stop with other stops between it and the next one
    await jump(from + 1); await page.locator('.done').click(); await page.waitForTimeout(500);
    const nextStory = sIdx.find(i => i > from && !before.st[ids[i]]);
    ok(await title() === R[nextStory].title && nextStory > from + 1, `${name}: finishing a story stop goes on to the next story stop (step ${nextStory + 1}, skipping ${nextStory - from - 1})`);
    a = await saved(); ok(Object.keys(a.st).every(id => before.st[id] || id === ids[from]), `${name}: the skipped stops are not marked as done`);
    // the backup carries the profile
    const file = path.join(os.tmpdir(), `tr-prof-${name}.json`); fs.writeFileSync(file, JSON.stringify({ app: KEY, state: a }));
    await pick('comp'); ok((await saved()).profile === 'comp', `${name}: (switched away before restoring)`);
    await page.locator('#file').setInputFiles(file); await page.waitForLoadState('networkidle'); await page.waitForTimeout(600);
    a = await saved(); ok(a.profile === 'story' && a.notes && Object.values(a.notes).includes('profile test note'), `${name}: a restored backup brings the profile and the note back`); fs.unlinkSync(file);
  }
  if (story.size && ach.size) {
    await pick('ach'); const [, tot] = await figure(), exp = R.filter(x => story.has(x.id) || grab(x).some(i => ach.has(i))).length;
    ok(tot === exp && tot > story.size - 1 && tot < R.length, `${name}: Achievements counts ${tot} stops (expected ${exp})`);
    // inside a stop only the achievement things are due
    const st = R.find(x => grab(x).some(i => ach.has(i)) && grab(x).some(i => !ach.has(i)) && !x.journey);
    if (st) { await jump(R.indexOf(st) + 1); const quiet = await page.locator('.chk.nodue').count(), exq = grab(st).filter(i => !ach.has(i)).length; ok(quiet === exq, `${name}: in "${st.title}" the ${exq} things no achievement asks for are shown quieter`); await shot('ach-step'); }
  }
  // Absolute 100%: what is farmed holds the stop open; what is sold waits under "to buy" and holds nothing
  { const st = R.find(x => !x.journey && !grab(x).length && !(x.sell || []).length && [...(x.farm || [])].some(i => kind(i) === 'g' && !dropOf.has(i) && MK.alias[i] == null && L[i][7] !== 'start'));
    if (st) { await pick('comp'); await jump(R.indexOf(st) + 1); const comp = (await page.locator('.done').innerText()).trim();
      await pick('abs'); await jump(R.indexOf(st) + 1); const abs = (await page.locator('.done').innerText()).replace(/\s+/g, ' ').trim();
      ok(/^done$/i.test(comp) && /left open/i.test(abs), `${name}: "${st.title}" is simply Done on Completionist and has things left open on Absolute 100% ("${abs}")`); await shot('absolute-step');
      const [, tot] = await (async () => { await tab('settings'); return figure(); })(); ok(tot === R.length, `${name}: Absolute 100% counts all ${R.length} stops`); }
    else ok(false, `${name}: no stop with only farm things to test Absolute 100% on`);
    const due = i => kind(i) === 'g' && !dropOf.has(i) && MK.alias[i] == null;
    const sh = R.find(x => !x.journey && !grab(x).length && !(x.farm || []).length && (x.sell || []).filter(due).length > 1);
    if (sh) { const n = sh.sell.filter(due).length; await pick('abs'); await jump(R.indexOf(sh) + 1); const b = (await page.locator('.done').innerText()).trim();
      ok(/^done$/i.test(b) && await page.locator('#buyb').count() === 0, `${name}: the shop "${sh.title}" is simply Done on Absolute 100% and nothing is to buy before you have been there`);
      await page.locator('.done').click(); await page.waitForTimeout(400); const a = await saved();
      ok(a.st[sh.id] === 'd', `${name}: moving on leaves the shop done, not left open (state ${a.st[sh.id]}, open chip ${await page.locator('#openb').count() ? await page.locator('#openb').innerText() : 'none'})`);
      const chip = page.locator('#buyb'); ok(await chip.count() === 1 && (await chip.innerText()).trim() === n + ' to buy', `${name}: its ${n} wares wait under "to buy" (${await chip.count() ? await chip.innerText() : 'no chip'})`); await shot('buy-chip');
      { const vp = page.viewportSize(); for (const w of [320, 360]) { await page.setViewportSize({ width: w, height: 780 }); await page.waitForTimeout(250); const row = await page.locator('.steprow').evaluate(e => { const b = e.getBoundingClientRect(), k = [...e.querySelectorAll('.over,.chip,.meta')].map(x => x.getBoundingClientRect()), t = document.querySelector('.head .title').getBoundingClientRect(); return { n: k.length, ok: k.every(r => r.right <= b.right + 1 && r.height < 26 && r.bottom <= t.top + 3) && k.every((r, i) => !i || r.left >= k[i - 1].right - 1), cut: e.querySelector('.over').scrollWidth > e.querySelector('.over').clientWidth }; });
          ok(row.n === 4 && row.ok && !row.cut, `${name}: with both chips the step row stays on one line at ${w} px (${JSON.stringify(row)})`); } await page.setViewportSize(vp); await page.waitForTimeout(250); }
      await chip.click(); await page.waitForTimeout(300); ok(await page.locator('.row').count() === n && /Still to buy/.test(await page.locator('#pane').innerText()), `${name}: the "Still to buy" list shows the ${n} wares`); await shot('buy-list');
      await page.locator('.row .tile').first().click(); await page.waitForTimeout(300);
      await page.locator('.back').click(); await page.waitForTimeout(300); const left = await page.locator('#buyb').count() ? (await page.locator('#buyb').innerText()).trim() : '';
      ok(left === (n - 1) + ' to buy', `${name}: buying one leaves ${n - 1} ("${left}")`);
      await pick('comp'); await jump(R.indexOf(sh) + 2); ok(await page.locator('#buyb').count() === 0, `${name}: Completionist shows no "to buy"`); }
    else ok(false, `${name}: no stop with only shop things to test on`); }
  // Custom: only the chosen kinds
  { await pick('custom'); const cats = Object.keys(MK.cats).filter(c => MK.cats[c].kind === 'g'); ok(await page.locator('#pc .fchip').count() === cats.length, `${name}: Custom lists the ${cats.length} kinds of things`);
    for (const c of cats) if (c !== 'Talismans' && await page.locator(`#pc .fchip[data-c="${c}"]`).getAttribute('aria-pressed') === 'true') { await page.locator(`#pc .fchip[data-c="${c}"]`).click(); await page.waitForTimeout(60); }
    await page.waitForTimeout(300); const [, tot] = await figure(), exp = R.filter(x => story.has(x.id) || grab(x).some(i => L[i][3] === 'Talismans')).length;   // Custom walks the story stops too
    ok(tot === exp && exp > 0 && exp < R.length, `${name}: with only Talismans chosen ${tot} stops count (expected ${exp})`); await shot('custom');
    const a = await saved(); ok(same(a.pcats, ['Talismans']) && same(a.got, (await saved()).got), `${name}: the choice is saved`);
    await page.reload({ waitUntil: 'networkidle' }); await tab('settings'); ok(await page.locator('#pf .btn.on').getAttribute('data-v') === 'custom' && (await figure())[1] === exp, `${name}: and still there after a reload`);
    await pick('comp'); const b = await saved(); ok(same(b.pcats, ['Talismans']) && b.profile === 'comp', `${name}: back on Completionist the Custom choice is kept for later`); }
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
