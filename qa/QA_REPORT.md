# MOBA alpha — headless browser QA re-verification

Re-run on December 26, 2026, 5:58–6:01 AM ET, against the rebuilt production build in `/workspace/MOBA/dist/`.
Script: `/workspace/MOBA/qa/run_qa.mjs`. Raw results: `/workspace/MOBA/qa/qa_results.json`.
Previous run: `/workspace/MOBA/qa/previous/`.

The browser was headless Chrome with SwiftShader at 1280×720. Before every gameplay screenshot, the script waited for GLB requests to finish and for the expected models to appear in the scene. All 49 automated checks passed.

## Summary

| Requirement | Result | Evidence |
|---|---|---|
| Build | PASS | `npx tsc --noEmit` and `npm run build`: exit 0, 0 errors. |
| 1. Zero errors and clean 60 fps rendering | FAIL (performance only) | All console, page, and network error counts are now zero. Software-rendered FPS remains 1.46–3.20. |
| 2. All 3 modes playable | PASS | Correct lanes and teams; right-click movement and 12/12 Q/W/E/R casts worked, and all 12 immediate repeat casts were blocked by cooldown. |
| 3. 15 unique champions | PASS | 15/15 selectable; 15 unique names, 15 unique weapons, 60 unique abilities. Supplemental simulation: 60/60 abilities cast successfully. |
| 4. Forest monsters destroy transport trucks | PASS | First-wave forest monsters destroyed a real GLB supply truck at 49.63 s. The apex behemoth also loaded and damaged a convoy later in a separate match. |
| Real Meshy models | PASS | 17/17 registered models loaded as textured GLBs through the production browser loader. |

## Console and network

| Test | console.error | pageerror | HTTP 404 | HTTP 200 GLB loads |
|---|---:|---:|---:|---:|
| Champion select | 0 | 0 | 0 | 0 |
| 2v2 | 0 | 0 | 0 | 4 |
| 3v3 | 0 | 0 | 0 | 5 |
| 5v5 | 0 | 0 | 0 | 7 |
| Convoy siege (2v2) | 0 | 0 | 0 | 5 (4 champions + supply truck) |
| Apex behemoth (supplemental 5v5) | 0 | 0 | 0 | 9 (7 champions + supply truck + behemoth) |
| Remaining models (supplemental loader check) | 0 | 0 | 0 | 8 |
| **Total** | **0** | **0** | **0** | **38** |

All 38 GLB responses completed successfully and covered 17 unique files. There were also 0 browser resource-error logs, 0 other HTTP errors, and 0 failed network requests. The previous run had 150 HTTP 404s.

The initial champion requests for the two supplemental matches were originally labeled with the underlying mode. The saved results reassign those requests to the correct match, and the script now labels these matches from startup.

## Modes

| Mode | Lanes | Blue / red | Right-click movement | Q/W/E/R remaining cooldown after cast (s) |
|---|---|---|---|---|
| 2v2 | 3 | 2 / 2 | 2.80 m | Q 5.4, W 10.9, E 8.5, R 54.9 |
| 3v3 | 3 | 3 / 3 | 2.75 m | Q 4.4, W 10.5, E 8.9, R 60.0 |
| 5v5 | 4 | 5 / 5 | 2.85 m | Q 5.5, W 11.0, E 9.5, R 60.0 |

The 3v3 camera pan, mouse-wheel zoom, HUD, and minimap click also worked. HUD checks passed in all three modes.

## Models and convoy siege

- Every champion in the three mode tests used its own textured GLB: 4 in 2v2, 6 in 3v3, and 10 in 5v5. Kaelen, for example, rendered with 8,000 triangles.
- Both first-wave supply trucks used `supply_truck.glb` (6,500 triangles). The blue truck is visible in `05_convoy_siege.png`.
- The first siege in 2v2 began with convoys at 30 s and four briar stalkers at 33 s. All four monsters reached mid lane.
- Blue truck `convoy-164` dropped from **1400 HP to 0**. Monsters dealt **880.12 damage in 25 hits**, starting at 42.73 s; a champion dealt the other **519.88 damage in 7 hits**. `monster-238` landed the final hit at **49.63 s**. The HUD recorded **“ALLIED CONVOY DESTROYED — Blue convoy destroyed!”** and the destroyed counter became 1.
- The apex behemoth spawns naturally only at **180 s**. A separate 5v5 match was advanced to that time. `monster-4329` used `apex_behemoth.glb` (7,410 triangles) and is visible in `08_apex_behemoth.png` and `07_meshy_closeup.png`.
- From 189.07 s to 201.13 s, the behemoth hit blue convoy `convoy-3402` **7 times for 1,680.07 damage**. That convoy was destroyed at **204.67 s**, but the final blow came from red champion `red-1`, and this was the third-wave siege convoy rather than the first supply truck. Every convoy type currently loads the `supply_truck` GLB.
- The regular briar stalkers and timber golems still use procedural models; only the apex behemoth has a monster GLB.

