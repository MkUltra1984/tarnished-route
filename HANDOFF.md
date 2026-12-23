# Handoff: Elden Ring route companion

> **Current handoff** — Read [PLAN.md](PLAN.md) for the 2.0 roadmap and [ROUTE-REVIEW.md](ROUTE-REVIEW.md) for the implemented features and audit results. [README.md](README.md) covers setup and testing. The notes below describe an earlier version.

Written 2026-11-27 for a new Claude Code session on a different PC. Read this fully before doing anything.

## What is being built

A personal web app (installable PWA) for an Android tablet and Android phone, used beside the PC while playing Elden Ring with Shadow of the Erdtree. It guides a brand-new character through a 100% route: every boss, weapon, armor piece, Ash of War, Spirit Ash, spell, talisman and questline, all endings kept open, then a custom boss gauntlet before the final boss. Hosting: free web hosting (GitHub Pages or similar). Everything is stored in this repository; the app must not load anything from the wiki at runtime.

## How the owner wants the work done (these are firm)

- No claude.ai artifacts in this project, ever.
- Never show unfinished work. Render every screen with the headless browser, inspect it yourself, and only then send a screenshot. The first version was shipped untested and rejected.
- Show every design decision (layout, colours, assets, setup questions) for approval before finalising it. Use multiple-choice questions.
- Game data comes from the Fextralife wiki pages and data files, never from memory.
- Order of work set by the owner: (1) new map, (2) custom symbols fitted to the new map, (3) other custom assets, (4) re-run the UX review, (5) build the app, (6) mods and the gauntlet.
- Keep sub-agent use lean; the first attempt burned a lot of usage.

## Decisions already approved

