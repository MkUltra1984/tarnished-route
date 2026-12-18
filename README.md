# Tarnished Route

A map and completion guide for Elden Ring and Shadow of the Erdtree. The app stores progress in the browser and uses local route data and assets.

## Start here

- [Development plan](PLAN.md) describes the proposed 2.0 features and eight implementation phases. Start with the Gravesite Plain pilot.
- [Route review](ROUTE-REVIEW.md) explains the working build, Journey 1 and NG+ choices, verified checks and remaining limitations.
- [Earlier handoff](HANDOFF.md) records the original design and project history.

## Run and test

From the repository root, run `python3 -m http.server 3000 --bind 127.0.0.1 --directory app` and open <http://127.0.0.1:3000/>. Run `npm test` with Node.js to check the assembled route.

## Notes for contributors and AI assistants

The numbered checklist starts with `app/data/route.json` and `app/data/markers.json`. The browser calls `planJourney` in [app/journey.js](app/journey.js) before displaying the route. Inspect the transformed steps when investigating incorrect objectives. Display numbers can change. Preserve stable IDs and saved marker keys when moving steps.

[tools/test-journey.cjs](tools/test-journey.cjs) checks the same transformation. Add a regression test when fixing a misplaced item. Distance alone cannot verify access across floors, quest stages or locked doors.

[tools/guides.py](tools/guides.py) builds the Fextralife reading library separately from the numbered route. The full switch to Fextralife-led routing is planned in [PLAN.md](PLAN.md).