Because rendering was slow, siege and behemoth tests advanced the browser simulation with additional 1/30 s steps. No unit health or spawn times were changed. Performance samples were taken separately.

## Performance

| Test | FPS | Average frame | Draw calls | Triangles | Previous FPS / draw calls / triangles |
|---|---:|---:|---:|---:|---|
| 2v2 | 2.67 | 373.90 ms | 458 | 120,734 | 3.59 / 488 / 88,716 |
| 3v3 | 1.46 | 685.37 ms | 407 | 159,699 | 3.51 / 448 / 124,383 |
| 5v5 | 3.00 | 333.68 ms | 530 | 256,389 | 2.66 / 591 / 201,237 |
| Convoy siege | 3.20 | 312.50 ms | 766 | 155,666 | Not measured |

WebGL2 remained active without context loss. Draw calls decreased in all three mode tests, while triangle counts increased with the real models. These are short samples under software rendering on a shared machine and do not measure hardware-GPU performance. The game limits each frame to 0.1 s, so low frame rates also slow down game time.

## Map edge

**Partially improved.** The scene now uses background and fog color `#131d2b`, fog from 110 to 360, and an edge-fade mesh. Screenshot pixels outside the map changed from RGB (11, 20, 32) to RGB (19, 29, 43), and the boundary blends more softly. However, `06_map_edge.png` still shows more than half the view as an empty, dark, uniform area.

## Remaining visual issues

1. Champions are small and fairly dark, even at the camera's closest zoom (0.65). The Nexus can also hide the player near the base.
2. The model manifest notes that several champion meshes lack their signature weapons, including Vespera, Bramwell, Sera, and Jettrix.
3. A dark checkpoint arch crosses over the truck during the first siege (`05_convoy_siege.png`).
4. The behemoth is partly obscured by trees in the close-up, and its health bar extends above it.
5. HUD cooldown numbers still overlap bright ability icons.
6. Mode selection and champion selection remain separate screens; 9 of 15 champion cards are fully visible at 1280×720.

## Screenshots

All files below are fresh 1280×720 PNGs.

- `/workspace/MOBA/qa/01_champion_select.png`
- `/workspace/MOBA/qa/01_mode_select.png`
- `/workspace/MOBA/qa/02_mode_2v2.png`
- `/workspace/MOBA/qa/03_mode_3v3.png`
- `/workspace/MOBA/qa/04_mode_5v5.png`
- `/workspace/MOBA/qa/05_convoy_siege.png`
- `/workspace/MOBA/qa/05a_monster_spawn.png`
- `/workspace/MOBA/qa/05b_convoy_destroyed.png`
- `/workspace/MOBA/qa/06_map_edge.png`
- `/workspace/MOBA/qa/07_meshy_closeup.png` — behemoth and truck
- `/workspace/MOBA/qa/07a_meshy_champion_closeup.png` — Kaelen; retaken in a short separate browser session with the player repositioned into open ground, which also recorded no errors
- `/workspace/MOBA/qa/08_apex_behemoth.png`

The QA servers and browsers were shut down. No game source files were changed.

## Feature Wave QA

Run on December 26, 2026, around 7:02–7:08 AM ET, against the production build in 3v3.
Script: `/workspace/MOBA/qa/run_feature_wave_qa.mjs`. Raw results: `/workspace/MOBA/qa/feature_wave_results.json`.

| Check | Result | Evidence |
|---|---|---|
| Build | PASS | `npx tsc --noEmit` and `npm run build` exited with 0 errors. |
| Zero errors | PASS | 0 HTTP 404s, 0 `console.error`, 0 `pageerror`, 0 browser resource errors, and 0 failed requests. |
| Manifest and new models | PASS | Both source and built manifests declare 22 unique valid models, and all 22 files exist. All five new mob models loaded in-game with HTTP 200. |
| Shop and inventory functionality | PASS | P opened and closed the shop; purchases deducted gold, appeared in the six-slot bar, and the potion hotkey worked. |
| Shop layout | FAIL | At 1280×720 the open shop covers nearly all of the bottom HUD item bar, and lower shop cards are clipped. |
| Lane mob loading, tints, and rings | PASS | Third-wave regular and elite mobs used their Meshy models, with blue/red tints and ground rings. |
| Lane elite visual scale | FAIL | Elite data says 1.45×, but regular and elite mobs both rendered 1.2 m tall. |
| Forest mobs | PASS | Stalker, golem, and shaman loaded their Meshy models with the expected scale values. |
| Stealth bushes | PASS | Player stealth feedback, enemy hiding, and revealing all worked. |

