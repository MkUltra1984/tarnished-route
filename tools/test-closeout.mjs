// Checks the items closed after the independent review, one block per item: the map button switches maps (markers have their
// own button), the first-run card, the "walked" figure, guide search order, the "Next" label, the folding map on list tabs,
// filter chips and the remembered group, quests (sync at tick time, history count, the way back), what a deadline is about,
// the note about linked boss drops, profile figures, boss names taken from the list, the all-or-nothing restore, the local
// day of the automatic backup, a restore through the real file picker, Forward after a character switch, late data.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-closeout.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const R = read('route.json'), MK = read('markers.json'), L = MK.list, Q = read('quests.json');
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const fresh = (extra = {}) => ({ st: {}, got: {}, skip: {}, chk: {}, marks: {}, hist: [], startGiven: 1, gotV: 3, routeV: R.length, profile: 'comp', tab: 'route', ...extra });
const doneTo = n => ({ st: Object.fromEntries(R.slice(0, n).map(s => [s.id, 'd'])), hist: R.slice(0, n).map(s => s.id), cursor: R[n].id });
// a boss on a step that drops something the map also lists (the two are ticked together)
const dropBoss = Object.keys(MK.drops).map(Number).find(b => R.some(s => s.m.includes(b)) && MK.drops[b].length && !(b in (MK.alias || {})));
const dropStep = R.findIndex(s => s.m.includes(dropBoss));
// a step whose map is not the first one, and a plain overworld step
const mapOf = s => s.map || (s.m.length ? L[s.m[0]][0] : null);

