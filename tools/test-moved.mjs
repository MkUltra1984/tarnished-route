// A note, bookmark and "later" flag kept under a stop id of an earlier release follow the stop that took its place.
// Needs the local server. Usage: node tools/test-moved.mjs [baseUrl=http://localhost:8123/]
import { chromium } from 'playwright'; import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8123/', KEY = 'tarnished-route-v2';
const read = f => JSON.parse(fs.readFileSync(new URL('../app/data/' + f, import.meta.url), 'utf8'));
const R = read('route.json'), MOVED = read('moved.json'), now = new Set(R.map(s => s.id));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
ok(Object.keys(MOVED).length > 0 && Object.values(MOVED).every(id => now.has(id)), `every moved stop points at a stop of the route (${Object.keys(MOVED).length})`);
ok(Object.keys(MOVED).every(id => !now.has(id)), 'no stop still on the route is listed as moved');
const olds = Object.keys(MOVED).filter(id => !R.some(s => (s.was || []).includes(id))).slice(0, 3);
ok(olds.length === 3, 'there are moved stops no "was" carries');
const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }), page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const save = { st: { [R[0].id]: 'd', [olds[2]]: 'd' }, got: {}, hist: [], profile: 'all', intro: 1, notes: { [olds[0]]: 'my old note', [MOVED[olds[0]]]: 'newer note' }, later: { [olds[1]]: 1 }, marks: { [olds[2]]: true } };
await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, [KEY, JSON.stringify(save)]);
await page.goto(base); await page.waitForSelector('.title'); await page.waitForTimeout(600);
const S = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
ok(S.notes[MOVED[olds[0]]] === 'newer note\nmy old note' && !S.notes[olds[0]], 'the note follows and is added to the note already there');
ok(S.later[MOVED[olds[1]]] === 1 && !S.later[olds[1]], 'the "later" flag follows');
ok(S.marks[MOVED[olds[2]]] === true && !S.marks[olds[2]], 'the bookmark follows');
ok(['d', 'l'].includes(S.st[MOVED[olds[2]]]) && !S.st[olds[2]], 'a stop you had been through that only changed its id stays walked (done, or left open while things are unticked)');
await page.reload(); await page.waitForSelector('.title');
const S2 = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
ok(S2.notes[MOVED[olds[0]]] === 'newer note\nmy old note', 'a second start does not add the note again');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await browser.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