### Network counts

The full run recorded **22 HTTP 200 GLB loads** (11 unique files), **0 HTTP 404s**, **0 console.error**, and **0 pageerror**.

| New model | HTTP 200 loads in full run |
|---|---:|
| `lane_minion.glb` | 2 |
| `lane_elite.glb` | 1 |
| `forest_stalker.glb` | 1 |
| `forest_golem.glb` | 1 |
| `forest_shaman.glb` | 1 |

The mob screenshots were retaken in separate shorter runs to find a clearer location. The final retake recorded 11 HTTP 200 GLB loads, including one for each of the five new models, and again 0 errors and 0 404s.

### Shop

- The shop displayed 10 cards: 8 permanent items and 2 potions. Starting gold was about 502, while the cheapest permanent item costs 700, so the test set the player's gold to 2000.
- Windstrider Boots: 2001.0 → 1301.4 gold (700 cost, offset by about 0.4 passive gold).
- Two Healing Potions: 1301.4 → 1251.8 → 1202.2 gold (50 each, with passive gold).
- Slot 1 showed Windstrider Boots; slot 2 showed two Healing Potions. All six HUD slots were present.
- Player HP was set to 272 to test healing. Pressing **2** reduced the potion stack from 2 to 1 and immediately raised HP to **372**. After 4.2 seconds of game time, HP was **680/680**.

### Mobs

- Lane waves spawned at 3.03 s, 28.00 s, and 53.03 s. The third wave contained **36 regular minions and 6 elites**, 21 units per team. All used textured GLBs. Blue and red ground rings used `#2f7dff` and `#e23b3b`.
- The elite ring is larger, but the elite model itself is not. `src/main.ts` requests a larger target height when loading the elite, then passes it to `normalizeAndAdaptRig()` without that height; `RigAdapter.ts` normalizes every minion to the 1.2 m minion preset.
- Forest models: `forest_stalker` scale 1.5 (rendered height 4.8 m), `forest_golem` scale 1.95 (6.04 m), and `forest_shaman` scale 1.65 (5.28 m). The golem first appeared with the second forest wave at 93 s.
- For the screenshots, a sample of naturally spawned mobs was repositioned together so both teams and all forest types could be seen at once. Bots were disabled during these tests, and match time was advanced with normal simulation steps.
- In the full run, the forest scene measured 1.4 FPS, 511 draw calls, and 780,903 triangles under SwiftShader.

### Stealth bushes

- The 3v3 map has 16 bushes. The test used `bush-river-se` at (15, 15), radius 4.125 m.
- The player right-clicked into the bush and walked there. The HUD showed **“STEALTHED — hidden in bush”**, and the player's material opacity changed from 1 to **0.48**.
- With the player outside and a red champion placed inside the bush, the enemy's mesh and health bar were both `visible: false`.
- When the player entered the same bush, the enemy became `visible: true`. When both left, both were visible, the badge disappeared, and the player's opacity returned to 1.

### Bugs and visual issues

1. **Elite minion scale:** rendered elite height is 1.2 m, the same as a regular minion, despite the 1.45× data value.
2. **Shop layout:** the shop panel overlaps the bottom HUD, hiding most of the six-slot bar while the shop is open. The shop has its own inventory strip. At 1280×720, the lower cards and their Buy buttons are cut off by the shop footer, and potions require scrolling in the All tab.
3. **Stealth visibility:** tall grass almost completely covers the stealthed player. The STEALTHED badge also overlaps the ability upgrade buttons above the HUD.
4. **Mob readability:** lane minions are small, and the forest stalker is very dark. Forest mobs are several times larger than the champion.
5. **Scenery obstruction:** checkpoint arches, turrets, and trees can obscure mobs.

### Screenshots

- `/workspace/MOBA/qa/09_shop_and_items.png`
- `/workspace/MOBA/qa/10_lane_mobs_meshy.png`
- `/workspace/MOBA/qa/11_forest_mobs_meshy.png`
- `/workspace/MOBA/qa/12_stealth_bushes.png`

The QA servers and browsers were shut down. No game source files were changed.
