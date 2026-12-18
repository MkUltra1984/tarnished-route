# Tarnished Route 2.0
## Development plan

The goal is a walkthrough that feels like following an experienced player through each area. The app should remember what you collected, warn you before a choice closes a route, and send you back only for rewards you still need.

### Included in the current build
- Jump by chapter, step number, boss or item. Browse without ticking earlier steps, bookmark a stop and resume later.
- Enter Shadow of the Erdtree after Mohg, return to Gideon after the DLC and finish Journey 1 before reviewing eleven alternate-reward stops.
- Browse Fextralife guides, search the collection, filter the map, track remembrance rewards and back up progress.
- Track authored conversations in the walkthrough and quest log. Incidental NPC sightings remain map references.

### What still needs work
The numbered route uses Redmaw’s order with corrections. The next version would use Fextralife’s exploration order as the starting point and verify acquisition conditions individually. The proposed features on the following pages are future work.

### Audit baseline
1,531 steps were rendered in Chromium. The data audit accounts for 5,895 source records, including 5,618 local assignments. Each local pin is on the same map and within 112 native map pixels of its step anchor. Those checks cannot establish walkability or prove that every obtainable item is represented.

> Start with Gravesite Plain. It tests duplicate item names, NPC conversations, vertical terrain, travel transitions and the first DLC fragment pickups in one compact area.

---

# A walkthrough built around places
## 01   Route structure and sources

### How the sources fit together
- Game Progress Route sets the broad sequence of regions. Preserve the player’s requested DLC transition immediately after Mohg, with Starscourge Radahn already defeated.
- Fextralife’s 100% Walkthrough supplies the order of exploration within each region. Area, subarea and dungeon pages supply detailed directions through individual rooms, shortcuts and exits.
- Redmaw’s completion sheets supply an independent inventory and missable-item checklist. Compare that inventory against the walkthrough and investigate every gap.
- Map data supplies coordinates. Check item pages for the actual acquisition method, quest state and seller or enemy before attaching an objective to a stop.

### Example chapter for Gravesite Plain
1. Arrive through the cocoon and activate the first grace.
2. Find the map stele and orient the player toward the next landmark.
3. Visit the Church of Consolation and identify the altar fragments.
4. Explore Scorched Ruins from the southern entrance through the rooftops, Blade of Mercy, the grace and the graveyard.
5. Visit the Western Nameless Mausoleum and record the boss rewards.
6. Reach Three-Path Cross and separate the cross, fragment, grace and NPC conversations.

### Rules for each stop
Use one coherent activity per step. Group nearby pickups in walking order. Keep renewable supplies optional. Identify the entrance, floor and exit. Mark warps and fast travel explicitly. A pickup behind a locked door belongs after the key, even if the pin is close.

> Regression test. The Scorched Ruins graveyard must point to the local pot-bearing enemy. The Back Gate fragment belongs in Shadow Keep, and the Moorth Ruins cross must stay out of Three-Path Cross.

---

# Completion and quest decisions
## 02   Profiles, dependencies and warnings

### Five completion profiles
- Story follows the required progression.
- Achievements includes the objectives needed for platinum.
- Completionist covers unique equipment, bosses, spells and questlines.
- Absolute 100% includes every obtainable item, armor variant, gesture and collectible. Show renewable supplies separately by default.
- Custom lets the player choose categories and change them without losing ticks.

### Quest tracking
Show the current stage, NPC location, next interaction, required items, boss dependencies, choices, rewards, deadlines and later-cycle alternatives. Synchronize progress when a walkthrough action uniquely identifies a quest stage. Ask the player to confirm ambiguous choices. Allow undo and retain the history of decisions.

### Missable-item protection
Check progress before handing Ranni the Fingerslayer Blade, reaching Altus, killing Rykard or Mohg, breaking Miquella’s charm, facing Messmer, burning the sealing tree, defeating Maliketh, choosing an ending and starting NG+. Label permanent losses, changed quest states and optional preparations separately.

### Example warning before Maliketh
If Bolt of Gransax and the Sanctified Whetblade are already ticked, show those as secured. If the Coded Sword, Black Bow and Lionel’s Set remain uncollected, offer a route to the three missing pickups. Let the player continue deliberately or return after cleanup.

> A change of profile must preserve inventory and history. Visiting an NPC pin must never finish a conversation or make a choice on the player’s behalf.

---

# A shorter second journey
## 03   Alternate rewards and repeat visits

The current build has a fixed branch plan. The proposed optimizer would calculate a personal return route from actual inventory, chosen branches, missing rewards, available duplications and mandatory prerequisites.

### Proposed choices for a fresh character
- Alexander — Finish his quest first. Take Warrior Jar Shard early in Journey 2.
- Millicent — Assist her first for the insignia and needle. Challenge her in the next journey for the prosthesis.
- Seluvis — Obtain the Dung Eater Puppet first. Reserve the Nepheli Loux Puppet for Journey 2.
- Hornsent and Leda — Help Hornsent first. In Journey 2 side with Leda against Hornsent and then Ansbach.
- Ansbach — Preserve his quest through the DLC finale first. Return for the opposing branch and its rewards.
- Queelign — Use Grace for the spirit ash, then Occultation for the greatsword.
- Jolán — Use Grace and combine with Anna first. Take Sword of Night next.
- Florissax — Leave her awake for the heart and weapon. Use Thiollier’s Concoction before Bayle next time for the spell and ash.
- Bayle — Exchange the first heart for Flame Lightning and the second for Tyranny.

