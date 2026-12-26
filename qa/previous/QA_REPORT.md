# MOBA alpha — headless browser QA

Run on December 26, 2026, 5:49–5:52 AM ET, against the production build in `/workspace/MOBA/dist/`.
Script: `/workspace/MOBA/qa/run_qa.mjs` (Chrome DevTools Protocol, headless Chrome, SwiftShader, 1280×720).
Raw results: `/workspace/MOBA/qa/qa_results.json`.

## Summary

| Requirement | Result | Evidence |
|---|---|---|
| Build | PASS | `npx tsc --noEmit`: exit 0, 0 errors. `npm run build`: exit 0, 40 modules transformed. |
| 1. Clean rendering and zero errors | FAIL | WebGL2 rendered without context loss. 0 console.error calls and 0 uncaught page errors, but 150 HTTP 404 responses, each logged by Chrome as a resource error. Software-rendered FPS was 2.66–3.59. |
| 2. All 3 modes playable | PASS | 2v2: 3 lanes, 2 blue + 2 red. 3v3: 3 lanes, 3 blue + 3 red. 5v5: 4 lanes, 5 blue + 5 red. Movement and all Q/W/E/R casts worked in every mode. |
| 3. 15 unique champions | PASS (data and gameplay) | 15/15 selected through the UI; 15 unique names, 15 unique weapons, 60 unique Q/W/E/R ability names. In-game 3D champions are still generic fallback models. |
| 4. Forest monsters attack and destroy transport trucks | PASS | In the browser 2v2 match, 4 monsters spawned in the jungle at 33.0 s, all reached mid lane, and a monster delivered the killing blow to the blue truck at 48.93 s. |

## Champions

Every champion card was clicked and its detail panel compared with `src/data/champions.ts` and the runtime game catalog: no mismatches. All 15 weapon styles are also unique.

A supplemental Node simulation cast all 60 abilities across all 15 champions against a nearby enemy: 60/60 succeeded. Browser keyboard casts covered Kaelen, Sera, and Jettrix.

Mode selection and champion selection are two separate screens. `01_mode_select.png` shows the three mode buttons; `01_champion_select.png` shows the champion roster. At 1280×720, 9 champion cards are fully visible and the remaining 6 require scrolling.

## Modes

| Mode | Lanes | Blue / red | Player | Right-click movement | Q/W/E/R |
|---|---|---|---|---|---|
| 2v2 | 3: top, mid, bot | 2 / 2 | Kaelen | 2.80 m | 4/4 cast |
| 3v3 | 3: top, mid, bot | 3 / 3 | Sera | 3.30 m | 4/4 cast |
| 5v5 | 4: top, upper-mid, lower-mid, bot | 5 / 5 | Jettrix | 2.85 m | 4/4 cast |

Lane counts were checked against game state and the lanes of turrets present in the rendered arena. Each successful cast started a cooldown, and an immediate repeat press was rejected as `cooldown` (12/12 casts, 12/12 repeat checks).

- 2v2 Kaelen: Sunfire Cleave, Radiant Aegis, Blazing Cyclone, Supernova Descent.
- 3v3 Sera: Comet Lance, Constellation Snare, Prism Orbit, Starfall Barrage.
- 5v5 Jettrix: Rail Piercer, Overclock Thrusters, Recoil Vault, Ion Cannon Lock.

In 3v3, the right arrow panned the camera, the mouse wheel changed zoom from 1.00 to 1.264, and clicking the center of the minimap moved the camera to (0, 0). The minimap was drawn (238 sampled colors). HUD, health, mana, and ability controls were visible in all mode screenshots.

The original run recorded three failed HUD checks because the test inspected the `[data-ref="play"]` wrapper, whose bounding box is empty. The HUD itself is visible in the screenshots. The script now checks `.cr-topbar`; the full run was not repeated for this test-only correction, so the raw JSON retains those three failures.

## Performance

Measured for about 2.5 seconds per mode without simulation acceleration.

| Mode | FPS | Average frame | p95 frame | Draw calls (avg / max) | Triangles | Live minions |
|---|---:|---:|---:|---:|---:|---:|
| 2v2 | 3.59 | 278.88 ms | 333.4 ms | 488 / 488 | 88,716 | 36 |
| 3v3 | 3.51 | 284.82 ms | 400.0 ms | 448 / 449 | 124,383 | 36 |
| 5v5 | 2.66 | 375.83 ms | 366.7 ms* | 591 / 594 | 201,237 | 48 |

*The 5v5 sample had only 7 frames, so its percentile is noisy.