- Layout: split view. Map on the left, ONE step card on the right, bottom tabs (Route, Bosses, Collection, Quests, Gauntlet).
- One place per step. The card shows: step number, place name, short directions, a Grab list, a Missable line, one big DONE, Skip and Later, and "Next: ...".
- Grab list shows the real in-game item pictures (from the item's wiki page, see tools/fetch-item-art.mjs).
- Map shows only the current step by default. No search bar, no text and no buttons on the map, except one re-centre control. Drag to pan, pinch or scroll to zoom.
- Colours: gold on charcoal.
- Symbols: rim colour per group (red bosses, gold equipment, blue spells, green talismans, white places). Symbol art style is NOT chosen yet; the owner wants it fitted to the new map. Candidates are in assets/anchor (a gilded, b inked, c flat).
- Extras accepted: tap a Grab row to pan the map to it; a 4-second Undo after DONE. Numbered badges were not accepted.
- Map: AI repaint of all four maps, then AI upscale for sharp zoom.
- Old first version (artifact and Desktop folder) was deleted at the owner's request.

## Where the work stands

Done:
- data/map-*.json: all four wiki maps extracted (5,111 markers with exact positions, categories, descriptions, wiki links). 254 boss markers, 242 distinct names; not yet cross-checked against the wiki's full boss list.
- data/walkthrough-base.json (204 sections) and data/walkthrough-dlc.json (142 sections): the wiki's 100% walkthroughs parsed in order, with links matched to map markers.
- assets/maps: the original wiki map images, all four maps, six sizes each.
- DESIGN.md: the UX review (40-item audit plus spec). Its recommendation: build on the clean style, fixed header, scrolling middle, fixed footer with DONE at 72 px, one radius, one button height.
- proto/: throwaway prototypes used for screenshots. Not the app.

In progress, the map repaint:
- Method that works: tools/repaint-map.mjs. Each 8192 px map is cut into a 4x4 grid of 2816 px tiles (1024 px overlap), each repainted by the OpenAI image API (model gpt-image-2, images/edits), tone-matched in the overlaps and cross-faded in a 256 px band. Output: assets/maps2/<name>-8192.jpg plus shots/repaint-<name>.jpg and shots/repaint-<name>-seams.jpg for inspection.
- What failed, do not retry: 1024 px tiles (64 per map) gave visible tone jumps between tiles; a low-resolution whole-map colour guide hallucinated features; 3840x3840 tiles exceed the API's pixel budget.
- A single 2816 px tile measured within 2 px of the original everywhere. Accept a map only if no seam is visible in the seams sheet and the reported worst local shift is a few pixels at most.
- RESULT OF THE FIRST FULL RUN (overland, 16 tiles): REJECTED, not shown to the owner as finished. The overview (shots/repaint-overland.jpg) looks good, but the seam close-ups (shots/repaint-overland-seams.jpg) show doubled features where tiles overlap: two whirlpools, a ghost tower, a doubled banner, sea drawn over land near the Erdtree. Cause: tiles that are mostly sea or cloud drift far more than the 2 px seen on the land-heavy test tile (the alignment check hit its 16 px search limit on 8 of 16 tiles; real drift is larger). Tone also varied a lot between tiles (gains up to 1.69). The model also recoloured the Mountaintops green, against "keep each region's colour family".
- NEXT STEP for the repaint: register every repainted tile back onto the original before blending. Estimate the warp between the original tile and its repaint (dense optical flow or feature matching, e.g. OpenCV via Python, which is not installed yet) and warp the repaint to the original geometry; then tone-match and cross-fade as now. The 16 raw overland tiles are in assets/repaint/overland and are in the repository, so this needs no new API calls. Only run the other three maps after overland passes: no doubled features anywhere along the joins, checked by eye at full resolution.
- Fallback the owner has not chosen but which is exact and seamless: a colour regrade of the original map ("Vivid") plus AI upscaling.
- Check assets/maps2 to see which maps are finished (overland-8192.jpg there is the rejected stitch). Run the missing ones: `node tools/repaint-map.mjs <name> assets/maps/<file>-8192.jpg` for overland, underground, ashen, shadow (file names are in assets/maps). Raw tiles are cached in assets/repaint and are in the repository, so finished tiles are never paid for twice.

Not started:
- Cutting the finished maps into a tile pyramid for Leaflet (a single 8192 px image is too heavy for a phone), plus an extra sharpened zoom level using tools/bin/realesrgan (Real-ESRGAN, needs the graphics card).
- Symbols, tab icons, interface pieces, app icon.
- Downloading in-game pictures for all items (tools/fetch-item-art.mjs, one page per 700 ms, be polite to the wiki).
- Building the route: one step per place, from the walkthrough sections; every marker the walkthrough does not mention gets attached to the nearest route step. Filter noise sections (Speed Run, Notes, Enemies, General Information, item list sections).
- Setup questions at first launch: one choice per category, not grouped.
- The app itself, hosting, and the mods: Boss Arena (Nexus 5645) as the base for a custom gauntlet (every boss once, strongest version only, ordered by lore strength, shardbearers last, own character, early bosses scaled up). The owner must download the mod from Nexus; its page could not be fetched.

## Tools in this repository

- tools/shot.mjs: screenshot a local page at a device size (tablet 1280x800, phone 412x915, 2x pixel density).
- tools/extract-map.mjs, tools/parse-walkthrough.mjs: rebuild the data from raw/.
- tools/img.mjs: one image from the OpenAI API. Set IMG_MODEL; gpt-image-1.5 supported transparent backgrounds but is gone from the API (2026-12); gpt-image-2.6-flare does, gpt-image-2 does not. Set IMG_BG=opaque for gpt-image-2.
- The OpenAI key is read from the OPENAI_API_KEY user environment variable. It is not in this repository and must never be committed or printed.
- PowerShell sessions need the PATH refreshed after installs: `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`, and `$env:OPENAI_API_KEY = [Environment]::GetEnvironmentVariable('OPENAI_API_KEY','User')`.

## A note on content

The map images, marker text and walkthrough text come from the Fextralife Elden Ring Wiki. The owner chose public web hosting; keep the address unlisted and credit the wiki in the app.

## UPDATE, later on 2026-11-27: read this before the sections above

- MAP DECISION CHANGED: the owner dropped the AI repaint. The app uses the ORIGINAL wiki map, unchanged. Ignore the repaint "next step" above; do not spend more on it. assets/maps2 and assets/repaint are leftovers from the rejected experiment.
- The original maps are already cut into tile pyramids for the app: app/tiles/<map>/<z>/<y>/<x>.jpg, 256 px tiles, zoom levels 0 to 5 (level 5 = native 8192 px), built by tools/build-tiles.mjs. Use them with a Leaflet tile layer in CRS.Simple. About 31 MB for all four maps.
- SYMBOL DIRECTION (owner's words): markers "in the style of the map", they should "blend in easily with the map while still being easily readable on first glance". That means inked, parchment-toned cartography symbols (closest earlier candidate: assets/anchor/b.png), with rim colour per group as already approved. Trimmed 96 px candidates are in assets/anchor/<a|b|c>-<boss|weapon|grace|key>.png.
- The owner also said: start generating the app assets now (symbols for all categories, route markers, tab icons, interface pieces, app icon). Generate one style anchor in the map's style, get it approved on a contact sheet rendered on the real map at real size (48 px), then generate the full set using the approved anchor as the reference image (images/edits) so the set is consistent. gpt-image-1.5 supported transparent backgrounds but is gone from the API (2026-12); gpt-image-2.6-flare does.
- After all custom assets are approved, re-run the UX review, then build the app.
- The project was moved to this PC through a private GitHub repository. The owner works from this PC from now on.
## UPDATE 3, evening of 2026-11-27: the app exists now. Read this first.

Owner decisions made in this session (they replace anything above that conflicts):
- Map: original wiki maps upscaled x2 with Real-ESRGAN (tools/upscale-map.mjs, 2048 px blocks with 64 px real padding, no seams found). Tiles in app/tiles, zoom 0 to 6, 89 MB, built by tools/build-tiles.mjs. assets/maps-up is ignored by git and can be rebuilt.
- Symbols: style "m3" (assets/anchor/m3.png), crisp, as compact discs with a thin rim (tools/tight-symbols.mjs -> app/icons). ONE fixed size on screen (40 px); the map zooms per step so that step's objectives fit. Plus, minus and re-centre buttons on the map.
- Rim colours: red bosses and invaders, gold gear, blue spells, green talismans, white places and NPCs, violet items. Violet and NPC white were my proposal; the owner has seen them but not explicitly confirmed.
- Step card (the owner rejected the DESIGN.md card): wider right panel; wiki walkthrough text first, in full, no "More"; then a compact list where EVERY objective has its own tick box; tapping an objective unfolds the wiki note for it and finds it on the map; tapping a map symbol opens the same note. One button: "Done" when all are ticked, otherwise "Next step, N left open"; steps with open objectives come back at the end of the route. Undo for 4 seconds.
- The owner is impatient with approval rounds: build, verify in the headless browser, then show. Still never show broken work.

What exists: app/ (index.html, app.css, app.js, sw.js, manifest, data/, icons/, tiles/, fonts/, vendor/leaflet). Data is built by tools/build-route.mjs (233 steps, 5,111 markers). Test with `node tools/serve.mjs` and `node tools/test-app.mjs` (all checks pass on tablet and phone sizes).

Open, in the owner's words or mine:
- Owner wants the wiki's walkthrough images, the detailed per-region / per-dungeon walkthrough pages with per-item info, and location pictures. Only the two overview walkthrough pages are in raw/; the detailed pages and images still have to be fetched from the wiki (politely) and wired into steps and item notes.
- Characters that change location: the wiki map has one marker per location ("... (First Location)"), each is its own objective in the nearest step. There is no quest-state logic yet.
- Walkthrough text is raw wiki prose (leftovers like "[ Map Coordinates for ...]" need cleaning). Missable line is a keyword heuristic.
- Item pictures in the list (tools/fetch-item-art.mjs) not fetched yet; rows show the category symbol.
- Quests tab is only a list of NPC markers; Gauntlet tab is a placeholder text. Remembrance symbol, route markers and app icon are first drafts.
- Nothing is committed or pushed since the session started; hosting (GitHub Pages) not set up. Ask before pushing.
- The OpenAI key was pasted into the chat in plain text; the owner was told to rotate it.

## UPDATE 4, late 2026-11-27
- Wiki pictures: tools/walk-images.mjs downloaded the pictures of every walkthrough section into app/walk (24 MB); 135 of 233 steps show them. tools/fetch-places.mjs saved the wiki's own page for 230 places (raw/places, data/places.json); 94 steps show its extra walkthrough text, notes or picture under "<place> in detail".
- Walkthrough text is cleaned of wiki leftovers. The keyword "Missable" guess was removed: the wiki walkthrough pages never mark anything as missable, so the app shows no missable warnings. A real source for missables is still needed.
- Quests tab: one block per character with every location in route order. Gauntlet tab: 160 distinct bosses in route order (not yet "lore strength" order; Boss Arena mod not set up).
- Map uses whole zoom levels only (half steps showed hairline gaps between tiles). Phone symbols are 30 px, tablet 40 px. Tight clusters zoom in deeper automatically.
- Owner accepted category symbols in lists instead of real item pictures.
- The owner checks from a phone: send screenshots with SendUserFile.

## UPDATE 5, 2026-11-28
- Live at https://mkultra1984.github.io/tarnished-route/ (repository is public; GitHub Pages deploys app/ on every push that touches it, via .github/workflows/pages.yml).
- History was rewritten to GitHub's no-reply author address before going public; keep using that identity (it is set in this repository's git config).
- The app updates itself: the deploy writes app/version.json, the app checks it on open, on return to the foreground and every 5 minutes, and reloads when it changed. Check with tools/test-update.mjs.


## UPDATE 6, 2026-11-28
- Undo is permanent (history of 200 moves, saved). Compact step card. Progress lives in localStorage on each device (no sync, no backup yet).
- Rerouting: objectives left open in passed steps show as 'Left open nearby' (list and map) in any later step within about 330 map px, are always listed behind the 'N open' counter in the header, and steps with open objectives return at the end of the route.
- Route data: base-game sections never use the Shadow map and DLC sections use it whenever they can (namesake markers had put 13 steps on the wrong map). 239 steps now.
- KNOWN, NOT FIXED: the order is the wiki walkthrough's section order and has not been checked for sense step by step. Legacy dungeons appear twice (overview sections plus the detailed section list: Stormveil, Leyndell), 17 consecutive steps jump more than 1500 map px (some are wrong pins, e.g. 'East Capital Rampart to Avenue Balcony'), and there is no final step for the last bosses of either game. The owner asked whether the walkthrough is coherent; this needs a real pass.


## UPDATE 7, 2026-11-28: route rebuilt from the place pages
- tools/fetch-places.mjs now saves the wiki page of every map location (297 pages, 234 with their own walkthrough). tools/build-route.mjs was rewritten (its header comment lists the rules): 372 steps = walkthrough sections in wiki order + a step per place with the place page's full text + places the walkthrough never mentions (after the nearest step). Speed-run blocks are dropped. Step ids are stable strings; saved progress key is tarnished-route-v2.
- tools/check-route.mjs is the whole-route coherence check (writes data/route-check.txt). Current result: all 1271 walkthrough paragraphs present, all 234 place walkthroughs present in full, all 5111 markers in exactly one step. Still open: 8 paragraphs shown twice, 12 out of wiki order, 128 objectives listed in one step but named only in another step's text, 856 objectives the wiki text never names (placed by map position only), 89 places ordered by map proximity because the walkthrough never mentions them, 8 long jumps. The check compares text and names; it cannot tell whether the order is actually playable (keys, locked areas). Run it after every rebuild.


## UPDATE 8, 2026-11-28
- The owner's point: the Fextralife walkthrough plus its subpages should cover everything. Measured: of 2025 objectives, about 1550 are named in the route's text, about 190 more are named on the walkthrough pages only inside item-list / speed-run blocks, about 170 only in place-page item lists, about 107 on no saved page under their map name (sets vs pieces, numbered items, merchants). My earlier '856 never named' figure was a name-matching fault (typographic apostrophes, '[2]' and ' - place' suffixes) and is wrong.
- fetch-places.mjs now also reads legacy-dungeon pages ('Full X Walkthrough' h2 followed by one h3 per part). The dungeon page's text is shown only where a part is not already its own step.
- Check result now: A/B/C pass; 3 paragraphs twice, 8 out of order, 153 objectives listed in a step other than the one whose text names them, 473 not named in the route text under their map name.


## UPDATE 9, 2026-11-28
- build-route.mjs: sections stay on the walkthrough's current map; a section naming only materials is folded into the previous step; a section takes one marker per name and picks the nearest variant ('Grafted Scion' vs 'Grafted Scion (Tutorial)'); an area's own item/boss lists place their items inside that area's steps; leftover markers go to the nearest step measured from its pin and what it named within 0.03 of the pin. Set TRACE='<marker title>' to see which rule placed a marker.
- Found and fixed with this: Stormveil Castle items had been landing in 'The Chapel of Anticipation' and 'Where is Boc?'. Similar faults may remain elsewhere; sample with the scratch script logic (objectives not named in their step's text, with their wiki description) before trusting a region.
- Check now: 356 steps; A/B/C pass; 1395 objectives named in their own step's text, 138 more in their place's item list, 112 named only in another step's text, 380 not named in route text under their map name.


## UPDATE 10 — route rules reworked (coherence round 2)

Faults found by going through the objectives whose text sits in another step, and fixed in `tools/build-route.mjs`:
- "Explore Siofra River" and "Investigate Ainsel River" were folded into surface steps. A section's map is now decided by the
  non-material things it names (or "(Underground)" in its title); going underground is always its own step.
- A link to the wiki home page was taken as the "place" of the Stormveil overview, so Stormveil never got its dungeon page.
- Where a section happens is decided by everything it names, not only by what earlier steps left unclaimed.
- A place's item list is applied after every section has taken what its text names. An area's overview is a weak owner:
  what a later part of the same area names goes to that part. A step whose title names a thing gets it.
- Names shared by many markers (Golden Seed, Scadutree Fragment) only count within 0.03; numbered things
  ("Cookbook [7]") only match with their number. A name can be both a grace and its boss.
- A place's own page text stays with the place (dedupe looks at place steps first). Area introductions go to the first
  step of their area, not the last step of the previous one. Wiki page footer ("Follow us on socials") dropped.
- `TRACE="<marker title>" node tools/build-route.mjs` prints which rule placed a marker.

Check now (369 steps): A/B/C pass. D: 1324 objectives named in their own step's text, 181 in their place's item list,
144 named only in another step's text (mostly far-away mentions and multi-location characters), 376 the walkthrough
text never names (they sit in the nearest step; the app shows the map's own note for them).
Still open: read-through of the order for playability; "Malenia, Blade of Miquella" merged into the Elphael place step;
the 144/376 have not been checked one by one.

## UPDATE 11 — route closed out: every objective has a reason, order checked against region gates

`node tools/check-route.mjs` now has hard checks that all pass (exit 0):
- A: all 1269 walkthrough paragraphs are in the route, none more often than the wiki has them, none out of wiki order.
- B: all 245 place walkthroughs in full. C: all 5111 markers in exactly one step.
- F: each of the 2025 objectives is where it is for a stated reason: its step is named after it (22), its step's text
  names it (1280), its place's own item list has it (195), or it is passed on the way and explained by the map's own
  note (528). None is named after another step, none is named only by a step that happens closer to it.
- G: no inserted place comes before the walkthrough opens its region (`tools/regions.mjs`: ENTRY per region, read from
  each place page's "Located In" box; SPECIAL for five places the walkthrough text itself puts at a point: Divine Tower
  of Limgrave after "After Godrick", Renna's Rise and Divine Tower of Liurnia after the Nokron step, Mohgwyn after
  "Cave of the Forlorn", Forge of the Giants right before Crumbling Farum Azula). Base-game steps never follow DLC steps.
D and E in the output are statistics only.

Rules added this round (all in `tools/build-route.mjs`, each commented where it lives):
- place regions from the wiki (`fetch-places.mjs` stores `region`); places and loose objectives never before their region opens
- a place the walkthrough describes later follows that section; waygate-only places follow the step that mentions them
- last look: an objective far from its step and right next to another one stays only if its step's text links it or
  writes it as a proper name ("Bolt of Gransax" yes, "iron ball trap" no); place names do not count ("Black Knife Catacombs")
- "After Godrick" restored (it is not part of the speed run); "Avenue Balcony to West Capital Rampart" is (dropped)
- wiki's own repeated paragraphs are kept in both steps; expansion steps stay on the expansion map
The full order (367 steps) was read through once by hand after these rules; the 10 jumps over 1500 px that remain are the
walkthrough's own area changes and waygates.

## UPDATE 12 (2026-11-28): the gauntlet mod (not yet played)

Lives outside this repo, in `Desktop\Projects\Elden ring\`:
- `boss-arena-src\` : the unpacked Boss Arena mod (Sandbox 3.10.1, Nexus 5645), untouched reference.
- `tarnished-gauntlet\` : our build. `mod\` is the mod with our changes, `Launch Tarnished Gauntlet.me3` starts it with its own
  save copy (`TarnishedGauntlet.sl2`), `tools\` holds the scripts that made the changes, `data\gauntlet-order.txt` the order.
- `gauntlet-tools\` : DarkScript3 3.6.3 (event scripts), esdtool 0.5.1 (menu scripts), WitchyBND 3.0.1.0 (game data, text).

What our build changes against the mod:
- Order (`tools\build-order.mjs`): 134 bosses, each once, from the mod's own progression tiers, written into the mod's custom
  boss rush slot 1. Repeats and weaker twins dropped (DROP list), Gideon / Godfrey-Hoarah Loux / Radagon-Elden Beast left out
  (SKIP), shardbearers last (LAST). `tools\check-order.mjs` checks every boss has a warp and a defeat handler.
- Roundtable Hold grace (`tools\patch-grace.mjs`): "Prepare the gauntlet" (first time), then "Start the gauntlet" /
  "Resume the gauntlet". Texts in `tools\patch-text.mjs`, applied to all 15 languages.
- Mod menus off and the mod's extra characters removed from the room (`tools\patch-npcs.mjs`, `tools\patch-events.mjs`).
  Hewg, Roderika, Gideon and the Twin Maiden Husks stay; Gideon no longer talks (his lines were the mod's boss menu).
- Game data (`tools\patch-regulation.mjs`): base is the mod's "Restore Scadutree Blessing mechanics" file; level-ups cost
  runes again; all area scaling tiers below Tier 18 raised to Tier 18, so early bosses are endgame strength.

How to rebuild: run the patch scripts from `tarnished-gauntlet\`, then
- events: `DOTNET_ROLL_FORWARD=LatestMajor DarkScript3.exe //cmd -compile -game er -indir <dir with the two .js> -outdir <out> -force`
  (in Git Bash the switch must be written `//cmd`; DarkScript3 wants .NET 6, the variable lets it run on the installed 9/10).
  Compiling the mod's untouched sources reproduces its files byte for byte.
- menus: `esdtool.exe -er -basedir <mod> -i <mod bnd> -i <.py files> -writebnd <out>`.
- data and text: WitchyBND unpack, edit the XML, WitchyBND on the XML, then on the folder. For regulation.bin WitchyBND refused
  ("regulation version exceeds latest known"); `Assets\Paramdex\ER\Upgrader\version.txt` was raised from 1_16_1 to 1_17_1
  (original kept as version.txt.orig). Check after repack: only CalcCorrectGraph and SpEffectParam differ from the base.

Not done: nobody has started the game with it yet. The Gauntlet tab in the app still lists 160 bosses in route order, not these 134.

## UPDATE 13 (2026-11-28)
- App: the Gauntlet tab is gone for good (owner: "its in the walkthrough anyway"). Four tabs: Route, Bosses, Collection, Quests.
- Gauntlet mod, no handouts: `tarnished-gauntlet\tools\patch-gifts.mjs` strips every item gift from "Prepare the gauntlet"
  (event 10010001), ends the gift events 11107803/811/821/843, removes the awards in 11107808 and the grace's
  "max out flasks" entry. Recompiled: common_func, m11_10_00_00 (DarkScript3), m00_00_00_00 talk (esdtool).
- Twin Maiden Husks: the mod had emptied their shop (11 of 737 rows). `tools\patch-shop.mjs` puts the game's own rows
  100000-102999 back into ShopLineupParam (vanilla regulation unpacked in `gauntlet-tools\work-vanilla`); regulation
  repacked from `gauntlet-tools\work-verify`, round-trip checked (194 tables identical to intent).
- Still untested in the game.
- Boss drops (owner request): `tools/boss-drops.mjs` (run by build-route) writes `drops` into markers.json: 245 items on
  194 bosses, read from the wiki notes ("Dropped by X") and matched to the boss marker beside them. The app does not list
  them as objectives; the boss row names them and ticking the boss ticks them (and the other way round in Collection).
  Test: `node tools/test-drops.mjs`.
- The Grafted Scion (Tutorial), its drops and the chapel's Stormhawk items moved from step 1 to The Four Belfries
  (build-route.mjs, just before "write").
- Start of the route (owner report): Fringefolk Hero's Grave was step 3, placed by distance although the wiki says
  "return later" and never says when. It is now right before Stormveil Castle (step 53), with a line about the two
  Stonesword Keys. Beach / Seaside Ruins items that hung on steps 2-3 as "nearby" moved to Coastal Cave and
  Dragon-Burnt Ruins (build-route.mjs, block before "write"). Known general weakness: "nearby" is as the crow flies,
  so cliffs are ignored; other steps may have the same kind of stray item.

## UPDATE 14 (2026-11-28)
- Tabs: Route, Bosses, Collection, Quests, Materials, Settings (the gear is gone). New tab icons were generated with
  `IMG_MODEL=gpt-image-1.5` and recoloured with `tools/match-tab-icons.mjs` so all six share one tone.
- OpenAI key: a 401 in a session usually means the session holds an old copy; read the stored user variable (never print it).
- Dungeon steps hold only what is inside (`tools/boss-drops.mjs`, second block; list in data/outside-moves.txt).
  "check the page here" sentences are removed there too. Step 1's starting-class sentence is replaced in build-route.mjs.
- Cards: `tools/fetch-cards.mjs` saves the wiki page of every boss and collectible (raw/cards, cached) and writes
  app/data/cards.json + app/cards/ pictures. all 1824 markers have a card and a picture (names resolved through the wiki index pages saved in raw/index; gestures and two empty cookbook pages use the list entry on the Gestures / Cookbooks page; Ghost Troll uses the Troll page, the turtle markers the Chelona's Rise page). Earlier note: (mostly numbered cookbooks /
  bell bearings whose page name differs). Tapping a row in Bosses / Collection, or "Picture and details" under an
  objective in a step, opens the card.
- Phone layout: app is `position:fixed; inset:0` and no longer uses viewport-fit=cover (Android Chrome hid the tab labels
  under the gesture bar). Sideways phones get map and text side by side.
- Offered, not done: shortening all walkthrough texts with a language model (3,092 paragraphs, ~180,000 words), with an
  automatic name/number check and a Short/Full switch. Waiting for the owner's go.

## UPDATE 15 (2026-11-28): the route now follows Redmaw
- Owner: "follow the Elden Ring Redmaw 100% walkthrough for order of acquiring, then use Fextra's descriptions, and
  if they are not there use Redmaw's". Redmaw = Elden Ring Completion Sheets, https://eldenring.redmaw.dev,
  github.com/rdmaw/elden-ring-completion-sheets (no licence file; credited in Settings). Saved in raw/redmaw/.
- `tools/build-route-redmaw.mjs` writes app/data/route.json: 1,324 steps (946 base, 378 expansion). Every sheet line
  that names an objective ends a step. Names are matched to the wiki map's markers (nearest unused one of that name);
  mentions ("use a Stonesword Key", "die to ...", notes) are not pick-ups; only red names can be bosses.
  Text of a step = the wiki's note per named thing, Redmaw's line where the wiki has none.
  People / bosses the sheet never names get their own step behind the nearest step; other unnamed things are
  "nearby, on the way" of the nearest step. Report: data/redmaw-report.txt.
- Build order now: `node tools/build-route.mjs` (markers.json, boss drops; also the OLD wiki-ordered route and its
  check-route.mjs), then `node tools/build-route-redmaw.mjs`, which replaces route.json. The old route's extras in
  boss-drops.mjs (dungeon clean-up, small steps) only matter for the old route.
- Known weak spots: 349 objectives are not named by the sheet in a way the matcher finds; a few names are matched to
  the wrong one of several same-named markers. Step ids changed, so saved step progress restarts (ticks are kept).
- The wiki's long texts are kept in the Redmaw route: 239 of its place pages as "... in detail" on the first step at
  the place, and 170 walkthrough sections as a fold-out "Wiki walkthrough: ..." on the step where their things begin
  (taken from the wiki-ordered route, saved as data/route-fextra.json by build-route-redmaw.mjs).
- Redmaw matching, second round (owner: "research all things not exact"): a sheet line is now read without its nested
  sub-lines (they were swallowed into one step before); names that can only mean one marker anchor the line; a drop
  named in a line identifies its boss; unlinked names in running text match things within 0.03; a second pass places
  things whose name a nearby step's line links; a repair pass swaps same-named picks that lie far from their
  neighbours. Result: 1,402 steps, 1,921 of 2,025 objectives in the sheet's order, 208 not placed by the sheet
  (137 of them are not in the sheet at all). `node tools/redmaw-audit.mjs --all` lists them (data/redmaw-audit.txt).
- App: when the route is rebuilt, saved ticks are carried over to step progress (carryOver in app.js).
- raw/redmaw/ (the four sheet pages) and raw/index/, raw/cards/ (saved wiki pages) are NOT in the repository. Refetch the
  sheets with: curl -sL https://raw.githubusercontent.com/rdmaw/elden-ring-completion-sheets/HEAD/sheets/<name>.html
  for walkthrough, dlc-walkthrough, npc-walkthrough, questlines.

## UPDATE 16 (2026-11-28): independent recheck, fixes
- Independent code review (a separate agent, read-only) found 14 defects; fixed: server error / stalled network no
  longer replaces a saved copy (sw.js, 8 s limit); offline after one visit (cards.json, tiles/meta.json in the shell,
  icons fetched once the worker controls the page); missable warnings shown in full; sideways phone starts a new step
  at its top; ticking in Bosses/Collection/Quests settles the step; ?tab= is not remembered; a step's card picture
  opens the card; ticking through a card keeps the list position; tiles/meta.json is no longer cached for good;
  end of route says "what you left open" and keeps Undo; tooltip text escaped; materials that are a step's own are
  listed. Tests: `node tools/test-fixes.mjs`.
  Not changed: ticks are stored by marker index (stable as long as markers.json is rebuilt from the same wiki data);
  pressing "Next step" while looking at a step through ?step= still marks that step.
- Route coherence (`node tools/route-coherence.mjs --all`, data/route-coherence.txt), fixed in build-route-redmaw.mjs:
  a step's text is now Redmaw's line (where to go, what to do) followed by the wiki's note per thing; a boss and its
  drops stay together; an objective far from its step's main thing becomes its own step; a person's numbered places
  come in order (2 left, both in steps the sheet itself orders that way); long or repeated titles are shortened and
  given their place; a step far from the one before names the nearest site of grace; drops are only matched to lines
  that speak of a fight; place names in a line say where it is. The same-name "repair" swap was removed: it did harm.
- Left: 87 long jumps between consecutive steps (the sheet fast-travels; 146 steps carry the grace hint), 41 same-named
  picks that lie far from the steps around them (not verified by hand), 204 objectives the sheet does not place.
- Third matching round (owner: "get to work"): of several same-named markers the one whose place (in its own name,
  "Stonesword Key - Stormhill Shack") is spoken of in the section title or the last lines wins; a mention word only
  counts right before the name; an enemy named as a landmark ("run past the Tree Sentinel") is not a fight; "x2" takes
  the next ones beside the first; a name the line links is not matched a second time from its text; the last free
  marker of a shared name is no longer taken blindly. App: "Next step" while looking through ?step= saves nothing;
  "Tick all" settles every step; Undo list is cleaned when left-open steps come back.
- Rest of the review: ticks are saved by map and position (gotV 2; old saves by number are still read); card pictures
  are asked for as cards/<file>?v=<cards.json v> (count v up when pictures are fetched again); the step header says
  "left open earlier" once the route has come round. `node tools/test-offline.mjs` checks offline start on the live app.

## UPDATE 17 (2026-11-28): completeness
- Owner asked why the tutorial gesture was no step, whether graces count, and what else 100% needs.
- Sites of Grace are now things to tick (cats kind 'g' in markers.json; inside build-route-redmaw.mjs they stay places).
  335 of 429 are named by a step, the rest are "nearby".
- `tools/sheet-only.mjs` -> data/sheet-only.json: 113 names the sheet has you obtain that the wiki map has no marker
  for; 82 of them (27 gestures, rewards from people, some weapons/sets) become objectives of their step. They are
  appended to markers.json with a[6] === 'rm' (stripped and re-added on every run).
- Redmaw's item sheets (raw/redmaw/weapons|armor|talismans|spells|ashes|key-items|miscellaneous-items.html) are the
  complete lists. 693 things on them had no marker at all (merchant wares, enemy drops, starting gear, remembrance
  trades): added to the Collection with map -1 (a[7] === 'list'), tickable, no place on the map, in no step.
  `node tools/completion-audit.mjs` compares the sheets with the markers (16 left, mostly plural boss names).
- Ticks are saved by map + position + kind + name (gotV 3); gotV 2 and number-keyed saves are still read.
- Cards for the 693 Collection-only things fetched (all have a card, 690 a picture); app/cards is 30 MB, cards.json v 4.
- Merchants (owner: "do I get guided to where this is?"): raw/redmaw/merchants.html says who sells what and for how
  much. The complete lists are now read before the walkthrough: 105 list things get a step from a walkthrough line,
  314 are sold by a merchant met in a step (marker at the merchant, a[7] 'sold', step field `sell`, shown as the
  fold-out "Sold here", not counted as open), 346 are still without a place (237 armour pieces, 83 weapons: drops of
  ordinary enemies and starting gear). The Roundtable Hold's sellers hang on the step that first goes there.
- fetch-cards: the "where to find" text is also read from "<name> Location in Elden Ring" headings (1,951 of 2,016
  item cards have it now).
- Not used from Redmaw's site: achievements (72), questlines (587 lines by person), npc-walkthrough (604),
  new-game-plus (68), resources (reference tables), bosses sheet (207, the app uses the wiki's), the 🏆 and Optional
  badges, his videos and images.

## UPDATE 18 (2026-11-28): the rest of Redmaw's sheets
- Owner: farmable gear belongs to "my version of 100%"; use everything from Redmaw not yet covered, nothing twice.
- Rest of the complete lists (build-route-redmaw.mjs, block before "making the steps fit together"): 32 armour pieces
  are parts of a set that is in a step (hung on the set like boss drops, MK.drops; cards.json pages carry `set`);
  240 things are put, by the first place their wiki "where to find" text names, into that place's step as step field
  `farm` (fold-out "Found or farmed around here", not counted as open); 74 name no place and stay Collection-only.
- `tools/build-extra.mjs` -> app/data/extra.json: 52 questlines (587 steps) in the Quests tab above the map list,
  72 achievements and 68 New Game Plus lines as two groups in the Collection tab, 11 reference tables as a group in the
  Materials tab. Ticks in S.chk by the sheet's line id. Icons trophy.png / cycle.png generated in the symbol style.
- In the walkthrough itself: "Optional: " prefix (217 lines), "(This earns an achievement.)" (42 lines), video and
  picture links (19 steps, open the web).
- Deliberately not used: npc-walkthrough (58% word for word in the main walkthrough, the rest is the questlines), the
  bosses sheet (the Bosses tab is the wiki's).
- Tests: test-app, test-fixes, test-drops, test-forget, test-extra (local or live), test-offline (live).
- Step 1 is 'Character creation' (no objectives; keepsake line rewritten: skip the Fanged Imp Ashes, bought later at step 'Talk to Isolated Merchant (Raya Lucaria)'). Lines about origin/keepsake never match objectives.

## UPDATE 19 (2026-12-18): Tarnished Route 2.0 started (branch rework/2.0, not pushed)
- A second agent ("GPT Astra") delivered a rework as a bundle: route index (Jump to), browse arrows, bookmarks, DLC right
  after Mohg, eleven second-journey stops, Roundtable remembrance plan, guides library, collection search, save backup,
  map layer filter. It is squashed into this branch as the starting point. Its roadmap is PLAN.md; the owner said:
  use Astra's changes as reference, follow the roadmap, start building.
- The journey plan no longer runs in the browser. Build order:
  `node tools/build-route.mjs` -> `node tools/build-route-redmaw.mjs` (writes data/route-redmaw.json and
  data/markers-base.json) -> `node tools/build-journey.mjs` (writes app/data/route.json, markers.json,
  data/journey-report.txt). tools/journey.cjs holds Astra's hand corrections (fixed step ids and marker numbers:
  recheck them whenever the marker list is rebuilt). markers.json has new fields: hold, alias, refs, radius, key.
  "key" keeps the saved-tick name of the markers the build moves.
- Reachability rule (journey.cjs, localize): a thing more than 112 px from its step may move to another stop of its
  own chapter or to a later stop, never to an earlier chapter that only lies close on the map.
- Roadmap phase 1 pilot, Gravesite Plain (build-journey.mjs, PILOT): the wiki walkthrough's sections give the stops
  and their order (centre, west, Belurat, east), cut at every paragraph that names something to do; the sheet decides
  which things belong to the chapter (the wiki-ordered route had pulled in Ellac River and Belurat things from above);
  every stop holds only what lies within 112 px; the sheet's own lines are kept per stop ("Completion sheet notes").
  78 sheet steps became 50 stops. To add a chapter, add an entry to PILOT.
- Known weak spots of the pilot: stop titles are made from the things' names; pictures of a split section are matched
  to a stop by file name and can sit on the wrong stop; 46 material spots of the chapter became map references;
  "Golden Hippopotamus" sits in Gravesite Plain (Eastern) because its map pin is there (check in the game).
- App: a rebuilt route no longer throws a save back to the first new stop; it resumes where the walked stretch ends.
  Old offline caches are deleted again. Tests: `npm test` (route, with regressions) and the browser tests as before.
- Still Astra's and not yet reviewed line by line: the Journey 1 / Journey 2 quest advice texts in journey.cjs. They
  were written by a model, not read from the wiki. Check them against the wiki pages before trusting them.
- Not decided by the owner: Astra replaced the painted tab icons with line icons.

## UPDATE 20 (2026-12-18): the wiki-led rebuild covers most of the expansion
- PILOT in tools/build-journey.mjs now has ten entries: Gravesite Plain, Castle Ensis, Scadu Altus, Rauh Base, Cerulean
  Coast, Charo's Hidden Grave, Scaduview/Hinterlands, Shadow Keep (Church District, Depths, Main), Abyss, Ancient Ruins
  of Rauh. Each keeps the sheet's place in the journey; inside, the wiki walkthrough's order. 322 expansion steps.
  Not rebuilt: Belurat, Ellac River (no wiki chapter of their own), Jagged Peak (one wiki section), Enir-Ilim (the end
  of the quests is ordered by hand).
- Steps that journey.cjs moves or rewrites by hand are marked and stay whole; they follow the stop that took the
  things of the sheet step before them. data/journey-report.txt lists, per chapter, the sheet steps that were kept
  because no wiki stop lies within 160 px, the wiki sections left out, and the paragraphs that only had materials.
- Checked: npm test, the five browser tests, and every expansion step opened once in the headless browser.
  Not checked: whether the wiki's order inside each chapter is playable (keys, quest states). Base game not rebuilt yet.

## UPDATE 21 (2026-12-18): base game rebuilt wiki-led; painted tab icons back
- Owner: "painted icons back, then rebuild the base game". Tabs use icons/tab-*.png again; the two new Collection rows
  have icons. The toolbar buttons (Jump to, Guides, bookmark) keep Astra's line glyphs: there is no painted art for them.
- Base game (build-journey.mjs, block before the PILOT loop): every run of a sheet chapter stays where it is and keeps
  its name and its things; inside, the stops and their order come from whichever wiki sections speak of those things.
  No chapter mapping by hand. Left as they are: Starting Out, Endings, New Game Plus Preparation, the Seluvis detour,
  Stormveil revisited. Steps moved or rewritten by hand, steps carrying a route note, and the boss a chapter ends with
  stay whole. 1,156 steps in all (was 1,450); 434 material spots are map references now.
- Saves: every rebuilt stop lists the earlier steps it replaces ("was"); the app marks a stop visited when all of them
  were. Simulated saves from the live app (300 and 700 steps done, no ticks) resume in the chapter they were in.
- Checked: npm test, five browser tests, every one of the 1,156 steps opened once without a page error.
- Weak spots, same kind as in the expansion: big legacy-dungeon stops (Stormveil has one with 14 objectives), titles
  from thing names, pictures on the wrong stop of a split section, wiki order inside a chapter not checked for keys
  and quest states.

## UPDATE 22 (2026-12-18): the missing wiki prose, dungeon stops split, pictures by paragraph
- Owner: "split the dungeon stops and fix the pictures and then continue working".
- Root cause of the thin dungeon stops: the legacy-dungeon walkthroughs on the wiki are not in <p>/<li>; the prose
  sits as bare text between the pictures inside a <div>. The parsers only read "h2, h3, p, li", so about 200,000
  characters (and 410 marker links) never arrived. tools/loose-text.mjs wraps such runs (40+ characters) into
  <p data-loose>; parse-walkthrough.mjs, walk-images.mjs and walk-image-places.mjs call it. Sections: base 204 -> 226,
  expansion 142 -> 177. Rebuild order when the saved pages change: parse-walkthrough (base, dlc), walk-images,
  walk-image-places, build-route, build-route-redmaw, build-journey. build-route-redmaw needs raw/redmaw/ (not in git).
- build-journey.mjs: (1) activities at one spot are merged only up to CAP = 6 objectives and 1,500 characters;
  (2) a stop with more than 6 objectives gives the ones its wiki text does not name back to the sheet's steps, one
  stop each, in the sheet's order, right behind it (bought and farmed things do not count and stay); (3) a stop shows
  at most LIM = 3,000 characters of wiki text: of a long run of paragraphs that name nothing, those nearest the
  objective stay.
- Pictures: tools/walk-image-places.mjs records for each picture the paragraph it sits at on the wiki page
  (data/walk-image-places.json, offline). A picture goes to the stop that holds that paragraph; a picture whose
  paragraph is not shown is not shown either. The file-name guess is only the fallback.
- Result: 1,423 steps; largest wiki-led stop 6 objectives (was 14); Stormveil is walked as Castle's Entrance, Wine
  Cellar, Banished Knight, Rooftops, Grafted Scion, ... with the wiki's own text and pictures.
- Checked: npm test, five browser tests, all 1,423 steps opened without a page error, old saves (300 / 700 steps)
  resume in West Liurnia / The Shaded Castle as before.
- Still open: Astra's quest advice in journey.cjs is not checked against the wiki; titles come from thing names
  ("Dozing Cross-Legged · Gesture"); 16 stops hold only things to buy or farm; 479 material spots are map references.

## UPDATE 23 (2026-12-18): Astra's quest notes checked against the wiki
- tools/fetch-npcs.mjs saves the wiki pages of the people and items the hand-written notes in tools/journey.cjs speak
  of (raw/npc/, 40 pages; text in data/npc-text.json). Checked and in line with the wiki: Leda / Hornsent / Ansbach
  (the wiki's own "How to Optimize Rewards" two-playthrough plan is the one in the route), Freyja's letter before the
  scroll, Thiollier's Concoction and Moore's Black Syrup before the charm breaks, the Dragon Communion Priestess,
  Igon, Jolán and the two Irises, Seluvis's Potion (Dung Eater puppet now, Nepheli puppet and the Mending Rune of the
  Fell Curse next journey; puppet costs 5 Starlight Shards; do it before the Fingerslayer Blade), Boggart, Warrior Jar
  Shard (only if Alexander is fought before Farum Azula), Millicent's two endings, Mohg's Nihil.
- Reworded: the note on the Endings step (it read as if Ranni's sign came before the Three Fingers).
- Not found on the saved pages, left as written: "invade Varré before killing Mohg" (harmless order), Gideon's
  dialogue after the expansion, "exhaust Millicent's dialogue without landing on her".

## UPDATE 24 (2026-12-18): no wiki text is dropped by length any more
- Owner asked whether the 3,000-character limit of UPDATE 22 wipes walkthrough steps. It did: 74 stops lost about
  111,000 characters, some of it real navigation (Fringefolk Hero's Grave: the two Stonesword Keys, the chariot).
- The limit is gone. A stop keeps every paragraph of its wiki text. Only the old narrow rule still leaves a paragraph
  out: base game, a paragraph that names nothing of this chapter but something of another chapter's.
  (Widening that rule to the section's "nearby" things was tried and dropped: it removed useful paragraphs.)
- Long text is folded, not cut: a stop with more than 2,200 characters gets "show": [from, to) in route.json, built
  around the paragraphs that name its things (about 1,500 characters). The app shows those and folds the rest under
  "The way here · n paragraphs" above and "More from the wiki · n paragraphs" below (details.guide.wfold). 125 stops.
- Checked: the built text equals an unlimited build paragraph for paragraph; npm test, five browser tests, all 1,423
  steps opened without a page error; both folds looked at open and closed on a phone-sized screen.

## UPDATE 25 (2026-12-19): phases 1-3 of PLAN.md closed out; first parts of 5 and 6
- Owner: "go finish the phases", then "can't you work on a few phases in parallel?" Two forks ran beside the main
  session (validator; app features). Nothing is live: branch rework/2.0 only.
- Titles (build-journey.mjs, make): place first, then the thing: "Fort Faroth · Radagon's Soreseal +1". The place is
  the map's named location at the spot if the wiki section speaks of it, else the stop's grace, else the wiki heading
  (a heading that is a sentence stays in the line below the title). Buy/farm-only stops say "Farm: ..." / "Buy: ...".
- Expansion: Belurat (up to the Dancing Lion) and the Enir-Ilim climb (up to Leda's fight) are wiki-led now (PILOT
  option "until"). Tried and reverted, with the reason in the file: Jagged Peak, Ellac River.
- Side entries (bosses/people the wiki lists without walkthrough text) follow the stop that names them, only ever later.
- Carian Study Hall is in SKIP (Ranni's quest order); the Carian Inverted Statue has its own stop rm:w23-45:statue.
- Phase 2, tools/reconcile.mjs -> data/reconcile-report.txt, data/gates-auto.json: every objective against the wiki's
  acquisition text (marker line, cards.json "where"): method, "after defeating / dropped by <boss>" orders, conditions.
- Phase 3, tools/validate-route.mjs (+ tools/test-validate.cjs, in npm test) -> data/validation-report.txt; hand table
  data/gates.json (40 rows, each with its wiki sentence). 0 hard failures.
- build-journey.mjs 2b reads both gate tables and moves a thing behind its gate (first later stop it lies at, else an
  own stop "after:..."): 85 things. Order of a full rebuild: ..., build-journey, reconcile, build-journey (converges
  after one round; check with md5 of route.json).
- build-journey.mjs 2c: "closes" on 11 points of no return (Godrick, Radahn, Ranni's blade, Morgott, Rykard, Rold lift,
  Mohg, Messmer, Leda's fight, Forge of the Giants, Maliketh), read from the sheet's missable notes. The app shows a
  red "Point of no return · x of y secured" panel on that step with jump rows.
- App (fork): Settings text size + OLED black; map full screen, legend, own pins; note per step; "Later" return
  visits. Legend opens below the map on a phone (owner: it covered the map). New suite tools/test-ui2.mjs.
- Checked: npm test, six browser suites, sweep of all 1,412 steps (0 mismatches, 0 page errors), old saves 300/700.
- Open in the reports: 12 wiki orders across chapters not auto-moved (reconcile C), 19 "there and straight back",
  30 chapters with long jumps, 21 same-name pairs, 35 drops with an ambiguous boss. Not started: journey optimizer
  (phase 4), profiles, collection filters, farming assistant, walking paths, clustering, floor maps.

## UPDATE 26 (2026-12-19): profiles, collection filters, map route line / numbers / clustering
- Owner: "go, do the profiles, filters and map work in parallel". Two forks on app/app.js at once (exact-string
  replacement only, own regions), merged and verified in the main session. Branch rework/2.0 only; nothing live.
- tools/build-profiles.mjs -> app/data/profiles.json { story: [step ids], ach: [marker indices], note }. Run it after
  build-journey. Achievements: the 67 bosses and legendary things on the sheet's achievements page (all matched).
  Story: steps holding a boss the wiki's Game Progress Route names (first name counts: "Fight Margit"; of a name the
  map uses more than twice, the first the route meets), Starting Out, Endings, the points of no return, and the
  expansion's remembrance bosses: 77 steps. Weak spot: the wiki's route is broad, so Story includes field bosses it
  names (Night's Cavalry, Erdtree Avatar) and lacks Gideon, whom it does not name.
- App: Settings -> Completion profile (Story, Achievements, Completionist = default and old behaviour, Absolute 100%,
  Custom by category). Switching keeps every tick, note and history; position is remembered per profile (S.prof,
  S.pcur). Out-of-profile stops are skipped by Next and dimmed in Jump to.
- Collection: chips Missable, Farmable, Purchasable, Boss reward, Quest reward, Base game, Shadow of the Erdtree,
  Second journey (S.cf, S.cfs), combinable with the existing selects.
- Map: dotted line previous -> this -> next stop when you walk it (same map, no travel, <= 320 px), a travel symbol
  otherwise; number badges on a step's things matching the list; count bubbles in the "show everything" layer.
- sw.js: cache tarnished-shell-v7, data/profiles.json in the shell.
- Known gaps: the "N open" chip and "To do x of y" still count all objectives under any profile; Custom does not add
  story stops; the route line is straight between stop anchors.
- Checked: npm test, eight browser suites (test-app, -fixes, -drops, -forget, -extra, -ui2, -map2, -profiles), sweep of
  all 1,412 steps, old saves 300/700.

## UPDATE 27 (2026-12-19): profile gaps, Journey 2 plan, farming assistant
- Owner: "fix the profile gaps then optimizer and farming in parallel", "merge and push when the workers are done".
- Profiles: "To do x of y" counts the profile's things; Custom walks the story stops too; Story is 68 stops (a boss
  name the map uses more than twice is out unless the wiki page names it by first name). Gideon is still not in Story:
  no saved page names him as required.
- Journey 2 plan (app.js: showPlan, J2ALT, planData, renderPlan; no data file): read-only page from Jump to and from
  the Endings / NG+ steps. Alternate rewards (personal: ticked ones drop out, a swapped branch lists the counterpart),
  remembrance rewards against the ten duplications, and what is still missing per chapter, with "Closed this journey"
  for stops behind a passed point of no return. J2ALT is a hand-written pairing of 12 things read from journey.cjs's
  advice lines; three pairs are a reading, not an explicit line (Mending Rune / Omen Set, Millicent's Prosthesis /
  Rotten Winged Sword Insignia, Florissax's rewards / Flowerstone Gavel). Duplications are a count, not a map.
- Farming (tools/build-farm.mjs -> app/data/farm.json, run after build-journey; raw/farm/discovery.html is the wiki's
  Discovery page, the only source of the formula BD / (1 - B + BD)): Collection -> "Farming". 278 farmed things, 219
  with an enemy read from their own sentence (82 enemies), 34 with a rate the wiki states, 59 under "enemy not named".
  Session list in S.fsess. Enemy names are not hand-merged ("Raya Lucarian Soldier" / "Raya Lucaria Soldier").
- sw.js: cache tarnished-shell-v8, data/farm.json in the shell.
- Checked: npm test, ten browser suites (the eight before plus test-farm, test-journey2), sweep of all 1,412 steps,
  old saves 300/700.

## UPDATE 28 - quests, progress, characters (2026-12-19)

- Weak spots fixed: J2ALT pairs Mending Rune of the Fell Curse with the Dung Eater Puppet (saved Dung Eater page), not
  the Omen Set. "Closed this journey" no longer counts graces and maps when the warning names nothing. build-farm.mjs
  merges enemy spellings (ALIAS): 80 enemies. Still open: 59 farmed things with no named enemy, duplications are a
  count, Gideon is not in Story (no saved source).
- Quest stages (tools/build-quests.mjs -> app/data/quests.json, run after build-extra; 52 quests, 587 stage lines from
  raw/redmaw/questlines.html): Quests tab shows per quest the state, next stage, where the person is, "Show on map",
  the route step, deadlines, "Mark closed" and undo. Save keys in S: qf, qchoice, qhist, qoff, qfail. Five people have
  no marker; deadline text is the sheet's wording; the sync with ticks runs when the Quests tab opens.
- Progress screen (tools/build-trackers.mjs -> app/data/trackers.json from raw/trackers/*.html; app.js: TRACK,
  showProg, renderProgress, S.recent): read-only dashboard (walkthrough position, things missing per category, need
  another journey, recent steps) and trackers for Scadutree Blessing, Revered Spirit Ash Blessing, Golden Seeds,
  Sacred Tears, Bell Bearings with the next steps on the route. Markers sum to 49 fragments / 24 ashes, one short of
  the wiki's maximum each; five bell bearings are unmatched.
- Characters (Settings): several characters, each a whole-S snapshot. Keys: tarnished-route-v2 stays the active
  character (old saves load unchanged), tarnished-route-chars (index), tarnished-route-char:<id>,
  tarnished-route-auto:<id> (automatic backups). Download all characters / restore. The active character cannot be
  deleted. Spoiler controls (S.spoil) veil boss names and step text on the Route and Bosses screens only.
- sw.js: cache tarnished-shell-v9, data/trackers.json and data/quests.json in the shell.
- Rebuild order additions: ... build-farm -> build-quests (after build-extra) -> build-trackers.
- Checked: npm test, thirteen browser suites (adds test-progress, test-quests, test-characters), sweep of all 1,412
  steps (0 mismatches, 0 page errors), old saves 300/700. Not run: test-offline, test-update (live only).
- Not built: dungeon floor maps (no floor data or art in the saved sources). Release to main is the owner's call.

## UPDATE 29 - independent check and its fixes (2026-12-19)

Three fresh testers (no notes from the builder) went through the app by hand; everything they found that is listed
here was fixed, the rest is under "Open".
- Route content (tools/parse-walkthrough.mjs, new tools/debris.mjs, build-route*, build-journey, walk-image-places):
  wiki page furniture stripped (infobox, "Points of Interest" contents, speed-run and map link lines; 103 steps),
  sentence splitter no longer breaks at e.g./i.e./Mt./St., no space before punctuation, banners wider than 5:1 are not
  pictures, a warning goes only to the stop holding the thing its sheet line names (stops with a warning 150 -> 134,
  no-return stops 78 -> 68), a later visit to a wiki section keeps only the paragraphs naming its own things.
  Route is 1,408 steps (was 1,412). Five new hard checks in validate-route.mjs.
- Trackers: build-trackers.mjs matches each marker to its wiki location line and writes qty/pieces; 50 fragments from
  46 pickups, 25 ashes from 23. Run it after every data rebuild (depends on marker numbers).
- Materials: new tools/build-materials.mjs -> app/data/materials.json {name, qty, cat, drop} keyed by marker index,
  report in data/materials-report.txt; run after build-journey. 448 entries -> 279 materials.
- App: labels (pieces vs pickups, "Collection items missing" vs "Route objectives left in Journey 1"), NG+ "Coming
  soon" rows filtered, same-named rows told apart, names wrap, forget counters agree, tab taps close sub-screens,
  Back to Progress.
- Saves: corrupt or wrong-typed saves no longer stop the app; raw text kept under tarnished-route-rescue (last three).
  A stale second window no longer overwrites another character (re-read before every write, storage listener, notice
  with Reload). Restore of an all-characters file validates entries and keeps the previous set under
  tarnished-route-before-restore. Notes flush on pagehide. One-time upgrade notice (field upNote) for saves written
  by the old version; sessionStorage tarnished-route-msg carries notices across a reload.
- Back button: one history entry per open layer (card, picture, dialog, full-screen map, legend, Progress, plan,
  Collection group, material, quest); Back closes the top layer, leaves the app only at a tab's top level.
- Spoilers: one rule on every screen (stop ahead, boss ahead, unticked thing that is a veiled boss's drop or carries
  its name). Not veiled: the current step's own text, chapter names. Boss name matching uses a pattern list in app.js.
- sw.js: cache tarnished-shell-v10, data/materials.json in the shell.
- New suites: test-back, test-saves, test-spoilers, test-polish (17 browser suites in all).
- Checked on the merged tree: npm test, 17 browser suites, sweep of all 1,408 steps (0 mismatches, 0 page errors),
  old saves 300/700. Upgrade from the live version's save was tested by a tester before the fixes (all ticks kept).
- Open: dungeon intro stops still hold things from deeper in the dungeon (Margit on "Stormveil Castle"); the clean
  fix reorders 77 steps, parser variant saved outside the repo, not applied. "How to get to Volcano Manor" follows
  "The Volcano Manor". Some titles no longer match text now taken from the sheet (step 88). Offline: unvisited map
  areas are black. Large text only enlarges reading text. Text size/OLED/spoilers are per character. First load
  about 7.4 MB uncompressed. Dueling Shield marker 3804 is in no Collection list. Linked boss drops untick together
  (app.js syncDrops/toggle), left as is.

## UPDATE 30 - open items closed, released (2026-12-19)

- Route data: table-of-contents and infobox elements no longer contribute links when placing things; an intro stop
  keeps only what its own paragraphs name (Margit on "Boss: Margit", Godfrey's shade at Upper Leyndell, Placidusax
  before Maliketh). "How to get to Volcano Manor" exists once, before the manor. Sheet-filled stops are titled by
  place and thing; repeated titles 120 -> 81. Five markers take the category of their item page (Dueling Shield ->
  Weapons, Lost Ashes of War at Ruins of Unte, a Furlcalling Finger Remedy, Lamenter's Mask, Rock Heart).
  data/marker-names.json (written by build-journey) keeps tick names stable when sheet markers move: commit it.
  Route is 1,404 steps. Three things are listed "Nearby" rather than "Here" (Mending Rune of Perfect Order, an Elden
  Throne grace, a Domain of Dragons painting solution); still tickable.
- App: text size scales every font through --ts (0.875 / 1 / 1.1875). Text size and background are device-wide under
  localStorage tarnished-route-look {text, oled}; saves no longer hold text/oled. Spoilers stay per character.
  Offline: failed tiles are a muted square with "Map not saved for offline here", failed pictures a plain box.
- sw.js: cache tarnished-shell-v11.
- Checked on the final tree: npm test (22 hard checks at 0), 17 browser suites, sweep of all 1,404 steps
  (0 mismatches, 0 page errors), old saves 300/700.
- Open: 11 soft title findings; stops 721/722 keep headings not about their grace; Stormveil Main Gate grace comes
  late in its chapter; new objectives have no card picture; first load about 7.4 MB before compression.

## UPDATE 31 - everything open closed (2026-12-19)

- Route data: the three "Nearby" pickups are objectives again (hard check against data/here-baseline.json); every
  step title is unique (duplicate title = hard failure); about 30 graces moved to the stop whose text reaches them;
  every validator and reconcile finding is fixed or has a reason in data/validation-accepted.json (stale entries are
  reported); seven duplicate map records are aliases in tools/journey.cjs; "Lesser Golden Hippopotamus" has its own
  name; lead pictures prefer the stop's own paragraphs (99 changed); every warning starts with its thing.
  Route is 1,394 steps.
- Fetched wiki pages: tools/fetch-gaps.mjs -> raw/gaps/ (23 pages). Farming names an enemy for 276 of 278 things (the
  other two are pickups, flagged pick:1); data/farm-pages.json and data/boss-required.json are the extracts the
  builders read when raw/cards is absent (raw/cards and raw/index are junctions to untracked folders: never commit).
  Story includes Gideon and Base Serpent Messmer (70 steps). Bell bearings all matched. All 52 quests have a
  location (quests[name].where for Roundtable Hold people). tools/build-mausoleums.mjs -> app/data/mausoleums.json;
  the Journey 2 plan lists where to duplicate.
- Dungeon maps: tools/build-dungeon-maps.mjs -> app/data/dmaps.json, 70 wiki floor maps in app/dmaps/ for 18
  dungeons (sources in raw/dungeon-maps/sources.json); "Dungeon map" on 277 steps; the app works out which steps
  itself. Other dungeons have no floor map on the wiki.
- App: real map switcher plus separate markers button; first-run intro (save field intro); "X% walked"; Guides
  search ranked; map folded on phone list tabs (tarnished-route-look.listmap); quests tick at once; linked-drop note
  with Undo; Progress per profile; boss names to veil derived from the Bosses list; restore-all is all-or-nothing
  (tarnished-route-tmp:* during a restore); first screen no longer waits for cards/trackers/farm/materials; map fit
  keeps markers clear of the controls. Save fields ocat, mcat, mopen remember open groups.
- Toolbar icons: eleven painted icons app/icons/tab-*.png (image model note corrected above).
- sw.js: cache tarnished-shell-v13; mausoleums.json, dmaps.json and all icons in the shell; dmaps/ in the big cache.
- Build order after a route change: fetch-cards, build-profiles, build-farm, build-quests, build-trackers,
  build-materials, build-mausoleums, build-dungeon-maps.
- Checked: npm test (0 hard failures, 0 unexplained findings), 19 browser suites (adds test-dmaps, test-closeout),
  sweep of all 1,394 steps, old saves 300/700.
- What the sources do not have (not fixable from the wiki): floor maps for the other dungeons; pictures for the
  three Spectral Steed Regalia; a page for "Giantslab Firefly"; which of the two map records of Leather Leg/Arm Wraps
  is wrong; graces listed in a later chapter than a stop that passes near them (auto-move was wrong for about nine).
  ?step=N in the address is a 0-based index used by the tests.

## UPDATE 32 - graces settled one by one (2026-12-19)

- data/grace-moves.json: one row per grace that was listed later than a stop near it (184 rows: 72 move, 112 stay),
  each with a reason and a quoted source; build-journey applies the moves, folds stops left holding only a moved
  grace. Hard checks: a late grace without a row, a row the route does not show, a moved grace before a gate naming it.
- data/sheet-fixes.json: ten hand corrections of wrong sheet matches and order faults (Stormveil courtyard, Sealed
  Tunnel, Mohg's Shackle, Frenzied Flame Proscription, Unsightly Catacombs boss, Leyndell detour, Stormveil intro).
  data/gates.json "areas": nine gated areas; hard check that no stop inside one comes before the stop that opens it.
- "Nearest grace" names only a grace lit at an earlier step, within reach and not across a level or gate; no line when
  none qualifies.
- Route is 1,363 steps. tools/build-moved.mjs -> app/data/moved.json maps every stop id of an earlier release
  (commits listed in the tool: add each new release commit there) to the stop that took its place; app.js moves
  notes, bookmarks and "later" flags along. Run it after build-journey. tools/test-moved.mjs checks it.
- sw.js: cache tarnished-shell-v14, data/moved.json in the shell.
- Checked: npm test (0 hard, 0 unexplained), 20 browser suites, sweep of all 1,363 steps, old saves 300/700.
- Open, found in this pass: three sheet matches the saved text does not settle (rm:d8-31 fragment at an encampment
  matched to the Church District marker; rm:d9-2 fragment by the Moorth Ruins pond matched to "Recluses' River
  Upstream"; rm:d13-61 Message from Leda at Rauh Ancient Ruins East); some stops carry the name of a wiki section they
  are not at (e.g. Ravine-Veiled Village items under "Exploring Altus Plateau").

## UPDATE 33 - sheet matches and section headings (2026-12-20)

- data/sheet-picks.json (105 rows: sheet line -> marker, reason, quoted source) settles same-named markers: all 46
  fragment and 23 ash markers, Stonesword Keys, Golden Seeds, Tibia Mariners, Larval Tears. tools/sheet-places.mjs is
  the mechanical check (34 hits before, 0 now, hard). build-route-redmaw's count patterns had lost their backslashes
  ("x2" was never read): fixed.
- tools/headings.mjs: no title or sub-line is a wiki section heading; 158 titles and 531 sub-lines changed; the old
  section is kept in the hidden field `sect`. Hard checks: heading as title/sub-line, sub-line naming a place the
  stop is not at. build-dungeon-maps patterns follow the new sub-lines.
- Route is 1,365 steps. app.js: a stop you had been through that only changed its id stays walked (data/moved.json,
  ids no `was` carries). After every release add its commit to RELEASES in tools/build-moved.mjs.
- sw.js: cache tarnished-shell-v15.
- Checked: npm test (0 hard, 0 unexplained), 20 browser suites, sweep of all 1,365 steps, old saves 300/700.
- Not verified against a source line (matched by rule): Leyndell Stonesword Keys B/C/D, Stormveil keys A/B/C, the two
  sheet lines naming Mohgwyn's single key. About 50 sub-lines are wiki names for parts of a place with no map pin
  ("The Great Hall", "Upper Leyndell"): they stand as the wiki has them.

## UPDATE 34 - bosses in Fextralife's order (2026-12-20)

Owner's decision: "Put every boss in fextras order but note warnings if missable so i can skip the boss, dlc after
mohg stays"; no early rune boosts or overpowered-build detours; the Tree Sentinel note is the owner's wording.
- data/stages.json (stage order from raw/Game_Progress_Route.html, with hand overrides, each quote checked) and
  data/boss-order.json (190 base-game bosses: 147 placed by a page line, 43 by the region they are in). Hard check:
  no boss before a boss of an earlier stage; the DLC block after Mohg is the one exception. tools/progress-page.cjs
  reads the page.
- The completion sheet's early collecting tour is dissolved into the regional chapters. Tree Sentinel is step 10,
  directly after the Church of Elleh. Greyoll is in Dragonbarrow, after Altus. Rykard is at the Mt. Gelmir stage,
  the Shunning-Grounds after Farum Azula as the page has it.
- Boss order wins over protecting a missable: bosses that close something carry a first tip "You can skip this boss
  for now and come back: ..." (Godrick, Radahn, Rykard, Morgott, Mohg, Maliketh) and the `closes` list. Rykard closes
  stops that come later (Bernahl, the Volcano Manor contracts, Juno Hoslow); "Go back · Rykard" is the reminder stop.
  "Before the Fingerslayer Blade · Dung Eater Puppet" warns that the puppet needs an out-of-order trip to Leyndell or
  holding the blade; otherwise it falls to a later journey (J2ALT in app.js still assumes it is taken in Journey 1).
- 45 pieces of rune-farm / overlevelling advice stripped; hard check keeps them out. The items stay as objectives.
- Route is 1,367 steps; 121 stop ids gone, 126 new (moved.json carries notes, bookmarks, later flags, walked state).
- sw.js: cache tarnished-shell-v17.
- Checked: npm test (0 hard, 0 unexplained), 20 browser suites, sweep of all 1,367 steps, old saves 300/700.
- Open: Roundtable Hold stops are pinned at the map points of gestures learnt there (the Hold has no map record);
  the Dectus Medallion (right) pickup stays before the Amber Starlight trip in the Carian Study Hall chapter (no boss
  on that road); a few older placement quirks (e.g. "West Capital Rampart" in Weeping Peninsula).

## UPDATE 35 - shop wares no longer hold a step open; Boc before the Coastal Cave (2026-12-21)

Owner, playing on Absolute 100%: after the Tree Sentinel many things were "left open" although nothing was skipped
("its kales shop items"); and "Step 12 coastal cave talks about a boc that i havent encountered yet".
- app/app.js: `holdOf(s)` is what holds a stop open (the profile's `dueOf` without what is only sold there);
  `buyOf(s)` / `toBuy()` are the wares of merchants already visited. In Absolute 100% the wares still count for
  Progress and the Journey 2 plan, but not for the "open" chip, "N left open" on the button or the Left open list.
  A gold "N to buy" chip beside it opens "Still to buy", grouped by merchant stop with the price. Farm drops still
  hold a stop open in Absolute 100%. Saves are settled on load (a stop only wares held open becomes done).
- data/grace-moves.json: the Coastal Cave grace is listed at the stop that clears the cave (it was a stop of its own
  at step 12, right behind the Church of Elleh, with the cave's text). tools/build-journey.mjs: Boc's first place
  comes before the Coastal Cave (walkthrough: he is in the cave "ONLY IF YOU WERE ABLE TO FIND HIM AT HIS INITIAL
  LOCATION"), now step 18. Route: 1,366 steps.
- Also since UPDATE 34: the pill behind the selected bottom tab icon is gone (owner's request).
- tools/test-profiles.mjs checks the shop behaviour. sw.js cache v18; 78d24e7e added to RELEASES in build-moved.

## UPDATE 36 - compact step header (2026-12-21)

Owner: the step header took too much room on the phone. The title is smaller there, the area is shown only when it
adds to the title and chapter (`areaNew`), and the profile tag sits on the area line with the name only (its count
is in its aria-label, Progress and Settings). sw.js cache v19; de7ce747 added to RELEASES in build-moved.

## UPDATE 37 - slimmer Later / Next step buttons on the phone (2026-12-21)

Owner asked for it: 36 px high under 560 px width, smaller text. sw.js cache v20; 457225f9 added to RELEASES.

## UPDATE 38 - header and footer slimmer again on the phone (2026-12-21)

Owner: "slimmer". Under 560 px: title 17 px, header about 82 px high, Later / Next step 30 px, footer about 60 px.
sw.js cache v21; 3a2363bc added to RELEASES.

## UPDATE 39 - caves walked in one go, titles without a counter, step row on one line (2026-12-21)

Owner: "On step 15 the middle part looks broken, also it sends you to groveside cave without fighting the boss then
coming back later fix both"; "Why does it say shield +8 remove the +8".
- Caves: Groveside, Murkwater, Earthbore and Rivermouth Cave, Caelid and War-Dead Catacombs had a stop with only their
  first steps (grace, first pickup) several stops before the stop that clears them. data/grace-moves.json rows with
  `whole: true` fold such a stop into the cave's own (a row may name another thing than a grace: `cat`). The graces of
  Tombsward and Murkwater Catacombs moved to the stop that walks them. The Wyndham Catacombs grace stays early (at the
  entrance, next to the ruins). Boc's first place no longer lands inside the Limgrave Tunnels. Route: 1,359 steps.
- Titles: the " +N" that counted what else a stop holds is removed in tools/build-journey.mjs before titles are told
  apart; a "+1" that belongs to an item's name stays.
- Step row: with both chips ("open" and "to buy") it wrapped at 360 px. It never wraps now; the word "walked" is dropped
  under 560 px when both show. tools/test-profiles.mjs measures it at 320 and 360 px.
- sw.js cache v22; e0bfa481 added to RELEASES.

## UPDATE 40 - Murkwater Cave with Patches and both gestures is step 25 (2026-12-22)

Owner: "step 25, grovel for mercy should be the patches bossfight with instructions on how to get to the cave and how to
get both gestures".
- tools/build-journey.mjs, block "Murkwater Cave": the way there (Nerijus), the cave, Patches, the room and both
  gestures are one stop behind the Church of Dragon Communion, with written directions; the wiki's paragraphs are
  folded below them. The Armorer's Cookbook [1] is listed at the Murkwater Coast stop, now right before the catacombs.
- data/sheet-fixes.json: the two gesture pins sit at Patches (they were at a ruin by Agheel Lake). Ticks keep their key.
- Route: 1,356 steps. sw.js cache v23; 15330e32 added to RELEASES.
- Owner: "dont overtest things". Match the checks to the size of the change.

## UPDATE 41 - Bloody Finger Nerijus is a step of its own (2026-12-22)

Owner's wish: Nerijus, Reduvia and the Furlcalling Finger Remedy are step 25, Murkwater Cave with Patches is step 26.
Route: 1,357 steps. sw.js cache v24; a7851ccc added to RELEASES.

## UPDATE 42 - Waypoint Ruins in the right order (2026-12-22)

Owner: just go to the ruins and Sellen. Sellen was listed before the Mad Pumpkin Head who guards her. Now: 27 boss, 28 Sellen
(cellar grace, Nod In Thought), 29 Glintstone Staff, 30 Greataxe. The staff stays: its spot below the ruins is the only
guaranteed one, elsewhere it is a 2% drop at Caria Manor. sw.js cache v25; 08ad94c3 added to RELEASES.

## UPDATE 43 - Battle Hammer moved to Leyndell (2026-12-22)

Found by the owner: the Murkwater Catacombs boss only drops the Engvall ashes. The Battle Hammer (pre-1.03 drop there) is listed
with the Duelist Greataxe near the Leyndell colosseum. Its old tick is not carried over, since it came with the wrong boss.
sw.js cache v26; efb7c382 added to RELEASES.

## UPDATE 44 - directions for step 33 (2026-12-22)

The owner came along the river and could not find the cookbook. Step 33 is "Armorer's Cookbook [1] and Murkwater Coast" with
directions from the Agheel Lake North grace over the high ground. sw.js cache v27; 21b297bc added to RELEASES.

## UPDATE 45 - boss drops are no stops, paintings are a category (2026-12-22)

Owner: a stop that only holds what a boss drops is an auto collect, remove it and all like it; paintings get a category of their
own and their reward is a step only once its region is discovered.
- tools/build-journey.mjs, "what a boss drops is no stop of its own": 15 stops folded into the boss's stop, their text follows
  there. Lamenter and Red Bear moved to the stop that tells the way to them.
- Category "Paintings" (10), icon app/icons/painting.png. MK.wasCat carries ticks saved under Key Items (app.js). The three
  "Painting Solution" markers are Locations.
- "a painting's reward comes after the painting": Incantation Scarab, Warhawk Ashes, Fire's Deadly Sin and Serpent Crest Shield
  were listed before their painting; each is a stop of its own behind it now (behind the dungeon for Stormveil and Leyndell).
- Route: 1,345 steps. sw.js cache v28; dfab2129 added to RELEASES.

## UPDATE 46 - Dragon-Burnt Ruins in one stop (2026-12-22)

Owner: the Twinblade belongs in step 34 with the Stonesword Key. Route: 1,344 steps. sw.js cache v29; f5c5fb22 added to RELEASES.

## UPDATE 47 - Yura after Nerijus and Patches (2026-12-22)

Owner's wish: 24 Nerijus, 25 Murkwater Cave with Patches, 26 Yura's second place (it was step 36). Shipped together with UPDATE 46.

## UPDATE 48 - Calm Down! is part of the Patches step (2026-12-22)

Owner's wish: all three gestures of Patches in step 25. The Bloodstained Dagger that lay "nearby" the old stop is an objective of the
stop that walks that area in the Weeping Peninsula. Shipped together with UPDATE 46 and 47.

## UPDATE 49 - Stormhill Evergaol after the Stormgate (2026-12-22)

Owner's wish: the evergaol next to the Arrow's Reach Talisman is step 38 with its boss (was two stops, 43 and 62). The wiki section about
the Stormveil Crucible Knight, wrongly shown at this boss, moved to the Stormveil stops. sw.js cache v30; 6a03e199 added to RELEASES.
Step 37 has the owner's own directions to the gate tower. Shipped together.

## UPDATE 50

Crossed Legs, Dozing Cross-Legged, Erudition and Calm Down stood in the route twice (map marker and sheet marker). The copies are aliases now (`MK.alias`, block "one gesture, one tick" in tools/build-journey.mjs); old ticks carry over. The Stormfoot Catacombs notes are gone from the evergaol stop. RELEASES has 6df97562, cache v31.

## UPDATE 51

Stormfoot Catacombs is one stop with a written guide (block "the Stormfoot Catacombs in one stop" in tools/build-journey.mjs); the other dungeons are still split. RELEASES has 2acc9635, cache v32.

## UPDATE 52

Every small dungeon is one stop: data/dungeon-stops.json (title, stops in walking order, paragraphs kept below the fold), applied by the block "a dungeon is one stop" in tools/build-journey.mjs. Things filed under a dungeon they are not in went to their own place (block above it). The Castleward Tunnel grace is on Margit's stop. Legacy dungeons stay split. RELEASES has 54918927, cache v33.

## UPDATE 53

Recusant Henricus (Hammer Talisman) comes right before Duelist's Furled Finger (block "Recusant Henricus on the way to the colosseum" in tools/build-journey.mjs). RELEASES has 11534d06, cache v34.
