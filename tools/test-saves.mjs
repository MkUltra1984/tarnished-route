// Checks that nothing a device holds can stop the app or be lost quietly: unreadable saves and character lists,
// an unreadable character or backup, two windows on one device, a restore of an all-characters file, a note typed
// just before the app is put away, and the one-time notice for a save of the earlier version.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-saves.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
const CHARS = 'tarnished-route-chars', CKEY = 'tarnished-route-char:', AKEY = 'tarnished-route-auto:', RESCUE = 'tarnished-route-rescue', UNDO = 'tarnished-route-before-restore';
fs.mkdirSync(dir, { recursive: true });
const ROUTE = JSON.parse(fs.readFileSync(new URL('../app/data/route.json', import.meta.url), 'utf8'));
const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const good = n => ({ st: Object.fromEntries(ROUTE.slice(0, n).map(s => [s.id, 'd'])), got: {}, skip: {}, chk: {}, marks: {}, hist: ROUTE.slice(0, n).map(s => s.id), gotV: 3, startGiven: 1, routeV: ROUTE.length, profile: 'comp', cursor: ROUTE[n].id, tab: 'route' });

for (const [name, w, h] of [['phone', 412, 915], ['desktop', 1366, 850]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: name === 'phone' });
  const page = await ctx.newPage(); const errors = [];
  const watch = (p, tag) => { p.on('pageerror', e => errors.push(tag + e.message)); p.on('dialog', d => d.accept()); };
  watch(page, '');
  const shot = n => page.screenshot({ path: path.join(dir, `saves-${name}-${n}.png`) });
  const ls = (k, p = page) => p.evaluate(k => localStorage.getItem(k), k);
  const set = (o, p = page) => p.evaluate(o => { localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); }, o);
  const open = async (p = page) => { await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(350); };
  const alive = (p = page) => p.locator('#pane h1').first().isVisible().catch(() => false);
  const notices = (p = page) => p.locator('#notices .notice').allInnerTexts();
  const tab = async (t, p = page) => { await p.locator(`.tab[data-t="${t}"]`).click(); await p.waitForTimeout(250); };
  const names = (p = page) => p.locator('#chars .char .cmain b').allInnerTexts();
  await page.goto(base, { waitUntil: 'networkidle' });

  // ---- an unreadable save never stops the app, and is set aside ----
  for (const [what, raw, told] of [['text that is not a save', 'not json at all', true], ['a save cut off half way', JSON.stringify(good(30)).slice(0, 400), true], ['the word null', 'null', true], ['a list', '[1,2]', true], ['a number', '5', true],
    ['"st" that is null', '{"st":null,"got":{"x":1}}', false], ['"hist" that is an object', '{"hist":{},"st":{}}', false], ['"pins" and "notes" of the wrong kind', '{"pins":"x","notes":[],"st":{},"hist":[]}', false]]) {
    const n0 = errors.length; await set({ [KEY]: raw }); await open();
    const r = JSON.parse(await ls(RESCUE) || '[]'), note = (await notices()).join(' ');
    ok(await alive() && errors.length === n0 && r.some(x => x.raw === raw) && (!told || /could not be read/.test(note) && /not deleted/.test(note)), `${name}: ${what} under the save: the app opens${told ? ', says so' : ''}, and the damaged text is kept aside`);
    if (what === 'text that is not a save') { await shot('corrupt-save'); await page.locator('#notices .notice button').last().click(); ok((await notices()).length === 0, `${name}: the notice goes away with OK`); }
  }
  // ---- an unreadable list of characters ----
  for (const [what, raw] of [['an entry that is null', '{"active":"c1","list":[null]}'], ['an entry that is only a name', '{"active":"c1","list":["c1"]}'], ['text that is not a list', 'garbage']]) {
    const n0 = errors.length; await set({ [KEY]: JSON.stringify(good(12)), [CHARS]: raw, [CKEY + 'k9']: JSON.stringify(good(40)) }); await open();
    const r = JSON.parse(await ls(RESCUE) || '[]');
    ok(await alive() && errors.length === n0 && r.some(x => x.raw === raw) && /step 13 of/i.test(await page.locator('.over.gold').innerText()), `${name}: a character list with ${what}: the app opens on the save that is there, the list is kept aside`);
    await tab('settings'); const l = await names();
    ok(l.length === 2 && l.includes('Recovered character'), `${name}: … and the character that was parked is listed again (${l.join(', ')})`); await tab('route');
  }
  // ---- a character whose parked save cannot be read; a backup that cannot be read ----
  { const g = JSON.stringify(good(12)), autos = [{ day: '2026-01-01', t: 1767225600000, why: '', data: 'garbage' }, { day: '2026-01-02', t: 1767312000000, why: '', data: JSON.stringify(good(5)) }];
    await set({ [KEY]: g, [CHARS]: JSON.stringify({ active: 'c1', list: [{ id: 'c1', name: 'Alpha' }, { id: 'c2', name: 'Broken' }] }), [CKEY + 'c2']: '{"st":', [AKEY + 'c1']: JSON.stringify(autos) }); await open();
    await tab('settings'); const n0 = errors.length;
    const kept = JSON.parse(await ls(AKEY + 'c1')); ok(await page.locator('#autos [data-auto]').count() === kept.length - 1 && kept.some(x => x.data === 'garbage'), `${name}: a backup that cannot be read is not offered, and not deleted either`);
    await page.locator('[data-switch="c2"]').click(); await page.waitForTimeout(500);
    const note = (await notices()).join(' ');
    ok(/damaged/.test(note) && JSON.parse(await ls(CHARS)).active === 'c1' && await ls(CKEY + 'c2') === '{"st":' && await alive() && errors.length === n0, `${name}: switching to a character whose save is damaged is refused with a message; nothing changes`);
    await shot('damaged-character'); await open(); await tab('route'); ok(await alive() && /step 13 of/i.test(await page.locator('.over.gold').innerText()), `${name}: … and a reload still opens the character that works`); }

  // ---- two windows ----
  { await set({ [KEY]: JSON.stringify(good(12)) }); await open();
    const two = await ctx.newPage(); watch(two, 'second window: '); await two.goto(base, { waitUntil: 'networkidle' }); await two.waitForTimeout(300);
    await tab('settings'); await page.locator('#cadd').click(); await page.locator('#nname').fill('Second'); await page.locator('#ncreate').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(500);
    const idx = JSON.parse(await ls(CHARS)), saveB = await ls(KEY), parkedA = await ls(CKEY + 'c1');
    ok(idx.list.length === 2 && idx.active !== 'c1', `${name}: window 1 created a second character and plays it`);
    // window 2 still shows the first character: a tick there must not write
    await two.locator('#pane .done').click().catch(() => {}); await two.waitForTimeout(400);
    const idx2 = JSON.parse(await ls(CHARS));
    ok(idx2.list.length === 2 && idx2.active === idx.active && await ls(KEY) === saveB && await ls(CKEY + 'c1') === parkedA, `${name}: a tap in the stale window 2 writes nothing: both characters and both saves are as they were`);
    ok(await two.locator('#notices .notice.stale').count() === 1, `${name}: window 2 says the character changed in another window`); await two.screenshot({ path: path.join(dir, `saves-${name}-stale.png`) });
    await two.locator('#notices .notice.stale button').click(); await two.waitForLoadState('networkidle'); await two.waitForTimeout(500);
    ok(/step 1 of/i.test(await two.locator('.over.gold').innerText()) && await two.locator('#notices .notice.stale').count() === 0, `${name}: its Reload button puts window 2 on the character now played`);
    // the same character in both windows: the one that did not make the change stops writing
    await two.locator('#pane .done').click(); await two.waitForTimeout(500); const after = await ls(KEY);
    ok(after !== saveB && await page.locator('#notices .notice.stale').count() === 1, `${name}: a step done in window 2 is saved, and window 1 is told it is out of date`);
    await tab('route'); await page.locator('#pane .done').click().catch(() => {}); await page.waitForTimeout(300); ok(await ls(KEY) === after, `${name}: window 1 does not write over it`);
    await two.close(); }

  // ---- restoring a file with every character ----
  { await set({ [KEY]: JSON.stringify(good(12)), [CHARS]: JSON.stringify({ active: 'c1', list: [{ id: 'c1', name: 'Mine' }, { id: 'c2', name: 'Other' }] }), [CKEY + 'c1']: JSON.stringify(good(12)), [CKEY + 'c2']: JSON.stringify(good(3)), [AKEY + 'c2']: '[]', [AKEY + 'zz']: '[]' }); await open();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-saves-')), bad = path.join(tmp, 'bad.json'), mixed = path.join(tmp, 'mixed.json');
    fs.writeFileSync(bad, JSON.stringify({ app: KEY + '-all', chars: { active: 'x', list: [{ id: 'x' }, { id: 'y', name: 'No save' }] }, saves: { x: good(3) } }));
    fs.writeFileSync(mixed, JSON.stringify({ app: KEY + '-all', chars: { active: 'a1', list: [{ id: 'a1', name: 'Alpha' }, { id: 'b1' }, { id: 'n1', name: 'No save' }, { id: 'q1', name: 'Not a save' }] }, saves: { a1: good(20), b1: good(3), q1: 'text' } }));
    await tab('settings'); await page.setInputFiles('#file', bad); await page.waitForTimeout(500);
    ok(/Could not restore/.test(await page.locator('#notice').innerText()) && (await names()).join() === 'Mine,Other' && await ls(AKEY + 'zz') === '[]', `${name}: a file whose entries have no name or no save is refused; characters and backups stay`);
    await page.setInputFiles('#file', mixed); await page.waitForLoadState('networkidle'); await page.waitForTimeout(700);
    const note = (await notices()).join(' '); await shot('restore-all');
    ok(/1 character was restored/.test(note) && /3 entries/.test(note), `${name}: a file with one good and three bad entries restores the good one and says three were left out (${note.slice(0, 90)})`);
    await page.locator('#notices .notice button').last().click(); await tab('settings');
    ok((await names()).join() === 'Alpha' && !(await names()).includes('undefined') && /step 21 of/i.test((await tab('route'), await page.locator('.over.gold').innerText())), `${name}: only "Alpha" is listed, at its own step`);
    const undo = JSON.parse(await ls(UNDO) || 'null');
    ok(undo && undo.chars.list.map(c => c.name).join() === 'Mine,Other' && undo.saves.c1 && undo.saves.c2, `${name}: the characters from before were kept as a safety copy first`);
    ok(await ls(AKEY + 'zz') === null && await ls(AKEY + 'c2') === null && await ls(CKEY + 'c2') === null, `${name}: backups and saves of characters that are gone were cleared after the restore`);
    await tab('settings'); await page.locator('#cback').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(700);
    await page.locator('#notices .notice button').last().click().catch(() => {}); await tab('settings');
    ok((await names()).join() === 'Mine,Other', `${name}: "Bring back the characters from before the last restore" brings them back`); await tab('route');
    fs.rmSync(tmp, { recursive: true, force: true }); }

  // ---- a note typed just before the app is put away ----
  { await set({ [KEY]: JSON.stringify(good(12)) }); await open();
    await page.locator('#noted summary').click(); await page.locator('#note').type('typed and gone', { delay: 5 });
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    ok(Object.values(JSON.parse(await ls(KEY)).notes || {}).includes('typed and gone'), `${name}: a note is written the moment the page is hidden, not 400 ms later`); }

  // ---- a save of the earlier version: told once that the route was reordered ----
  { const old = good(60); delete old.profile; old.routeV = 1565; for (let k = 20; k < 26; k++) delete old.st[ROUTE[k].id]; for (let k = 0; k < 40; k++) old.st['old:gone-' + k] = 'd'; old.cursor = 'old:gone-5';
    await set({ [KEY]: JSON.stringify(old) }); await open();
    const note = (await page.locator('#notices .notice.upnote').allInnerTexts()).join(' '); await shot('upgrade-notice');
    ok(/new order/.test(note) && /kept/.test(note) && /stops? before this point/.test(note), `${name}: a save of the earlier version gets the notice (${note.replace(/\s+/g, ' ').slice(0, 120)})`);
    await page.locator('#notices .notice.upnote button').first().click(); await page.waitForTimeout(400);
    ok(await page.locator('dialog[open] [data-mode="Unfinished"][aria-pressed="true"]').count() === 1 && await page.locator('#results .result').count() > 0, `${name}: its button opens Jump to > Unfinished`);
    await page.keyboard.press('Escape'); await open();
    ok(await page.locator('#notices .notice').count() === 0, `${name}: the notice shows once`);
    const same = good(60); delete same.profile; await set({ [KEY]: JSON.stringify(same) }); await open();
    ok(await page.locator('#notices .notice').count() === 0, `${name}: a save that needed no refitting gets no notice`); }

  // ---- text size and background move from the save to the device, once ----
  { const old = good(20); old.text = 'l'; old.oled = true; await set({ [KEY]: JSON.stringify(old) }); await open();
    const lk = JSON.parse(await ls('tarnished-route-look') || 'null');
    ok(lk && lk.text === 'l' && lk.oled === true && await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'l+oled', `${name}: a save that carried large text and the black background hands them to the device`);
    await tab('settings'); await page.locator('#al .btn[data-v="1"]').click(); await page.locator('#al .btn[data-v="0"]').click(); await page.waitForTimeout(150);
    const s2 = JSON.parse(await ls(KEY)); ok(!('text' in s2) && !('oled' in s2) && Object.keys(s2.st).length === 20, `${name}: the save is written back without them, its steps intact`);
    await page.evaluate(() => localStorage.setItem('tarnished-route-look', 'not json')); await open();
    ok(await alive() && await page.evaluate(() => document.documentElement.dataset.text + (document.documentElement.classList.contains('oled') ? '+oled' : '')) === 'm', `${name}: an unreadable look setting falls back to normal text, the app opens`); }

  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 4).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
