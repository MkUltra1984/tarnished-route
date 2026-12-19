// What the saved wiki pages carry besides the walkthrough itself, and how the builders take it out again.
// Used by tools/build-route.mjs (while the wiki text is read) and tools/build-journey.mjs (on everything written),
// and checked by tools/validate-route.mjs, so the three agree on what counts as debris.

// a paragraph that is only page furniture: nothing of it is shown
export const FURNITURE = [
  /^\(?\s*other maps go here\s*\)?\.?$/i,
  /^Elden Ring Main Quest Guide\s*-.*Points of Interest$/i,
  /^\d{1,3}\s*(?:[-–]\s*\d{1,3}|\+)$/,                      // a legacy dungeon infobox: recommended levels
  /^[^.!?]{3,}(?:\s◆\s[^.!?◆]+)+$/,                          // ... and its list of bosses
];
// page furniture inside a paragraph: links to the wiki's own speed-run section, its videos and its interactive map
const INSIDE = [
  /Use our [^.]{0,80}\bMap and Walkthrough Videos[^.]*\.\s*/gi,
  /(?:If you prefer to do a quick sweep,?\s*)?(?:click here\s*)?to go to the Speedrun Walkthrough\.\s*/gi,
  /Full Speed Run Walkthrough for this legacy dungeon will be available soon!\s*/gi,
  /,?\s*\[{2,}[^\[\]]*\]{2,}/g,                                 // wiki markup that came through as text: [[[Map|See Map]]]
];
// a link to the interactive map that came through as words: "... Site of Grace See Elden Ring Map.", "Elden Ring Map here.",
// "Elden Ring Map: Altus Plateau Starting Point." A sentence that speaks of the map ("check our Interactive Elden Ring Map") stays.
const NOTLINK = '(?<!\\b(?:[Oo]ur|[Tt]he|[Oo]n|[Aa]n|[Ii]nteractive|[Ii]n|[Tt]his)\\s)';
const MAPLINK = [
  /[^.!?]*\bfound here:\s*Elden Ring Map\b\.?/g,
  /\(?\bSee (?:it |the location )?(?:on |in )?(?:the )?(?:SOTE )?(?:Elden Ring )?(?:Shadow of the Erdtree )?Map\b\)?/g,
  /\(?\s*\bElden Ring Map: [^()]{0,60}?[Ss]tarting [Pp]oint\)?/g,
  new RegExp(NOTLINK + 'Elden Ring Map [Hh]ere\\b', 'g'),
  new RegExp(NOTLINK + 'Elden Ring Map\\b(?! (?:Fragment|Coordinates|Link|[Hh]ere|so that|to\\b)|:)', 'g'),
];
// "Bernahl , Location 1 ." -> "Bernahl, Location 1."
export const spaces = t => t.replace(/[ \t]+([,.;:!?])(?=\s|$|[)"'’”\]])/g, '$1').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s{2,}/g, ' ').trim();
export function scrub(t) {
  if (typeof t !== 'string' || t.startsWith('## ')) return t;
  let s = t.trim();
  if (FURNITURE.some(re => re.test(s))) return '';
  for (const re of INSIDE) s = s.replace(re, ' ');
  // the heading over an expansion area's list of things to do carries the page's name in front: "Elden Ring Shadow of the Erdtree - Path to Castle Ensis"
  if (s.length < 130 && !/[.!?]\s/.test(s)) s = s.replace(/^Elden Ring Shadow of the Erdtree\s+(?:-\s+)?(?=\S)/, '');
  s = s.replace(/([.!?])\s+\.(?=\s|$)/g, '$1');
  for (const re of MAPLINK) s = s.replace(re, '\u0002');
  if (s.includes('\u0002')) {
    s = s.replace(/\(\s*\u0002\s*\)/g, '\u0002');
    // the link is gone; the sentence around it keeps exactly one of the marks that stood on either side
    s = s.replace(/\s*\u0002(?:\s*\u0002)*\s*/g, '\u0002').replace(/^\u0002[.!?:,]?\s*/, '').replace(/([.!?])\u0002[.!?]?(?=\s|$)/g, '$1').replace(/([.!?])\u0002,\s*/g, ', ').replace(/\u0002(?=[.,;:!?)])/g, '').replace(/^\u0002/, '').replace(/\u0002$/, '.').replace(/\u0002/g, ' ');
    s = s.replace(/\(\s*\)/g, '').replace(/\.\s*\.(?!\.)/g, '.').replace(/,\s*\./g, '.');
  }
  s = spaces(s);
  return /[a-z0-9]/i.test(s) ? s : '';
}
// a list of paragraphs: debris out, and no heading left standing over nothing
export function scrubList(list) {
  const out = (list || []).map(scrub).filter(Boolean);
  return out.filter((p, i) => !(p.startsWith('## ') && (out[i + 1] || '## ').startsWith('## ')));
}
// sentences of a text. An abbreviation ("e.g.", "Mt.", "St.") does not end one, and nothing is ever dropped.
const ABBR = /\b(e\.g|i\.e|etc|vs|Mt|St|No|Lv|approx)\.(?=\s)/gi;
export function sentences(t) {
  const held = (t || '').replace(ABBR, (m, a) => a.replace(/\./g, '\u0001') + '\u0001');
  return held.split(/(?<=[.!?]["')\]]?)\s+(?=["'(\[]?[A-Z0-9])/).map(x => x.replace(/\u0001/g, '.').trim()).filter(Boolean);
}
// a thing's plain name, as a walkthrough paragraph would say it: without " - Stormveil Castle", "(First Location)", "[2]"
export const plainName = t => t.replace(/\s+-\s+.*$/, '').replace(/\s*[(\[][^)\]]*[)\]]\s*$/, '').toLowerCase();
export const paraKey = p => p.toLowerCase().replace(/[^a-z0-9]/g, '');
// what the validator looks for in a finished route (each must find nothing)
export const CHECKS = {
  furniture: p => FURNITURE.some(re => re.test(p.trim())) || /Speedrun Walkthrough|Speed Run Walkthrough for this|Map and Walkthrough Videos|other maps go here/i.test(p) || MAPLINK.some(re => (re.lastIndex = 0, re.test(p))),
  cut: p => /^[a-z]{1,2}\.\s/.test(p) || /^[a-z]\)/.test(p),             // starts in the middle of an abbreviation: "g. by activating ..."
  spaces: p => /[^\s.] [,;!?](?=\s|$)|[a-z0-9)] \.(?=\s|$)/i.test(p),
};
