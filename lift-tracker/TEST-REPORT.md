# Lift Tracker V1 verification report

Verified on August 8, 2026. The automated browser run used the app at a real subdirectory URL (`http://127.0.0.1:4173/lift-tracker/`) rather than opening `index.html` as a local file, so IndexedDB and service-worker behavior were available.

## Test layers

- **18 deterministic progression tests:** all passed with Node.js and no installed packages.
- **IndexedDB harness:** 21 asynchronous CRUD/settings/meta/export/import assertions passed, plus a one-time-seed deletion regression check.
- **Browser workflow:** seeded targets, mobile rendering, save/reload, edit/delete, manual override, settings, JSON restore, export actions, offline fallback, and update activation were exercised in a real browser.
- **Static package audit:** all required files/references, UTF-8 decoding, JavaScript syntax, manifest fields, PNG dimensions, relative paths, service-worker scope guards/cache list, unique HTML IDs, and absence of application data-network calls passed.

## Requested acceptance cases

| # | Case | Result | Evidence |
|---:|---|:---:|---|
| 1 | Initial bench recommends 105 lb for 4×6 | Pass | Unit test and browser-rendered seeded card |
| 2 | Initial squat recommends 165 lb for 3×5 | Pass | Unit test and browser-rendered seeded card |
| 3 | Bench 105 lb 4×6 at RPE 8 recommends 110 lb | Pass | Unit test; browser save showed the 110 lb target immediately |
| 4 | Bench RPE 5 jump is no more than 10 lb | Pass | Deterministic cap test |
| 5 | Squat 155 lb 3×5 RPE 8 recommends 165 lb | Pass | Deterministic and browser checks |
| 6 | Missed compound prescription does not increase | Pass | Unit test; browser edit to 6/6/5/4 recalculated to repeat 105 lb |
| 7 | Cable fly 30 lb 2×12 recommends more reps | Pass | Unit test; restored browser record showed 30 lb for 2×13 |
| 8 | Cable fly 30 lb 2×15 increases load and resets reps | Pass | Deterministic test |
| 9 | Deadlift backoffs are rounded correctly | Pass | 255×5 at RPE 8 produced 265 lb top and 240 lb backoffs |
| 10 | Light squat stays easy | Pass | Unit band checks; browser showed 130 lb (78.8% of the 165 lb heavy-squat target) and RPE 6.5 prefilled |
| 11 | Reload preserves records | Pass | Browser save, full reload, and re-read from IndexedDB |
| 12 | Edit/delete updates recommendations | Pass | Browser edit changed the target to a repeat; deletion restored the seed-only target |
| 13 | JSON export/import restores records | Pass | Transactional DB harness for merge/replace; browser JSON merge restored a cable-fly record and recommendation |
| 14 | CSV is readable history | Pass | Browser export completed; audited columns include dates, names, weights, set reps, RPE, completion, recommendation, manual flag, cardio, and notes; UTF-8 BOM and formula-injection protection included |
| 15 | App opens offline after first online load | Pass | Local server was stopped; a browser reload still rendered Lift Tracker with no console errors |
| 16 | App works at a Pages-style subdirectory | Pass | Browser path was `/lift-tracker/`; all runtime references and PWA URLs are relative |
| 17 | Existing homepage remains unaffected | Pass | Deliverable contains only the `lift-tracker/` folder; worker path guard limits it to that folder |
| 18 | No workout data are sent or committed | Pass | Runtime audit found no `fetch`, XHR, WebSocket, or beacon calls in app/config/progression/database code; records use a uniquely named IndexedDB database |
| 19 | No horizontal phone scrolling | Pass | At a 360 px viewport, HTML/body scroll widths were 345 px; visual screenshot also inspected |
| 20 | Update behavior avoids obsolete-cache trap | Pass | Browser installed v1.0.0 cache, detected v1.0.1, displayed the update banner, activated only after the reload button, removed the banner, and preserved local metadata |

## Additional verified behavior

- Manual target override shows a **Manual** badge and **Use automatic** restores the engine target.
- Optional calf raises can be enabled and disabled without changing history IDs.
- Exercise-order controls are separate for each workout containing an exercise.
- RPE selectors contain every 0.5 step from 5 through 10.
- Deadlift entry separately records backoff weight, sets, reps, and completion; a 255 lb top set auto-prefilled 230 lb current backoffs and recommended 265 lb with 240 lb backoffs next.
- Seed records can be edited/deleted, and a one-time metadata marker prevents deleted seeds from returning on a later empty launch.
- JSON imports reject incorrect app/schema identifiers, missing/unknown envelope fields, invalid dates/timestamps, duplicates, non-JSON values, unsafe/deep structures, and oversized payloads.
- Both 192×192 and 512×512 icons are valid PNGs.
- The browser console contained no application errors during the final online and offline runs.

## Environment boundary

The Android-specific Chrome installation sheet/menu cannot be fully emulated in the desktop test browser. Installability prerequisites were verified structurally: HTTPS-compatible design, valid local manifest and icons, `display: standalone`, relative `start_url`/`scope`, a same-folder service worker, and a working install-prompt handler. The README uses the current official Chrome Android instructions for the physical-phone step.
