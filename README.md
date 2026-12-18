# Tarnished Route

A map and completion guide for Elden Ring and Shadow of the Erdtree. The app stores progress in the browser and uses local route data and assets.

## Start here

- [Development plan](PLAN.md) describes the proposed 2.0 features and eight implementation phases. Start with the Gravesite Plain pilot.
- [Route review](ROUTE-REVIEW.md) explains the working build, Journey 1 and NG+ choices, verified checks and remaining limitations.
- [Earlier handoff](HANDOFF.md) records the original design and project history.

## Run and test

From the repository root, run `python3 -m http.server 3000 --bind 127.0.0.1 --directory app` and open <http://127.0.0.1:3000/>. Run `npm test` with Node.js to check the assembled route.

## Notes for contributors and AI assistants

The route the app shows is built, not computed in the browser: `node tools/build-journey.mjs` turns the completion sheet's order (`data/route-redmaw.json`, `data/markers-base.json`) into `app/data/route.json` and `app/data/markers.json`. [tools/journey.cjs](tools/journey.cjs) holds the two-journey plan and hand corrections; the `PILOT` list in [tools/build-journey.mjs](tools/build-journey.mjs) names the chapters rebuilt in the wiki walkthrough's order (so far Gravesite Plain). Display numbers can change. Preserve stable IDs and saved marker keys when moving steps.

`npm test` checks the built route. Add a regression line there when fixing a misplaced item. Distance alone cannot verify access across floors, quest stages or locked doors.

[tools/guides.py](tools/guides.py) builds the Fextralife reading library. The roadmap is [PLAN.md](PLAN.md); the latest state is the last update in [HANDOFF.md](HANDOFF.md).
