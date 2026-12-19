// Checks the Journey 2 plan: what a second journey still has to bring, worked out from the save.
// Needs the local server: node tools/serve.mjs
// Usage: node tools/test-journey2.mjs [baseUrl=http://localhost:8123/] [screenshotDir=shots]
// Steps and things are found by what they are (route.json, markers.json), never by a fixed number.
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';

const base = process.argv[2] || 'http://localhost:8123/', dir = process.argv[3] || 'shots', KEY = 'tarnished-route-v2';
fs.mkdirSync(dir, { recursive: true });
const route = JSON.parse(fs.readFileSync('app/data/route.json', 'utf8')), MK = JSON.parse(fs.readFileSync('app/data/markers.json', 'utf8')), L = MK.list;
const kind = i => MK.cats[L[i][3]].kind, drop = new Set(Object.values(MK.drops || {}).flat()), named = (t, cat) => L.findIndex(a => a[4] === t && (!cat || a[3] === cat));
const things = s => [...new Set([...s.m, ...s.n])].filter(i => kind(i) === 'g' && !drop.has(i) && MK.alias[i] == null);
const second = route.filter(s => s.journey === 2), altThings = [...new Set(second.flatMap(things))];
// remembrance rewards, grouped by their remembrance like the Roundtable checklist does
const groups = new Map(); for (const i of MK.hold) { if (!/remembrance/i.test(L[i][5])) continue; const k = L[i][5].split('Hold. ').at(-1).replace(/^MISSABLE /, '').replace(/:SOTE|\.$/g, ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
const rewards = [...groups.values()].flat().length;
const point = route.find(s => s.closes && !s.journey && s.closes.some(id => things(route.find(t => t.id === id)).length));
// of a closing stop, the things its warning names are lost; if it names none, all of them
const baseName = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
const lostOf = s => { const all = things(s), said = all.filter(i => (s.miss || '').toLowerCase().includes(baseName(L[i][4]).toLowerCase())); return said.length ? said : all.filter(i => L[i][3] !== 'Sites of Grace' && L[i][3] !== 'Maps'); };
const closing = point.closes.map(id => route.find(t => t.id === id)), closedThings = [...new Set(closing.flatMap(lostOf))];
const nepheli = named('Nepheli Loux Puppet'), dung = named('Dung Eater Puppet');
// the first journey's side of each choice (the pairs the app lists in J2ALT, from tools/journey.cjs)
const partners = [dung, named('Rotten Winged Sword Insignia'), named('Shard of Alexander'), named('Ash of War: Swift Slash'), named('Fire Knight Queelign', 'Spirit Ashes'), named('Swordhand of Night Jolan', 'Spirit Ashes'), named('Flowerstone Gavel'), named("Bayle's Flame Lightning")];

const browser = await chromium.launch();
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

for (const [name, w, h] of [['phone', 412, 915], ['tablet', 1180, 820]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  const shot = n => page.screenshot({ path: path.join(dir, `j2-${name}-${n}.png`) });
  const saved = () => page.evaluate(k => localStorage.getItem(k), KEY);
  // a save written by number (no gotV), as the app reads older saves
  const load = async (st, got) => { await page.goto(base, { waitUntil: 'networkidle' }); await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify({ st, got: Object.fromEntries(got.map(i => [i, 1])), skip: {}, chk: {}, hist: Object.keys(st), startGiven: 1, routeV: route.length, tab: 'route' })]); await page.reload({ waitUntil: 'networkidle' }); };
  const openPlan = async () => { await page.locator('#browse').click(); await page.locator('#atlas [data-plan]').click(); await page.waitForTimeout(400); };
  const figs = () => page.locator('.j2figs b').allInnerTexts().then(l => l.map(t => parseInt(t)));
  const sec = async n => (await page.locator('.over.sec.qh').allInnerTexts()).find(t => new RegExp(n, 'i').test(t)) || '';

  // ---- a fresh save ----
  await load({}, []);
  await page.locator('#browse').click();
  ok(await page.locator('#atlas [data-plan]').count() === 1, `${name}: Jump to offers the Journey 2 plan`);
  await page.locator('#atlas [data-plan]').click(); await page.waitForTimeout(400);
  ok(await page.locator('.listhead h1').innerText() === 'Journey 2 plan', `${name}: the plan opens`);
  let f = await figs(); ok(f.length === 3 && f[0] === 1, `${name}: three figures; the walkthrough stands at step 1 (${f.join(' / ')})`);
  ok(parseInt((await sec('Alternate rewards')).split('\n').at(-1)) === altThings.length, `${name}: fresh save: every thing of the ${second.length} second-journey stops is listed (${altThings.length})`);
  const fresh = await page.locator('.list').innerText();
  ok(new RegExp(`${rewards} of 51 not taken`).test(fresh) && /10 of 10 duplications are still free/.test(fresh), `${name}: fresh save: all ${rewards} remembrance rewards open, ten duplications free`);
  ok(new RegExp(`${groups.size + 10} more fit into this journey and ${rewards - groups.size - 10} wait for Journey 2`).test(fresh), `${name}: one reward per boss plus ten duplications fit; ${rewards - groups.size - 10} wait`);
  ok(f[2] === altThings.length + rewards - groups.size - 10, `${name}: "need another journey" = alternate rewards + waiting remembrance rewards (${f[2]})`);
  ok(!/closed/i.test(await page.locator('.j2figs').innerText()), `${name}: nothing is closed on a fresh save`);
  const mb = await page.locator('#map').boundingBox(), pb = await page.locator('#pane').boundingBox();
  ok(w > 700 || pb.y >= mb.y + mb.height - 1, `${name}: the plan sits below the map and covers none of it`);
  await shot('fresh');
  // a chapter of missing things opens on demand; a row leads to its step
  const ch = page.locator('.j2ch').first(); await ch.locator('summary').click(); await page.waitForTimeout(200);
  ok(await ch.locator('.j2row').count() > 0, `${name}: a chapter unfolds its missing things (${await ch.locator('.j2row').count()})`);
  await shot('missing');
  const before = await saved();
  await ch.locator('.j2main').first().click(); await page.waitForTimeout(300);
  const target = await ch.locator('.j2go').first().getAttribute('data-j2go');
  await ch.locator('.j2go').first().click(); await page.waitForTimeout(500);
  ok(await page.locator('.title').innerText() === route[+target].title, `${name}: "Step n" opens that step (${route[+target].title})`);
  const strip = s => { const o = JSON.parse(s); return JSON.stringify([o.st, o.got, o.skip, o.chk, o.hist]); };
  ok(strip(await saved()) === strip(before), `${name}: looking at the plan and following a row changes no tick and no step`);

  // ---- the other branch was taken: its counterpart is what the second journey owes ----
  await load({}, [nepheli]); await openPlan();
  let rows = await page.locator('.j2row').allInnerTexts();
  ok(rows.some(t => /^Dung Eater Puppet/.test(t) && /Swapped/.test(t)) && !rows.some(t => /^Nepheli Loux Puppet/.test(t)), `${name}: with the Nepheli puppet ticked and the Dung Eater puppet not, the Dung Eater puppet is listed instead`);
  ok(parseInt((await sec('Alternate rewards')).split('\n').at(-1)) === altThings.length, `${name}: the count stays ${altThings.length}: one swapped, none lost`);
  await shot('swapped');
  await load({}, [nepheli, dung]); await openPlan(); rows = await page.locator('.j2row').allInnerTexts();
  ok(!rows.some(t => /^(Dung Eater|Nepheli Loux) Puppet/.test(t)) && parseInt((await sec('Alternate rewards')).split('\n').at(-1)) === altThings.length - 1, `${name}: holding both puppets, neither is asked for`);

  // ---- past a point of no return with its stops still open ----
  await load({ [point.id]: 'd' }, []); await openPlan();
  f = await figs(); const figText = await page.locator('.j2figs').innerText();
  ok(new RegExp(closedThings.length + ' closed').test(figText), `${name}: past "${point.title}" the ${closedThings.length} things of its ${closing.length} stops count as closed`);
  ok(f[2] === altThings.length + rewards - groups.size - 10 + closedThings.length, `${name}: they are added to what needs another journey (${f[2]})`);
  const cc = page.locator('.j2ch', { hasText: 'closed' }).first(); await cc.locator('summary').click(); await page.waitForTimeout(200);
  ok((await cc.locator('.j2row').allInnerTexts()).some(t => /Closed this journey/.test(t) && t.includes('closed at ' + point.title)), `${name}: the row says where it closed`);
  await cc.scrollIntoViewIfNeeded(); await shot('closed');

  // ---- remembrance rewards ticked ----
  const two = [...groups.values()].find(g => g.length >= 2);            // both rewards of one boss: one duplication spent
  await load({}, two.slice(0, 2)); await openPlan(); let text = await page.locator('.list').innerText();
  ok(new RegExp(`${rewards - 2} of 51 not taken`).test(text) && /9 of 10 duplications are still free/.test(text), `${name}: two rewards of one remembrance ticked: ${rewards - 2} open, nine duplications free`);
  ok(!text.includes(L[two[0]][4] + '\n') || !(await page.locator('.j2row').allInnerTexts()).some(t => t.startsWith(L[two[0]][4])), `${name}: a taken reward is no longer listed`);
  await page.locator('.j2grp').first().scrollIntoViewIfNeeded(); await shot('remembrances');
  await load({}, [...groups.values()].flat()); await openPlan(); text = await page.locator('.list').innerText();
  ok(/All 51 remembrance rewards are taken/.test(text), `${name}: with every reward ticked the section says so`);
  // every second-journey thing ticked but none of the first journey's: the first journey's choices are owed instead
  await load({}, altThings); await openPlan();
  ok((await page.locator('.j2row').allInnerTexts()).filter(t => /Swapped/.test(t)).length === partners.length, `${name}: every alternate ticked, no counterpart: the ${partners.length} counterparts are listed as swapped`);
  await load({}, [...altThings, ...partners]); await openPlan(); text = await page.locator('.list').innerText();
  ok(/You hold every alternate reward/.test(text), `${name}: with both sides of every choice ticked the section says so`);

  // ---- from the last steps of the first journey ----
  const end = route.findIndex(s => /^(Endings|New Game Plus Preparation)$/.test(s.region));
  await page.goto(base + '?step=' + (end + 1), { waitUntil: 'networkidle' });
  if (await page.locator('.title').innerText() !== route[end].title) { await page.locator('#browse').click(); await page.locator('#atlas input').fill(String(end + 1)); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(800); }
  ok(await page.locator('#j2plan').count() === 1, `${name}: the step "${route[end].title}" (${route[end].region}) links to the plan`);
  await page.locator('#j2plan').click(); await page.waitForTimeout(300);
  ok(await page.locator('.listhead h1').innerText() === 'Journey 2 plan', `${name}: and opens it`);
  await page.locator('.back').click(); await page.waitForTimeout(300);
  ok(await page.locator('.title').innerText() === route[end].title, `${name}: Back returns to the step`);

  ok(errors.length === 0, `${name}: no page errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
