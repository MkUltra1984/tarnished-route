// Saves the wiki pages that close the gaps earlier builds left "because the saved sources do not say":
// who is where (Roundtable people), which fights the ending needs, what the alternate quest rewards are,
// how a few materials are spelled and filed. raw/gaps/<slug>.html (cache; a page is never fetched twice;
// <slug>.missing = the wiki has no page under that name).
// Usage: node tools/fetch-gaps.mjs [more page names]     (polite: one page per 900 ms)
import fs from 'node:fs';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
export const PAGES = ['Sir Gideon Ofnir, the All-Knowing', 'Melina', 'Smithing Master Hewg', 'Ensha of the Royal Remains', 'D, Hunter of the Dead', "D, Beholder of Death", 'Endings',
  'Remembrance Duplication', 'Flowerstone Gavel', "Millicent's Prosthesis", 'Mending Rune of the Fell Curse', 'Ancient Dragon Florissax', 'Root Resin', 'Glintslab Firefly', 'Giantslab Firefly',
  'Ghostflame Bloom', 'Ghosflame Bloom', 'Immunized Meat', 'Immunizing Cured Meat', 'Sharp Gravel Stone', 'Gravel Stone', 'Fia', 'Enia', 'Finger Reader Enia', 'Roderika', 'Twin Maiden Husks', 'Remembrance Duplication Coffin'];
export const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (process.argv[1] && process.argv[1].endsWith('fetch-gaps.mjs')) { fs.mkdirSync('raw/gaps', { recursive: true });
  for (const name of [...PAGES, ...process.argv.slice(2)]) { const f = `raw/gaps/${slug(name)}.html`, gone = `raw/gaps/${slug(name)}.missing`;
    if (fs.existsSync(f)) { console.log('have', name); continue; } if (fs.existsSync(gone)) { console.log('no page', name); continue; }
    const r = await fetch('https://eldenring.wiki.fextralife.com/' + encodeURIComponent(name).replace(/%20/g, '+'), { headers: { 'User-Agent': UA } });
    if (r.status === 404) { fs.writeFileSync(gone, ''); console.log('no page', name); } else if (!r.ok) console.log('FAILED', name, r.status); else { fs.writeFileSync(f, await r.text()); console.log('saved', name); }
    await sleep(900); } }