### Remembrances and exceptions
The current schedule targets 35 of 51 rewards using ten duplications in Journey 1. The remaining 16 exchanges go to Journey 2. Recalculate when a player already spent a duplication or selected a different reward. Include missed equipment and outstanding farming in the return route.

> Count endings and inventory separately. Three ending achievements require three endings without restoring saves. Keeping both Jolán ash forms alongside the sword can require a third cycle.

---

# The map and the step card
## 04   Visual design and interaction

### Map navigation
- Show numbered pickups, the previous stop, the next destination and verified walking paths. Use a separate symbol for a warp or fast-travel instruction. Leave uncertain paths unconnected.
- Add fullscreen mode, a resizable divider, manual surface and underground switching, dungeon floor maps, a legend and personal pins.
- Cluster crowded markers. Shade completed areas, highlight nearby missing gear and explain why an inaccessible item is deferred. Let players download individual regions for offline play.

### Visual direction
Keep the charcoal and antique-gold palette. Use subtle parchment texture, serif headings, readable body text and consistent engraved-style icons. Reserve larger item art for expanded details on small screens. Add adjustable text, optional OLED black backgrounds, restrained transitions and landscape tablet layouts.

### Example of a compact step card
- Header — Journey 1, chapter progress and a shortcut to the chapter index.
- Location — Scorched Ruins, graveyard east of the grace.
- Directions — Walk east toward the graveyard and locate the sparkling pot carrier. Warn that the enemy can escape.
- Objectives — Show the grace and the local fragment separately. Keep renewable materials and detailed area directions collapsed until requested.
- Controls — Previous, Later and Complete. Browsing keeps the checklist intact. Later adds a return visit.

### Layout checks
Test short landscape phones, portrait phones, tablets and larger screens. Keep navigation reachable while scrolling. Verify legibility at larger text sizes and make every status distinguishable without relying on color alone.

> The player should be able to glance at the screen during play, identify the next action and see any urgent warning without opening a second panel.

---

# Collection and farming
## 05   Equipment, enemies and player tools

### Illustrated collection
Each item should have artwork, acquisition method, exact location, route step, enemy or vendor, known drop chance, quest prerequisites, set membership, missable status, recommended journey, description and a map shortcut.

Filter by missing or collected, missable, farmable, purchasable, quest reward, boss reward, base game, DLC, later-journey choices and alterable armor. Group pieces into sets while letting players track individual items, alternate forms and repeated sources.

### Farming assistant
Group missing equipment by enemy and farming location. Recommend a starting grace, a short loop and shared opportunities. Include a discovery calculator, sourced drop rates, estimates of attempts and a session checklist. Leave unknown rates unestimated.

For example, a Cleanrot Knight card might show the helm, chest armor and sword already owned, with gauntlets, greaves and spear outstanding. Offer shortcuts to the enemy details and the best verified farming location for each missing drop.

### Additional features by priority
- Highest — Global search across all tabs, multiple character profiles, notes per step, a progress dashboard, automatic quest synchronization, area completion percentages and recently visited steps.
- High — Spoiler controls, adjustable type, automatic local backups, regional offline maps, boss tactics and weaknesses, Scadutree blessing tracking, a remembrance calculator, bell bearing tracking and Larval Tear tracking.
- Later — Playtime and session statistics, a configurable boss gauntlet and optional read-only game-save import with a preview of changes.

> Progress should answer three separate questions. Where am I in the walkthrough? What gear am I missing? Which rewards require another journey?

---

# Verification and delivery
## 06   Quality checks and release sequence

### Validation on every rebuild
- Check wrong maps, distant pickups, wrong dungeon floors, suspicious backtracking, unavailable fast travel and unexplained changes of region.
- Find duplicated objectives, aliases for a unique item, missing equipment, incorrect bosses, mismatched rewards, missing artwork and broken references.
- Detect NPCs appearing before their prerequisites, rewards before quest completion, conflicting branches and pickups scheduled after their availability window.
- Record the supporting source for each assignment. Mark uncertain matches for review and keep a short list of cases requiring in-game checks. An automated pass cannot prove terrain access, event triggers or drop availability.

### Eight phases
1. Build the Fextralife-led route structure and pilot Gravesite Plain.
2. Reconcile collectibles, dungeon routes, quest stages and reward dependencies.
3. Automate route validation and preserve known failures as regression tests.
4. Optimize the first journey and calculate the remaining NG+ branches.
5. Redesign the interface, map interactions and icon set around the validated route.
6. Add profiles, collection tools, farming support and progression features.
7. Test each screen, route step, branch, backup, migration and offline recovery path.
8. Package the app, source changes, test results, known limitations and guide to updating.

### Source references
https://eldenring.wiki.fextralife.com/Walkthrough
https://eldenring.wiki.fextralife.com/Game_Progress_Route
https://eldenring.wiki.fextralife.com/Shadow_of_the_Erdtree_Walkthrough
https://eldenring.redmaw.dev/
https://github.com/MkUltra1984/tarnished-route