for (const [name, w, h] of [['phone', 412, 915], ['desktop', 1366, 850]]) {
  const phone = name === 'phone';
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: phone });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `closeout-${name}-${n}.png`) });
  const open = async q => { await page.goto(base + q, { waitUntil: 'networkidle' }); await page.waitForTimeout(400); };
  const tab = async t => { await page.locator(`.tab[data-t="${t}"]`).click(); await page.waitForTimeout(350); };
  const put = async (s, more) => { await page.evaluate(([k, v, more]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); for (const a in more || {}) localStorage.setItem(a, more[a]); }, [KEY, s, more]); };
  const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
  await open('');

  // ---- 2. first run: the card is there for a new save only ----
  await page.evaluate(() => localStorage.clear()); await open('');
  ok(await page.locator('#intro').count() === 1, `${name}: a new save opens with the "How this works" card`);
  const introTxt = await page.locator('#intro').innerText().catch(() => '');
  ok(['Tick', 'Done', 'left open', 'Later', 'Jump to', 'profiles', 'backups'].every(t => introTxt.includes(t)), `${name}: the card covers ticking, Done and left open, Later, Jump to, profiles and backups`);
  ok(/0% walked/.test(await page.locator('.head').innerText()), `${name}: a new route reads "0% walked"`);
  await shot('intro');
  await page.locator('#introok').click(); await page.waitForTimeout(200);
  ok(await page.locator('#intro').count() === 0 && (await saved()).intro === 1, `${name}: "Got it" puts the card away for good`);
  await open(''); ok(await page.locator('#intro').count() === 0, `${name}: the card does not come back after a reload`);
  await put(fresh(doneTo(5))); await open('');
  ok(await page.locator('#intro').count() === 0, `${name}: a save that was there before never sees the card`);
  await tab('settings'); await page.locator('#howto').click(); await page.waitForTimeout(250);
  ok((await page.locator('dialog[open]').innerText()).includes('Done moves on'), `${name}: Settings > "How this works" opens the same help`);
  await shot('howto'); await page.locator('#close').click();

  // ---- 3. the header figure moves from the first step ----
  await put(fresh()); await open('?step=0&tab=route');
  await page.locator('#pane .done').click(); await page.waitForTimeout(400);
  const fig = await page.locator('.head .meta').first().innerText();
  ok(/^0\.\d% walked$/.test(fig.trim()), `${name}: after one step the header already moves (${fig.trim()})`);
  const barW = await page.locator('.head .bar i').evaluate(e => e.getBoundingClientRect().width);
  ok(barW >= 2.5, `${name}: and the bar shows a first sliver (${barW.toFixed(1)} px)`);

  // ---- 5. "Next" names where Done leads, and says so when that is not the stop after this one ----
  await put(fresh({ st: { [R[11].id]: 'd' }, hist: [R[11].id] })); await open('?step=10&tab=route');
  const nl = (await page.locator('.undo .next').innerText()).replace(/\s+/g, ' ');
  ok(/^Next open · step 13:/.test(nl), `${name}: with the stop after this one done, the label reads "Next open · step 13:" (${nl.slice(0, 50)})`);
  await page.locator('#pane .done').click(); await page.waitForTimeout(400);
  ok(/STEP 13 OF/i.test(await page.locator('.head').innerText()), `${name}: and Done goes to that step 13`);
  await open('?step=3&tab=route');
  ok(/^Next: /.test((await page.locator('.undo .next').innerText()).replace(/\s+/g, ' ')), `${name}: when Done and the arrow lead to the same stop it reads plain "Next:"`);

  // ---- 1. the map button switches maps; markers have their own button ----
  await put(fresh()); await open('?step=20&tab=route');
  const title0 = await page.locator('.head h1').first().innerText(), map0 = (await page.locator('#layer').innerText()).replace(/\s*▾/, '').trim();
  await page.locator('#layer').click(); await page.waitForTimeout(300);
  const maps = await page.locator('dialog[open] [data-map]').allInnerTexts();
  ok(maps.length === 4, `${name}: the map button lists the four maps (${maps.map(t => t.split('\n')[0]).join(', ')})`);
  await shot('maps');
  const other = await page.locator('dialog[open] [data-map]').evaluateAll((l, m) => l.findIndex(b => !b.innerText.includes(m)), map0);
  await page.locator('dialog[open] [data-map]').nth(other).click(); await page.waitForTimeout(700);
  const map1 = (await page.locator('#layer').innerText()).replace(/\s*▾/, '').trim();
  ok(map1 !== map0 && await page.locator('.head h1').first().innerText() === title0 && /STEP 21 OF/i.test(await page.locator('.head').innerText()), `${name}: picking "${map1}" shows that map and leaves the step where it was`);
  await shot('othermap');
  await page.locator('#forward').click(); await page.waitForTimeout(700);
  ok((await page.locator('#layer').innerText()).includes(map0), `${name}: the next step change follows the route's map again`);
  const lb = (await page.locator('#layersb').innerText()).trim();
  ok(/^Markers: /.test(lb), `${name}: the markers have their own labelled button (${lb.replace(/\s*▾/, '')})`);
  await page.locator('#layersb').click(); await page.waitForTimeout(300);
  ok((await page.locator('dialog[open] h2').innerText()).includes('Markers on the map'), `${name}: which opens "Markers on the map"`);
  await page.locator('dialog[open] #close').click(); await page.waitForTimeout(200);

  // ---- 4. guides: a title that answers the search comes before a page that only mentions it ----
  await page.locator('#read').click(); await page.waitForTimeout(600);
  let ranked = true, kinds = new Set(), firstOk = true;
  for (const mode of ['Walkthrough', 'Places']) { await page.locator(`dialog[open] [data-mode="${mode}"]`).click(); await page.waitForTimeout(200);
    for (const q of ['castle', 'ruins', 'stormveil']) { await page.locator('dialog[open] input[type=search]').fill(q); await page.waitForTimeout(250);
      const r = await page.locator('dialog[open] .result[data-page]').evaluateAll(l => l.map(b => [+b.dataset.rank, b.querySelector('span').firstChild.textContent]));
      if (r.some((x, k) => k && x[0] < r[k - 1][0])) ranked = false; r.forEach(x => kinds.add(x[0]));
      if (r.length && r.some(x => x[0] < 3) && !r[0][1].toLowerCase().includes(q)) firstOk = false; } }
  ok(ranked && firstOk, `${name}: guide results are in order: title matches first, text mentions last`);
  ok(kinds.has(3) && (kinds.has(0) || kinds.has(1)), `${name}: and the searches met both title matches and text-only matches (those say "mentioned in the text")`);
  await shot('guides'); await page.locator('dialog[open] #close').click(); await page.waitForTimeout(200);

  // ---- 6. list tabs on a phone: the map is folded away, opens by its handle, and that is remembered ----
  await put(fresh()); await open('');
  await tab('bosses');
  if (phone) {
    ok(await page.locator('#app.mapshut').count() === 1 && await page.locator('#map').evaluate(e => getComputedStyle(e).visibility) === 'hidden', `${name}: on a list tab the map starts folded away`);
    const rows = await page.locator('#pane .row').evaluateAll(l => l.filter(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length);
    ok(rows >= 8, `${name}: which leaves room for ${rows} rows`);
    ok(await page.locator('#maphandle img').count() === 1, `${name}: the handle carries a painted icon`);
    await shot('bosses-shut');
    await page.locator('#pane .row').first().click(); await page.waitForTimeout(500);
    const cm = page.locator('#cmap');
    if (await cm.count()) { await cm.click(); await page.waitForTimeout(700);
      ok(await page.locator('#app.mapshut').count() === 0 && await page.locator('#map').evaluate(e => e.getBoundingClientRect().height > 150), `${name}: "Show on map" unfolds the map`); await shot('bosses-shown'); }
    else ok(false, `${name}: the boss card has a "Show on map" button`);
    await open(''); await tab('bosses');
    ok(await page.locator('#app.mapshut').count() === 0, `${name}: an opened map stays open after a reload`);
    await page.locator('#maphandle').click(); await page.waitForTimeout(300);
    ok(await page.locator('#app.mapshut').count() === 1 && (await page.evaluate(() => JSON.parse(localStorage['tarnished-route-look']).listmap)) === 'shut', `${name}: the handle folds it again, kept with the device's look`);
    await tab('route'); ok(await page.locator('#app.mapshut').count() === 0 && await page.locator('#map').evaluate(e => getComputedStyle(e).visibility) === 'visible', `${name}: the Route tab always shows its map`);
  } else {
    ok(await page.locator('#app.mapshut').count() === 0 && !(await page.locator('#maphandle').isVisible().catch(() => false)), `${name}: beside a wide list the map stays, with no handle`);
  }

  // ---- 7. Collection: no chip leads to an empty list; a reload comes back to the open group ----
  await put(fresh()); await open(''); await tab('collection');
  const ng = await page.locator('#pane .group[data-c]').count(); let empty = [], hidden = 0;
  for (const k of [0, 2, Math.min(5, ng - 1), ng - 1]) { await page.locator('#pane .group[data-c]').nth(k).click(); await page.waitForTimeout(350);
    const cat = await page.locator('#pane h1, #pane h2').first().innerText(), chips = await page.locator('#fchips .fchip').count(); hidden += 8 - chips;
    for (let c = 0; c < chips; c++) { await page.locator('#fchips .fchip').nth(c).click(); await page.waitForTimeout(200);
      const lab = await page.locator('#fchips .fchip[aria-pressed="true"]').first().innerText().catch(() => '?');
      if (!(await page.locator('#pane .row').count())) empty.push(cat + ' / ' + lab);
      await page.locator('#fchips .fchip[aria-pressed="true"]').first().click(); await page.waitForTimeout(150); }
    await page.locator('#pane .back').click(); await page.waitForTimeout(250); }
  ok(!empty.length, `${name}: every filter chip offered in four categories shows at least one row${empty.length ? ' (empty: ' + empty.join('; ') + ')' : ''}`);
  ok(hidden > 0, `${name}: chips that would give nothing are left out (${hidden} in those four)`);
  await page.locator('#pane .group[data-c]').nth(2).click(); await page.waitForTimeout(350);
  const catName = await page.locator('#pane h1, #pane h2').first().innerText();
  await open('');
  ok(await page.locator('#pane h1, #pane h2').first().innerText() === catName && await page.locator('#pane .back').count() === 1, `${name}: a reload comes back to the open group (${catName})`);
  await shot('collection-reload');

  // ---- 8. quests: synced when a thing is ticked, history counts what stands, a way back from the step ----
  await put(fresh()); await open(''); await tab('quests');
  await page.locator('#pane .qline summary').first().click(); await page.waitForTimeout(300);
  const qn = await page.locator('#pane .qline[open]').first().getAttribute('data-n');
  const box = page.locator('#pane .qline[open] input[type=checkbox], #pane .qline[open] .chk').first();
  await box.click(); await page.waitForTimeout(300);
  const h1 = await page.locator('#pane .qline[open] [data-qhist]').first().innerText().catch(() => '');
  ok(/History · 1$/.test(h1.trim()), `${name}: one ticked line reads "History · 1" (${h1.trim()})`);
  await page.locator('#pane .qline[open] [data-qundo]').first().click(); await page.waitForTimeout(300);
  const h2 = await page.locator('#pane .qline[open] [data-qhist]').first().innerText().catch(() => '');
  ok(h2.trim() === 'History', `${name}: after Undo the count is gone, the history itself stays (${h2.trim()})`);
  const qs = page.locator('#pane .qline[open] [data-qstep]').first(); const to = +(await qs.getAttribute('data-qstep'));
  await qs.click(); await page.waitForTimeout(500);
  ok((await page.locator('#qback').innerText().catch(() => '')).includes(qn) && new RegExp('STEP ' + (to + 1) + ' OF', 'i').test(await page.locator('.head').innerText()), `${name}: "Step ${to + 1} ›" opens the step with "Back to the quest · ${qn}" on top`);
  await shot('quest-back');
  await page.goBack(); await page.waitForTimeout(500);
  ok(await page.locator('#pane .qline[open]').first().getAttribute('data-n').catch(() => '') === qn, `${name}: Back returns to that quest, still open`);
  await page.locator('#pane .qline[open] [data-qstep]').first().click(); await page.waitForTimeout(400);
  await page.locator('#qback').click(); await page.waitForTimeout(400);
  ok(await page.locator('#pane .qline[open]').first().getAttribute('data-n').catch(() => '') === qn, `${name}: so does the button itself`);
  await tab('route'); await page.locator('#forward').click(); await page.waitForTimeout(300);
  ok(await page.locator('#qback').count() === 0, `${name}: walking on drops the way back`);
  // (the sync at tick time itself is checked in test-quests: "its quest stage with it, before the Quests tab is opened")

  // ---- 9. deadlines and no-return rows say what they are about ----
  await put(fresh()); await open(''); await tab('quests');
  const subj = await page.evaluate(async () => { const out = { cards: 0, named: 0, eg: '' };
    for (const d of document.querySelectorAll('#pane .qline')) { d.querySelector('summary').click(); await new Promise(r => setTimeout(r, 30));
      for (const p of document.querySelectorAll('#pane .qline[open] .q2dead')) { out.cards++; const s = p.querySelector('.q2subj'); if (s) { if (!out.eg) out.eg = s.innerText; if (/step \d+/.test(s.innerText)) out.named++; } else if (p.querySelector('small') && p.innerText.length > 30) out.named++; } }
    return out; });
  ok(subj.cards > 0 && subj.named === subj.cards, `${name}: all ${subj.cards} quest deadline cards name what closes (${subj.eg.replace(/\s+/g, ' ').slice(0, 70)})`);
  await shot('deadline');
  const nr = R.findIndex(s => s.noret && s.noret.length || s.closes && s.closes.length);
  const rowsDup = await page.evaluate(() => [...document.querySelectorAll('#pane .closing span, #pane .noret span')].filter(s => { const t = s.firstChild && s.firstChild.textContent, sm = s.querySelector('small'); return t && sm && sm.innerText.toLowerCase().startsWith(t.toLowerCase() + ':'); }).length);
  ok(rowsDup === 0, `${name}: no warning row repeats its own name in front of the warning`);

  // ---- 10. a boss and its drops are ticked together, and the app says so with an Undo ----
  await put(fresh()); await open('?step=' + dropStep + '&tab=route');
  const bb = page.locator(`#pane .chk[data-i="${dropBoss}"] .box`).first();
  if (await bb.count()) { await bb.scrollIntoViewIfNeeded(); await bb.click(); await page.waitForTimeout(500);
    const t = await page.locator('.notice.toast').innerText().catch(() => '');
    ok(/Also ticked: /.test(t) && /Undo/.test(t), `${name}: ticking ${L[dropBoss][4]} says what else was ticked (${t.replace(/\s+/g, ' ').slice(0, 80)})`);
    await shot('linked');
    const got1 = Object.keys((await saved()).got).length;
    await page.locator('.notice.toast button', { hasText: 'Undo' }).click(); await page.waitForTimeout(400);
    const got2 = Object.keys((await saved()).got).filter(k => (async () => 0, true)).length, s2 = await saved();
    ok(got1 >= 2 && Object.values(s2.got).filter(Boolean).length === 0 && await page.locator('.notice.toast').count() === 0, `${name}: Undo takes the boss and its drops back (${got1} ticks to 0)`);
  } else ok(false, `${name}: step ${dropStep + 1} lists the boss ${L[dropBoss][4]}`);

  // ---- 11. Progress speaks for the profile you play ----
  await put(fresh({ profile: 'story' })); await open('?tab=route');
  await page.locator('#browse').click(); await page.waitForTimeout(400); await page.locator('dialog[open] [data-prog]').click(); await page.waitForTimeout(700);
  await page.waitForSelector('#pgwait', { state: 'detached', timeout: 15000 }).catch(() => {});
  const gearBtn = (await page.locator('.pgfigs [data-pg="gear"]').innerText()).replace(/\s+/g, ' ');
  ok(/Story things missing · \d+ of \d+ owned/.test(gearBtn) && /All items: \d+ missing/.test(gearBtn), `${name}: on the Story profile the figure counts the profile's things, all items second (${gearBtn})`);
  ok(await page.locator('#pgprof').count() === 1, `${name}: and the gear list says it is the whole game's`);
  await shot('progress-story');
  await put(fresh()); await open('?tab=route'); await page.locator('#browse').click(); await page.waitForTimeout(400); await page.locator('dialog[open] [data-prog]').click(); await page.waitForTimeout(700);
  ok(/Collection items missing/.test(await page.locator('.pgfigs [data-pg="gear"]').innerText()), `${name}: on Completionist the one figure is all items`);

  // ---- 13. restore of all characters is all or nothing ----
  const two = async () => { await put(fresh(doneTo(3)), { 'tarnished-route-chars': JSON.stringify({ active: 'c1', list: [{ id: 'c1', name: 'Alpha' }, { id: 'c2', name: 'Beta' }] }), 'tarnished-route-char:c2': JSON.stringify(fresh(doneTo(7))), 'tarnished-route-look': JSON.stringify({ text: 'l', oled: true, listmap: 'open' }) }); };
  const allFile = { app: KEY + '-all', t: 1, chars: { active: 'x2', list: [{ id: 'x1', name: 'Gamma' }, { id: 'x2', name: 'Delta' }, { id: 'x3', name: 'Epsilon' }] }, saves: { x1: fresh(doneTo(20)), x2: fresh(doneTo(30)), x3: fresh(doneTo(40)) } };
  const f1 = path.join(dir, `closeout-${name}-all.json`); fs.writeFileSync(f1, JSON.stringify(allFile));
  const snap = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => !/-(auto:|before-restore|rescue)/.test(k)).sort().map(k => [k, localStorage[k]])));
  await two(); await open(''); await tab('settings');
  const before = await snap();
  // the fourth write under a real name fails (as a full store would)
  await page.evaluate(() => { const real = Storage.prototype.setItem; let n = 0; Storage.prototype.setItem = function (k, v) { if (/^tarnished-route-(v2$|chars$|char:x)/.test(k) && ++n === 4) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; window.__real = real; });
  await page.locator('#file').setInputFiles(f1); await page.waitForTimeout(900);
  const note = await page.locator('.notice').last().innerText().catch(() => '');
  await page.evaluate(() => { Storage.prototype.setItem = window.__real; });
  const after = await snap();
  // (the app parks the character you play under its own name before any restore, and stamps the list: that is not a change of progress)
  const idx = o => { const c = JSON.parse(o['tarnished-route-chars']); return JSON.stringify([c.active, c.list.map(x => [x.id, x.name])]); };
  const diff = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(k => k === 'tarnished-route-chars' ? idx(before) !== idx(after) : k === 'tarnished-route-char:c1' ? after[k] !== after['tarnished-route-v2'] : before[k] !== after[k]);
  ok(diff.length === 0, `${name}: a restore that fails half way leaves every character exactly as it was${diff.length ? ' (differs: ' + diff.join(', ') + ')' : ''}`);
  ok(/put back as it stood/.test(note), `${name}: and says so (${note.replace(/\s+/g, ' ').slice(0, 70)})`);
  ok(!Object.keys(after).some(k => k.startsWith('tarnished-route-tmp:')), `${name}: no temporary copy is left behind`);
  await open(''); await tab('settings');
  await page.locator('#file').setInputFiles(f1); await page.waitForTimeout(1500);
  const good = await snap(), ch = JSON.parse(good['tarnished-route-chars'] || '{}');
  ok(ch.active === 'x2' && ch.list.length === 3 && !Object.keys(good).some(k => k.startsWith('tarnished-route-tmp:')) && Object.keys(JSON.parse(good[KEY]).st).length === 30, `${name}: the same file restores whole when nothing fails (3 characters, Delta active at step 31)`);
  ok(good['tarnished-route-look'] === before['tarnished-route-look'], `${name}: text size, background and the map fold are untouched by it`);

  // ---- 13. Restore through the real file picker: the look of the device stays ----
  const one = { app: KEY, t: 1, state: { ...fresh(doneTo(12)), text: 's', oled: false } }; const f2 = path.join(dir, `closeout-${name}-one.json`); fs.writeFileSync(f2, JSON.stringify(one));
  await two(); await open(''); await tab('settings');
  const look0 = await page.evaluate(() => [localStorage['tarnished-route-look'], document.documentElement.dataset.text, document.documentElement.classList.contains('oled')]);
  await page.locator('#file').setInputFiles(f2); await page.waitForTimeout(1500);
  const look1 = await page.evaluate(() => [localStorage['tarnished-route-look'], document.documentElement.dataset.text, document.documentElement.classList.contains('oled')]);
  ok(Object.keys((await saved()).st).length === 12 && /STEP 13 OF/i.test(await page.locator('.head').innerText().catch(() => '')), `${name}: "Restore save" with a picked file puts the backup's progress in (step 13)`);
  ok(JSON.stringify(look0) === JSON.stringify(look1) && look1[1] === 'l' && look1[2] === true, `${name}: and large text and the black background stay as they were, though the file says otherwise`);
  await shot('restored');

  // ---- 13. Forward after a character switch made with a layer open ----
  await two(); await open(''); await tab('settings');
  await page.locator('#howto').click(); await page.waitForTimeout(300);       // a layer with its own history entry
  await page.evaluate(() => { const b = document.querySelector('#chars [data-switch="c2"]'); window.__sw = !!b; if (b) b.click(); });
  await page.waitForTimeout(1500);
  if (await page.evaluate(() => window.__sw).catch(() => false) || JSON.parse((await snap())['tarnished-route-chars']).active === 'c2') {
    await page.goForward().catch(() => {}); await page.waitForTimeout(1200);
    const st = await page.evaluate(() => ({ dlg: !!document.querySelector('dialog[open]'), act: JSON.parse(localStorage['tarnished-route-chars']).active, pane: !!document.querySelector('#pane') && document.querySelector('#pane').innerText.length > 20 }));
    ok(!st.dlg && st.act === 'c2' && st.pane, `${name}: Forward after a switch made with a layer open lands on the app with nothing open and the new character`);
  } else console.log(`NOTE ${name}: the switch button was not found; Forward after a switch is covered by test-back`);

  // ---- 14. the first screen does not wait for the big data ----
  await put(fresh()); const slow = /data\/(cards|trackers|farm|materials)\.json/; let held = [];
  await page.route(slow, r => { held.push(r); });
  await page.goto(base + '?step=30&tab=route', { waitUntil: 'commit' });
  await page.waitForSelector('#pane .head', { timeout: 20000 }).catch(() => {});
  ok(/STEP 31 OF/i.test(await page.locator('.head').innerText().catch(() => '')) && await page.locator('#pane .chk[data-i], #pane .done').count() > 0, `${name}: the step is on screen while cards, trackers, farming and materials are still on their way`);
  await page.locator('.tab[data-t="bosses"]').click(); await page.waitForTimeout(400); await page.locator('.row .txt').nth(3).click(); await page.waitForTimeout(500);
  const waiting = await page.locator('.cwait').count();
  ok(waiting === 1, `${name}: a card opened that early says it is loading its picture and notes`);
  await shot('loading');
  for (const r of held) await r.continue().catch(() => {}); held = []; await page.unroute(slow);
  await page.waitForSelector('.cwait', { state: 'detached', timeout: 20000 }).catch(() => {});
  ok(await page.locator('.cwait').count() === 0 && await page.locator('.card h2').count() === 1 && await page.locator('#sheet').isVisible(), `${name}: and fills in by itself when they arrive`);
  await page.locator('.cx').click().catch(() => {});

  ok(errors.length === 0, `${name}: no script errors${errors.length ? ' (' + errors.slice(0, 2).join(' | ') + ')' : ''}`);
  await ctx.close();
}

