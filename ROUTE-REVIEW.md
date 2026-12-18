# Tarnished Route · review and release notes

## Using the route

Select **Jump to** to browse chapters, type a one-based step number, search for equipment, or show unfinished and bookmarked steps. The arrows browse without changing completion. Next records the current step and continues from there. Use the first unfinished link to return to earlier work. On desktop, use / for search and the arrow keys for browsing.

Select **Guides** for the Fextralife Game Progress Route, Walkthrough and individual Places pages. The reading view uses saved wiki extracts, with source links and matching route steps. Matches are text-based suggestions. The numbered checklist adapts the existing Redmaw data. The reading order and the checklist can differ, especially for optional areas and quest branches.

Select the map label to show a category, or return to the current step alone. Use **Collection** to filter by name, chapter, map, category or missing status. Tap the picture to toggle a tick and the name for details. A boss and its linked drops share progress. NPC sightings are references. Use Quests to record quest decisions. Optional farming and purchases have their own ticks and do not block route completion.

Settings can download and restore progress. Export before replacing a save. A private preview and GitHub Pages have separate browser storage. Existing ticks on the same origin use the old position keys even for corrected pins. The route can reopen previously visited steps that now have outstanding objectives. Older numerical URL positions refer to the revised ordering.

## Journey 1

- Keep Seluvis alive until the Dung Eater Puppet and Magic Scorpion Charm are secured. Help Nepheli and Sellen. In Elphael help Millicent for the needle and insignia.
- Finish Varré and the White Mask invasions before Mohg. The next stop after Mohg is the DLC. Finish the DLC before returning to Gideon and proceeding to the Haligtree.
- Help Hornsent for Swift Slash. Preserve Ansbach. Give Grace to Queelign and Jolán, combine Jolán and Anna, and leave the priestess awake. Exchange Bayle’s heart for Flame Lightning.
- Verify outstanding collection items before NG+. Use Collection → Roundtable Hold for the proposed 35 first-journey remembrance rewards and ten duplications. The plan assumes no previous duplications. A different choice is fine if you tick what you actually took.

## Journey 2 and beyond

The final eleven stops focus on conflicting rewards. They are reminders, not a second full walkthrough. Repeat mandatory access requirements and check the sixteen remaining remembrance exchanges, farm drops and purchases separately. Keep the app save when starting NG+. The reset button clears the collection.

Two cycles do not cover every possible goal. Three ending achievements require three endings without save restoration. Keeping separate copies of both Jolán ash forms plus the sword can require a third cycle. A route completion percentage measures visited and resolved steps, not a verified inventory of every possible item or variant.

## What the audit verifies

Run `npm test` from the repository root. It needs Node.js and no installed packages. The test checks the actual journey transformation used by the app, unique step IDs, every marker assignment, no missing source records, drop cycles, special route transitions and the early DLC regressions.

| Record type | Count |
| --- | ---: |
| Local assignments, including optional shops and farming | 5,618 |
| Map references outside the route, including 65 NPC sightings | 133 |
| Roundtable inventory, exchanges and rewards | 130 |
| Duplicate Sword of Milos location linked to one collection entry | 1 |
| Starting inventory | 13 |
| Total source records | 5,895 |

Every local assignment is on the step’s map and within 112 pixels of the anchor on the native 8,192-pixel map. This limit is a design choice. It does not model walls, altitude, quest state, interior floors or actual walking time. It does not validate the source coordinates themselves. Multi-area prose can still describe travel between stops. The collection counts records, which can include repeated items and individual pieces of a set. Full in-game completeness remains unverified.

Confirmed corrections include the Scorched Ruins fragment, Three-Path Cross, Back Gate fragment, Bonny Village, two swapped Tibia Mariners and two swapped Erdtree Avatars. The map-only NPC pass removes generated appearances from mandatory steps while retaining authored dialogue and merchant visits. The legacy generator still produces the base data. Recheck source IDs and marker indices in `app/journey.js` if rebuilding the database. Run `python3 tools/guides.py` to regenerate the reading library from the saved Fextralife sources.

## Browser verification

Chromium rendered all 1,531 step panels with no NPC tick controls. Tests covered chapter and number navigation, saved position, next and undo, bookmarks, the place reader, filtered collection and boss-linked armor, map layers, all six tabs and progress export/reset/import. Viewports ranged from 320 × 568 to 1280 × 800, including landscape phones. No game playthrough or physical Android installation was performed.

## Installation

The app directory is a static site. For a local test, run `python3 -m http.server 3000 --directory app` and visit http://localhost:3000. The existing GitHub Pages workflow publishes the app directory on a push to main. Apply the supplied Git patch to the original repository at revision 5cc98c67 with `git apply --check tarnished-route.patch` followed by `git apply tarnished-route.patch`. The full app archive includes the deployable directory and does not require the patch.
