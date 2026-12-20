// Which headings of the wiki's walkthrough are not places.
//
// A stop of the route is cut from a section of the walkthrough, and the section's heading used to stand under the
// stop's title (and, where the builder found nothing better, as the title). Many headings are not places: they say
// what the section does ("Exploring Altus Plateau", "Completing the rest of the Dungeon", "How to get to Volcano
// Manor", "Taking a Detour for Items") or whom it is about ("Boss: Night's Cavalry", "Talk to Thops"). A stop at
// the Ravine-Veiled Village then read "Exploring Altus Plateau". tools/build-journey.mjs replaces such a heading by
// the place the stop is at (or leaves the chapter alone); tools/validate-route.mjs fails when one is left.
//
// The patterns were read off the headings that are actually in the two saved walkthroughs (463 different ones).

// what a section does, not where it is
const DOING = /^(exploring|explore|complet(e|ing)|clear(ing)?\b|liberate|how to|where to|first steps|travel(l?ing)? to|return(ing)? to|continuing|going through|heading|getting to|navigating|crossing|descending|obtaining|finding|find |gain access|seek |investigate|facing|fight(ing)? |dealing with|taking a|after |beyond |into |to |path to|other points of interest|more |tutorial\b|a familiar feeling)/i;
const ABOUT = /(walkthrough|main quest|points of interest|\bquests?\b|\bexploration\b|more items|more loot|\bdetour\b|\bpart \d|boss fight|side boss|finishing up|: |!|in distress|important items|invisible scarab|\bsection\b|\bfestival\b|\bfollowers\b|\btrap\b|woman in the red hood|the student of|the banished knight|the howling wolf|ansbach and freyja)/i;
// whom a section is about
const WHOM = /^(boss|mini-?boss|invader|greater enemy|optional field boss|talk to|meet|meeting)\b/i;

export const doingHeading = h => !WHOM.test(h.trim()) && (DOING.test(h.trim()) || ABOUT.test(h));
export const whomHeading = h => WHOM.test(h.trim());
// a heading that is the name of a boss or a person of the map ("Scadutree Avatar", "Malenia, Blade of Miquella") and of no place
export function headingKinds(MK) {
  const L = MK.list, flat = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ''), base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
  const people = new Set(), places = new Set();
  L.forEach(a => { const n = flat(base(a[4])); if (n.length < 8) return; if (['Bosses', 'NPCs', 'NPC Invaders'].includes(a[3])) people.add(n); if (['Locations', 'Sites of Grace'].includes(a[3])) places.add(n); });
  const person = h => { const n = flat(h.replace(/^the\s+/i, '')); return !places.has(n) && !places.has(flat(h)) && (people.has(n) || [...people].some(p => p.startsWith(n) && n.length > 9)); };
  return { doing: doingHeading, whom: h => whomHeading(h) || person(h), notAPlace: h => doingHeading(h) || whomHeading(h) || person(h) };
}

// Is the heading (or title part) the place the stop is at? `far` says it names a place of the map the stop is not at:
// more than twice a stop's reach from its pin while another named location lies within reach, or more than 600 px
// away at all (the wiki uses one heading for stretches that end somewhere else: "Ainsel River Main" runs on into
// Deeproot Depths). A heading that is the stop's chapter is never far: a large place is more than its pin.
export function headingJudge(MK, radius) {
  const L = MK.list, K = headingKinds(MK), flat = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ''), base = t => t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').trim();
  const PLACE = L.flatMap((a, i) => ['Locations', 'Sites of Grace'].includes(a[3]) && !/Duplication Coffin/.test(a[4]) && flat(base(a[4])).length > 7 ? [i] : []), LOCN = PLACE.filter(i => L[i][3] === 'Locations');
  const d = (i, s) => MK.maps[L[i][0]] === s.map ? 8192 * Math.hypot(L[i][1] - s.x, L[i][2] - s.y) : Infinity;
  const named = (h, s) => { const n = flat(h); return PLACE.filter(i => n.includes(flat(base(L[i][4])))).sort((a, b) => d(a, s) - d(b, s))[0]; };
  const nearest = (h, s) => { const n = flat(h); return LOCN.filter(i => d(i, s) <= radius && !n.includes(flat(base(L[i][4])))).sort((a, b) => d(a, s) - d(b, s))[0]; };
  const chapter = s => s.region.split(' · meeting')[0];
  const far = (h, s) => { if (flat(chapter(s)).includes(flat(h)) || flat(h).includes(flat(chapter(s)))) return false; const p = named(h, s); if (p == null) return false; const x = d(p, s); return x > 600 || x > 2 * radius && nearest(h, s) != null; };
  const NAMES = new Set(PLACE.map(i => flat(base(L[i][4])))), isPlace = t => NAMES.has(flat(t));
  return { ...K, far, named, nearest, isPlace, d, base, flat, chapter };
}