These measurements use SwiftShader software rendering on a shared machine that was also running other Chrome processes. They do not establish performance on a hardware GPU, but 60 fps was not demonstrated here. The game caps each frame's delta at 0.1 s, so low frame rates also slow the simulation: during the 5v5 sample, 0.80 game seconds elapsed in 2.63 wall seconds.

## Convoy siege

Browser test in a fresh 2v2 match:

- 28.0 s: forest monster warning.
- 30.0 s: blue `convoy-166` and red `convoy-167` spawned on mid lane, each with 1400 HP.
- 33.0 s: four briar stalkers spawned at the North Woods and South Woods dens; they were visible in `05a_monster_spawn.png`.
- 42.73 s: first monster hit on the blue truck.
- 44.33–44.77 s: all four monsters reached mid lane (within 4.5 m of its center).
- 46.23 s: blue truck at 549.69 HP; HUD showed `BLUE 550 / 1400`.
- 48.93 s: `monster-236` dealt the final hit. Blue truck HP: **1400 → 0**, alive: false.
- HUD after destruction: **“ALLIED CONVOY DESTROYED — Blue convoy destroyed!”** The destroyed counter was 1 for blue. The red truck remained at 1400/1400.

Damage to the destroyed truck totaled 1400: monsters dealt **825.2 damage in 24 hits**, and red champion `red-0` dealt **574.8 damage in 5 hits**.

Because rendering was slow, the siege test supplemented normal browser frames by advancing the same browser match in 1/30 s steps. No units, health values, or spawn times were altered. The siege test took 66.91 wall seconds.

Code timing: convoys spawn at 30 s and monsters at 33 s, repeating every 60 s. When a convoy exists, monsters move directly toward the nearest truck rather than following their forest trail; the trail is used only when no truck is available.

Supplemental Node simulations also observed monster kills in all three modes, with some variation between runs. In one 240-second run per mode, the first 5v5 convoy wave was delivered before any truck was destroyed, and the first monster kill occurred at 116.4 s.

## Console and network

| Item | Count |
|---|---:|
| console.error | 0 |
| Uncaught page errors / exceptions | 0 |
| Console warnings | 0 |
| HTTP responses ≥ 400 | 150 |
| HTTP 404 | 150 |
| Chrome resource-error log entries | 150 (one per 404) |
| Other failed network requests | 0 |

All 150 404s were probes for missing `.glb` models: 54 in 2v2, 36 in 3v3, 48 in 5v5, and 12 in the siege match. The loader tries six locations per model before using a fallback. The production build contains no champion, minion, or monster GLB files. A manifest listing available models would avoid these requests.

## Bugs and rough edges

1. **Fallback champions:** The previously reported plain-white champions were not reproduced. All inspected champions used team colors: blue `#2f7dff`, red `#e23b3b`. They are still generic capsule figures, and every champion carries the same simple blade, so unique weapons are not visible in the 3D match.
2. **Map boundary:** The area outside the map is an empty, very dark navy background (`#0b1420`), visible from the starting base and more clearly in `06_map_edge.png`.
3. **Draw calls:** 448–591 average draw calls per frame, consistent with or higher than the Technical Director's ~478.
4. **Checkpoint arches obscure combat:** In `05_convoy_siege.png`, a dark checkpoint arch crosses directly over the truck and nearby monsters.
5. **HUD readability:** Cooldown numbers overlap the bright ability icons, making some numbers, especially W, harder to read. The 5v5 mode card also wraps the final word of its lane list awkwardly.
6. **Selection screen layout:** The requested single view containing both mode buttons and all 15 champions does not exist; modes and champions are separate steps, and the roster scrolls.
7. **Possible match balance:** In supplemental simulations where the player stayed idle, 2v2 ended in a red victory at 178.3 s and 3v3 at 188.3 s, much shorter than the 8–12 and 12–16 minutes advertised. This was not tested in a full browser match and may be partly due to the idle player.

## Screenshots

All are 1280×720 PNG files.

- `/workspace/MOBA/qa/01_champion_select.png`
- `/workspace/MOBA/qa/01_mode_select.png`
- `/workspace/MOBA/qa/02_mode_2v2.png`
- `/workspace/MOBA/qa/03_mode_3v3.png`
- `/workspace/MOBA/qa/04_mode_5v5.png`
- `/workspace/MOBA/qa/05_convoy_siege.png`
- `/workspace/MOBA/qa/05a_monster_spawn.png`
- `/workspace/MOBA/qa/05b_convoy_destroyed.png`
- `/workspace/MOBA/qa/06_map_edge.png`

The local server and the QA browser were shut down after the run. No game source files were changed.