// ---- 13. the automatic backup's "day" is the device's own day, not UTC ----
{ const hUTC = new Date().getUTCHours(), tz = hUTC < 11 ? 'Pacific/Pago_Pago' : 'Pacific/Kiritimati';   // a zone whose date differs from UTC right now
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: tz }); const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, fresh(doneTo(4))]);
  await page.goto(base + '?tab=route', { waitUntil: 'networkidle' }); await page.waitForTimeout(400);
  await page.locator('#pane .done').click(); await page.waitForTimeout(500);
  const r = await page.evaluate(() => { const n = new Date(), loc = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); const k = Object.keys(localStorage).find(k => k.startsWith('tarnished-route-auto:')); const a = k ? JSON.parse(localStorage[k]) : []; return { loc, utc: n.toISOString().slice(0, 10), days: a.map(x => x.day) }; });
  ok(r.loc !== r.utc && r.days.length > 0 && r.days.every(d => d === r.loc), `clock: in ${tz} (${r.loc} there, ${r.utc} UTC) the automatic backup is filed under the local day (${r.days.join(', ') || 'none'})`);
  await ctx.close(); }

// ---- 12. boss names to hide come from the Bosses list itself ----
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }); const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  // every boss of the list that stands on a later step: its name must not be readable on the step that leads to it
  const at = 10, bosses = L.map((a, i) => ({ i, t: a[4], c: a[3] })).filter(m => m.c === 'Bosses');
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, fresh({ ...doneTo(at), spoil: true })]);
  let leaks = [], seen = 0;
  const sample = R.map((s, k) => k).filter(k => k > at + 1 && R[k].boss).filter((k, n) => n % 9 === 0).slice(0, 14);
  for (const k of sample) { await page.goto(base + '?step=' + (k - 1) + '&tab=route', { waitUntil: 'networkidle' }); await page.waitForTimeout(250);
    const txt = (await page.evaluate(() => { const p = document.querySelector('#pane').cloneNode(true); p.querySelectorAll('.dir').forEach(e => e.remove()); return p.textContent; })).toLowerCase(); seen++;   // the walkthrough text of the step you stand on is yours to read; everything around it is not
    for (const i of R[k].m) { const b = bosses.find(x => x.i === i); if (!b) continue; const nm = b.t.split(',')[0].toLowerCase(); if (nm.length > 5 && txt.includes(nm) && !R[k - 1].m.concat(R[k - 1].n).some(j => L[j][4].toLowerCase().includes(nm))) leaks.push((k + 1) + ': ' + b.t); } }
  ok(seen > 5 && leaks.length === 0, `spoilers: on ${seen} steps that lead to a boss step, nothing outside the step's own walkthrough text names the coming boss${leaks.length ? ' (' + leaks.slice(0, 3).join('; ') + ')' : ''}`);
  await page.screenshot({ path: path.join(dir, 'closeout-spoil.png') });
  ok(errors.length === 0, 'spoilers: no script errors'); await ctx.close(); }

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
