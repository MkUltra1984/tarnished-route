// Checks characters (several saves on one device), the automatic backups and the spoiler setting.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-characters.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
const CHARS = 'tarnished-route-chars', CKEY = 'tarnished-route-char:', AKEY = 'tarnished-route-auto:';
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// everything of a save that is progress or a choice of the player (the app adds bookkeeping fields of its own)
const FIELDS = ['st', 'got', 'skip', 'chk', 'marks', 'notes', 'later', 'pins', 'hist', 'profile', 'cf', 'text', 'zzFuture'];
const pick = s => Object.fromEntries(FIELDS.map(k => [k, s[k]]));

for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = n => page.screenshot({ path: path.join(dir, `chars-${name}-${n}.png`) });
  const ls = k => page.evaluate(k => localStorage.getItem(k), k), saved = async () => JSON.parse(await ls(KEY)), index = async () => JSON.parse(await ls(CHARS));
  const tab = async t => { await page.locator(`.tab[data-t="${t}"]`).click(); await page.waitForTimeout(250); };
  const reloaded = async () => { await page.waitForLoadState('networkidle'); await page.locator('.tab[data-t="route"]').waitFor(); await page.waitForTimeout(400); await tab('route'); };
  const names = () => page.locator('#chars .char .cmain b').allInnerTexts();
  const head = () => page.locator('.over.gold').innerText();

  // ---- a single save from before characters existed is the first character, untouched ----
  await page.goto(base, { waitUntil: 'networkidle' });
  const route = await page.evaluate(() => fetch('data/route.json').then(r => r.json()).then(r => r.map(s => s.id)));
  const old = { st: { [route[0]]: 'd', [route[1]]: 'd', [route[2]]: 'd' }, got: {}, skip: {}, chk: {}, marks: { [route[5]]: true }, hist: [route[0], route[1], route[2]], gotV: 3, startGiven: 1, routeV: route.length, size: 18, extras: false, all: false, tab: 'route' };
  await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, old]);
  await page.reload({ waitUntil: 'networkidle' });
  ok(/^step 4 of/i.test(await head()), `${name}: the single save of an older version opens where it was (${await head()})`);
  await tab('settings');
  ok(same(await names(), ['Tarnished']) && await page.locator('#chars .char.on .ctag').count() === 1, `${name}: it is listed as the one character, the one being played`);
  let s = await saved(); ok(same(s.st, old.st) && same(s.marks, old.marks) && same(s.hist, old.hist), `${name}: its steps, bookmark and history are unchanged`);
  await shot('one');

  // ---- give the first character state of every kind, also a field this version does not know ----
  await page.evaluate(([k, ids]) => { const v = JSON.parse(localStorage.getItem(k)); Object.assign(v, { notes: { [ids[3]]: 'bring a torch' }, later: { [ids[4]]: 1 }, pins: [{ map: 'overland', x: 0.4, y: 0.6, t: 'cache' }], profile: 'ach', cf: { miss: 1 }, text: 'l', zzFuture: { a: [1, 2] } }); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, route]);
  await page.reload({ waitUntil: 'networkidle' }); await page.locator('#bm, #mark, .bmk').first().waitFor({ timeout: 2000 }).catch(() => {});
  await tab('settings'); await page.locator('#al .btn[data-v="1"]').click(); await page.locator('#al .btn[data-v="0"]').click(); await page.waitForTimeout(150);   // any setting: the app writes the save itself
  ok(await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'm', `${name}: a text size written into a save by hand does not change the look of the device`);
  await page.locator('#ts .btn[data-v="l"]').click(); await page.locator('#ol .btn[data-v="1"]').click(); await page.waitForTimeout(150);
  ok(/this device/.test(await page.locator('#looknote').innerText()) && /per character/.test(await page.locator('#spnote').innerText()), `${name}: Settings says text size and background are the device's and spoilers the character's`);
  const A = pick(await saved());
  ok(same(A.zzFuture, { a: [1, 2] }) && A.profile === 'ach' && A.notes[route[3]] === 'bring a torch', `${name}: the app keeps a field it does not know when it saves`);

  // ---- a new character starts empty; device settings stay ----
  await page.locator('#cadd').click(); await page.waitForTimeout(150); await shot('new-form');
  await page.locator('#nname').fill('Second'); await page.locator('#nnote').fill('Faith build');
  await Promise.all([page.waitForEvent('load'), page.locator('#ncreate').click()]); await reloaded();
  ok(/^step 1 of/i.test(await head()), `${name}: the new character starts at step 1 (${await head()})`);
  s = await saved();
  ok(Object.values(s.st || {}).filter(v => v === 'd').length === 0 && !Object.keys(s.notes || {}).length && !(s.pins || []).length && !Object.keys(s.later || {}).length && !Object.keys(s.marks || {}).length && s.zzFuture === undefined && !Object.keys(s.cf || {}).length,
    `${name}: nothing of the first character leaked into it (steps, notes, pins, return visits, bookmarks, filters, unknown field)`);
  { const lk = JSON.parse(await page.evaluate(() => localStorage.getItem('tarnished-route-look')));
    ok(!('text' in s) && !('oled' in s) && lk.text === 'l' && lk.oled === true && await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'l+oled', `${name}: the new character opens with the device's large text and black background; its save does not carry them`); }
  await tab('settings');
  ok(same(await names(), ['Tarnished', 'Second']) && (await page.locator('#chars .char.on .cmain b').innerText()) === 'Second' && /Faith build/.test(await page.locator('#chars .char.on .cmain small').innerText()), `${name}: both are listed, the new one is being played and shows its note`);
  ok(same(pick(JSON.parse(await ls(CKEY + 'c1'))), A), `${name}: the first character is parked whole`);
  await shot('two');

  // ---- play the second one a little, then switch there and back ----
  await tab('route'); await page.locator('.done').click(); await page.waitForTimeout(300);
  await page.locator('#notef summary, details.note summary, .notefold summary').first().click().catch(() => {});
  const B = pick(await saved()); ok(Object.values(B.st).includes('d') || Object.values(B.st).includes('l'), `${name}: the second character has a step of its own`);
  await tab('settings'); await Promise.all([page.waitForEvent('load'), page.locator('#chars [data-switch]').first().click()]); await reloaded();
  ok(same(pick(await saved()), A) && /^step 4 of/i.test(await head()), `${name}: switching back gives the first character exactly as it was, at its step`);
  ok((await index()).active === 'c1' && !(await index()).swap, `${name}: the list knows who is being played`);
  await tab('settings'); ok(/%/.test(await page.locator('#chars .char:not(.on) .cmain small').innerText()), `${name}: the parked character shows its profile, percent and last day played`);
  await Promise.all([page.waitForEvent('load'), page.locator('#chars [data-switch]').first().click()]); await reloaded();
  ok(same(pick(await saved()), B), `${name}: and the second one again exactly as it was`);

  // ---- rename, duplicate, delete, undo ----
  await tab('settings'); await page.locator('#chars .char.on [data-edit]').click(); await page.waitForTimeout(150);
  ok(await page.locator('#chars .char.on [data-del]').count() === 0, `${name}: the character being played cannot be deleted`);
  await page.locator('#cname').fill('Paladin'); await page.locator('#cnote').fill(''); await shot('edit'); await page.locator('#chars [data-savec]').click(); await page.waitForTimeout(150);
  ok(same(await names(), ['Tarnished', 'Paladin']) && (await index()).list[1].name === 'Paladin', `${name}: renaming is kept`);
  await page.locator('#chars .char:not(.on) [data-edit]').click(); await page.waitForTimeout(150); await page.locator('#chars [data-copy]').click(); await page.waitForTimeout(200);
  let ix = await index(); const copy = ix.list.find(c => c.name === 'Tarnished copy');
  ok(ix.list.length === 3 && copy && await ls(CKEY + copy.id) === await ls(CKEY + 'c1'), `${name}: a duplicate is a second, equal save`);
  const row = page.locator(`#chars .char[data-id="${copy.id}"]`);
  await row.locator('[data-edit]').click(); await page.waitForTimeout(150); await row.locator('[data-del]').click(); await page.waitForTimeout(150);
  ok(/again/i.test(await row.locator('[data-del]').innerText()) && (await index()).list.length === 3, `${name}: deleting asks a second time`); await shot('delete');
  await row.locator('[data-del]').click(); await page.waitForTimeout(200);
  ok((await index()).list.length === 2 && await ls(CKEY + copy.id) === null, `${name}: the second tap deletes it`);
  await page.locator('#cundo').click(); await page.waitForTimeout(200);
  ok((await index()).list.length === 3 && await ls(CKEY + copy.id) === await ls(CKEY + 'c1'), `${name}: Undo brings it back whole`);
  await row.locator('[data-edit]').click(); await page.waitForTimeout(150); await row.locator('[data-del]').click(); await page.waitForTimeout(150); await row.locator('[data-del]').click(); await page.waitForTimeout(200);
  ok(same(await names(), ['Tarnished', 'Paladin']), `${name}: deleted for good`);

  // ---- backup: per character, restores into the one being played ----
  const file = path.join(dir, `chars-${name}-save.json`), allFile = path.join(dir, `chars-${name}-all.json`);
  { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]); await d.saveAs(file); }
  const backup = JSON.parse(fs.readFileSync(file, 'utf8')); ok(backup.app === KEY && same(pick(backup.state), B), `${name}: the downloaded save is the played character's`);
  { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#call').click()]); await d.saveAs(allFile); }
  const all = JSON.parse(fs.readFileSync(allFile, 'utf8')); ok(all.app === KEY + '-all' && all.chars.list.length === 2 && same(pick(all.saves.c1), A) && same(pick(all.saves[all.chars.active]), B), `${name}: "Download all characters" holds both saves`);
  await tab('route'); await page.locator('.done').click(); await page.waitForTimeout(300); ok(!same(pick(await saved()), B), `${name}: (playing on changes the save)`);
  await tab('settings'); await Promise.all([page.waitForEvent('load'), page.locator('#file').setInputFiles(file)]); await reloaded();
  ok(same(pick(await saved()), B) && same(pick(JSON.parse(await ls(CKEY + 'c1'))), A), `${name}: restoring the backup resets the played character only`);

  // ---- automatic backups ----
  let autos = JSON.parse(await ls(AKEY + (await index()).active) || '[]');
  ok(autos.length >= 1 && autos.length <= 5 && autos.every(a => typeof a.data === 'string' && a.t), `${name}: automatic backups exist for the played character (${autos.length})`);
  ok(autos.some(a => /restore/.test(a.why)), `${name}: one was taken before the restore`);
  await tab('settings'); ok(await page.locator('#autos [data-auto]').count() === autos.length, `${name}: Settings lists them`); await page.locator('#autos').scrollIntoViewIfNeeded(); await shot('autos');
  const newest = autos.at(-1);
  await Promise.all([page.waitForEvent('load'), page.locator('#autos [data-auto]').first().click()]); await reloaded();
  ok(same(pick(await saved()), pick(JSON.parse(newest.data))), `${name}: going back to an automatic backup restores that state`);
  autos = JSON.parse(await ls(AKEY + (await index()).active)); ok(autos.length <= 5 && autos.some(a => /going back/.test(a.why)), `${name}: and keeps what was there before as another backup`);
  // never more than five, and a full store never costs the save
  await page.evaluate(([k, key]) => { const a = JSON.parse(localStorage.getItem(k)); const one = a.at(-1); localStorage.setItem(k, JSON.stringify(Array.from({ length: 5 }, (_, n) => ({ ...one, day: '2000-01-0' + (n + 1), t: 946684800000 + n })))); }, [AKEY + (await index()).active, KEY]);
  await page.reload({ waitUntil: 'networkidle' }); await tab('settings'); await page.locator('#al .btn[data-v="1"]').click(); await page.locator('#al .btn[data-v="0"]').click(); await page.waitForTimeout(200);
  autos = JSON.parse(await ls(AKEY + (await index()).active)); ok(autos.length === 5 && autos.some(a => a.day > '2001'), `${name}: with five kept, today's replaces the oldest`);

  // ---- a new playthrough: fresh save, device settings and profile stay, the other character untouched ----
  await tab('settings'); await page.locator('#reset').scrollIntoViewIfNeeded(); await page.locator('#reset').click(); await page.waitForTimeout(100);
  await Promise.all([page.waitForEvent('load'), page.locator('#reset').click()]); await reloaded();
  s = await saved();
  ok(/^step 1 of/i.test(await head()) && !Object.values(s.st).includes('d') && await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'l+oled', `${name}: "Start new playthrough" empties the played character and keeps the text size and background`);
  ok(same(pick(JSON.parse(await ls(CKEY + 'c1'))), A) && (await index()).list.length === 2, `${name}: the other character is untouched by it`);
  ok(JSON.parse(await ls(AKEY + (await index()).active)).some(a => /new playthrough/.test(a.why)), `${name}: the erased progress is kept as an automatic backup`);

  // ---- a switch that was cut off is finished on the next load ----
  await page.evaluate(([c]) => { const v = JSON.parse(localStorage.getItem(c)); v.swap = 'c1'; localStorage.setItem(c, JSON.stringify(v)); }, [CHARS]);
  await page.reload({ waitUntil: 'networkidle' }); await reloaded();
  ok((await index()).active === 'c1' && !(await index()).swap && same(pick(await saved()), A), `${name}: an interrupted switch completes when the app opens`);

  // ---- spoilers ----
  await tab('settings'); ok(await page.locator('#sp .btn.on').getAttribute('data-v') === '0', `${name}: spoilers are shown by default`);
  await page.locator('#sp .btn[data-v="1"]').click(); await page.waitForTimeout(200); ok((await saved()).spoil === true, `${name}: "Hide what lies ahead" is saved`);
  await tab('route');
  ok(await page.locator('#nxveil').count() === 1 && !/hidden/i.test(await page.locator('.title').innerText()), `${name}: the "Next:" line hides the coming step, the current one is shown`); await shot('spoiler-next');
  await page.locator('#nxveil').click(); await page.waitForTimeout(200); ok(await page.locator('#nxveil').count() === 0 && (await page.locator('.next b').innerText()).length > 2, `${name}: a tap reveals it`);
  const here = await page.locator('.title').innerText();
  await page.locator('#browse').click(); await page.locator('[data-mode="Steps"]').click(); await page.waitForTimeout(300);
  const veils = await page.locator('#results .result[data-veil]').count(), rows = await page.locator('#results .result').count();
  ok(veils > 0 && veils < rows && await page.locator('#results .result').first().getAttribute('data-veil') === null, `${name}: Jump to hides the titles ahead (${veils} of ${rows}), not the ones behind`); await shot('spoiler-jump');
  const v1 = page.locator('#results .result[data-veil]').nth(1), n1 = await v1.getAttribute('data-go');
  await v1.click(); await page.waitForTimeout(250);
  ok(await page.locator(`#results .result[data-go="${n1}"]`).getAttribute('data-veil') === null && await page.locator('#results .result[data-veil]').count() === veils - 1 && await page.locator('.title').innerText() === here, `${name}: tapping a hidden row reveals that one and does not jump`);
  await page.locator(`#results .result[data-go="${n1}"]`).click(); await page.waitForTimeout(500); ok(await page.locator('.title').innerText() !== here, `${name}: tapping it again goes there`);
  await page.locator('#browse').click(); await page.locator('[data-mode="Steps"]').click(); await page.waitForTimeout(200); await page.locator('#results .result').nth(3).click(); await page.waitForTimeout(400);
  await tab('bosses'); await page.waitForTimeout(400);
  const hb = await page.locator('.veilrow').count(); ok(hb > 0, `${name}: the Bosses tab hides bosses not yet reached (${hb})`); await shot('spoiler-bosses');
  await page.locator('.listhead input[type=search]').fill('malenia'); await page.waitForTimeout(300); ok(await page.locator('.veilrow').count() === 0 && !/Malenia/.test(await page.locator('.list').innerText()), `${name}: searching a hidden boss by name does not give it away`);
  await page.locator('.listhead input[type=search]').fill(''); await page.waitForTimeout(300);
  await page.locator('.veilrow').first().click(); await page.waitForTimeout(250); ok(await page.locator('.veilrow').count() === hb - 1, `${name}: tapping a hidden boss reveals it`);
  await tab('settings'); await page.locator('#sp .btn[data-v="0"]').click(); await page.waitForTimeout(150); await tab('bosses'); await page.waitForTimeout(300);
  ok(await page.locator('.veilrow').count() === 0, `${name}: switched off, everything is shown again`);

  // ---- the look belongs to the device: a save that carries other values (an old backup put back) does not change it ----
  await tab('settings'); await page.locator('#ts .btn[data-v="l"]').click(); await page.locator('#ol .btn[data-v="1"]').click(); await page.waitForTimeout(150);
  await page.evaluate(k => { const v = JSON.parse(localStorage.getItem(k)); v.text = 's'; v.oled = false; localStorage.setItem(k, JSON.stringify(v)); }, KEY);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'l+oled', `${name}: after a save with another text size and background was put in place, the look is unchanged`);
  await tab('settings'); await page.locator('#al .btn[data-v="1"]').click(); await page.locator('#al .btn[data-v="0"]').click(); await page.waitForTimeout(150);
  { const v = await saved(); ok(!('text' in v) && !('oled' in v), `${name}: and the save is written back without them`); }
  if (await page.locator('#chars [data-switch]').count()) { await Promise.all([page.waitForEvent('load'), page.locator('#chars [data-switch]').first().click()]); await page.waitForTimeout(400);
    ok(await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'l+oled', `${name}: switching character keeps the look`); }

  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`);
  fs.rmSync(file, { force: true }); fs.rmSync(allFile, { force: true });
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
