# MOBA Mechanics Reference Spec (LoL-Style 3D Alpha)

**Owner:** Fixer  
**Target Stack:** Three.js + Vite + TypeScript (`/workspace/MOBA/`)  
**Design Goal:** Authentic League of Legends feel—tight spacing, readable combat math, crisp turret/minion rules, and high-stakes **Forest Monster vs. Mid-Lane Transport Truck** convoy sieges—tuned for fast 10–15 min alpha matches.

---

## 1. World Scale & Map Geometry

Use **`1.0` Three.js world unit = `100` LoL units (~1 m)** so all classic LoL spacing translates cleanly without magic numbers.

| Mode | Lanes | Arena Size (u) | Base Radius | Lane Width (Mid / Side) | Jungle Corridor | Turrets / Lane |
|---|---|---|---|---|---|---|
| **2v2** | 3 lanes + Forest | `110 × 110` | `14 u` | `9.5 u` / `8.5 u` | `6.0 u` | 2 (Outer + Inhib) + 1 Nexus |
| **3v3** | 3 lanes + Forest | `125 × 125` | `15 u` | `10.0 u` / `9.0 u` | `6.5 u` | 2 (Outer + Inhib) + 2 Nexus |
| **5v5** | 4 lanes + Forest | `150 × 150` | `17 u` | `11.0 u` / `9.5 u` | `7.0 u` | 2 (Outer + Inhib) + 2 Nexus |

- **4-Lane 5v5 Layout:** Top, Upper-Mid (Convoy Highway), Lower-Mid (or Mid-South), Bot—with the **primary Convoy Highway** running straight SW↔NE through the center flanked by **North & South Forest Siege Dens** with 2–3 direct ambush trails into mid lane.
- **Fountain:** Radius `6.5 u` inside each base; heals `10% max HP/s`, restores `12% max Mana/s`, grants `+30%` homeguard MS for `4s` on exit.
- **Brush / Stealth:** Tall forest grass patches (`4×6 u` strips along river/lane edges); units inside are untargetable by enemy vision unless an enemy unit/ward enters the same brush or the unit attacks/casts.

---

## 2. Minion Wave Cadence & Lane Economy

- **First Wave Spawn:** `0:20` (compressed from LoL's `1:05` so alpha action starts immediately).
- **Wave Interval:** Every **`30s`**.
- **Composition:** `3 Melee` + `3 Caster` per wave; add **`1 Siege (Cannon)`** every **3rd wave** (waves 3, 6, 9…), accelerating to every **2nd wave** at `8:00`.
- **Midpoint Clash:** Minions walk at `3.25 u/s` and collide at lane center `~18–22s` after spawn.

| Minion | Base HP (+/90s) | Base AD (+/90s) | Range | Attack Speed | Gold (Last Hit) | XP (within `14 u`) |
|---|---|---|---|---|---|---|
| **Melee** | `477` (`+21`) | `12` (`+0`) | `1.1 u` | `1.25 /s` | `21 g` | `60` |
| **Caster** | `296` (`+14`) | `24` (`+1.5`) | `5.5 u` | `0.67 /s` | `14 g` | `30` |
| **Siege (Cannon)** | `912` (`+50`) | `41` (`+1.5`) | `3.0 u` | `1.00 /s` | `60 g` | `93` |

- **Minion Aggro Rules:** Call-for-help radius `6.0 u`. Priority: (1) Enemy champion attacking an allied champion → (2) Enemy minions attacking an allied champion → (3) Nearest enemy minion → (4) Nearest enemy turret → (5) Nearest enemy champion. Re-evaluate every `0.5s`; drop champion aggro when target leaves range or enters unwarded brush.

---

## 3. Turret Aggro, Range & Damage Scaling

| Tier | HP | Armor / MR | Base AD (scales +8/min) | Attack Range | Attack Speed | Destruction Bounty |
|---|---|---|---|---|---|---|
| **Outer** | `3500` | `40 / 40` | `152` (cap `278`) | `7.75 u` | `0.833 /s` (`1.2s`) | `250 g` local + `50 g` team |
| **Inner / Inhib** | `3800` | `55 / 55` | `170` (cap `305`) | `7.75 u` | `0.833 /s` | `300 g` local + `75 g` team |
| **Nexus Turret** | `3000` | `70 / 70` | `190` (cap `320`) | `7.75 u` | `0.833 /s` | `100 g` team |
| **Nexus** | `5500` | `0 / 0` | — | — | Regens `20 HP/s` out of combat | **Match Victory** |

- **Warming Up (Anti-Dive Scaling):** Consecutive turret shots against champions deal **`+40%` bonus damage per stack**, capping at **`+120%` (`2.2×` damage)** on shot 4+. Stacks decay after `3.0s` without firing at a champion.
- **Backdoor Protection:** When **no enemy lane minions or allied Transport Trucks** are within `8.0 u`, the turret takes **`66%` reduced damage** (`0.34×` multiplier).
- **Exact Target Priority (Strict Order):**
  1. **Enemy champion dealing damage to an allied champion** within turret range (immediate switch + audio/red laser warning).
  2. Closest player-summoned pet / trap / Forest Siege Monster.
  3. Allied-lane **Transport Truck** (if enemy truck reaches turret).
  4. **Siege (Cannon)** minion.
  5. **Melee** minion.
  6. **Caster** minion.
  7. Closest enemy champion.
- **Target Lock:** Turret keeps its current target until it dies, leaves `7.75 u`, becomes untargetable, or Priority #1 triggers.

---

## 4. Champion Stat Curves (15 Champions, Levels 1–18)

### Damage & Mitigation Formulas
- **Physical / Magic Mitigation:** `EffectiveDamage = RawDamage * (100 / (100 + Resist))` (at `100` Armor = `50%` DR; negative resist uses `2 - 100 / (100 - Resist)`).
- **Ability Haste (CDR):** `Cooldown = BaseCD * (100 / (100 + Haste))`.
- **Stat Growth Formula (Level `L` ∈ 1..18):** `Stat(L) = Base + Growth * (L - 1) * (0.7025 + 0.0175 * (L - 1))` (or linear `Base + Growth * (L - 1)` for alpha simplicity—both acceptable if consistent).
- **Auto-Attack Windup:** `20–25%` of attack period; movement input after projectile spawn / melee hit cancels backswing (**orb-walking / kiting**).

### Archetype Baselines (Map All 15 Champions to One Primary Class)
| Archetype | L1 HP (+/lvl) | L1 AD (+/lvl) | L1 Armor (+/lvl) | L1 MR (+/lvl) | Move Speed | Attack Range | Base AS (+%/lvl) |
|---|---|---|---|---|---|---|---|
| **Fighter / Bruiser** | `630` (`+105`) | `64` (`+4.2`) | `36` (`+4.5`) | `32` (`+2.0`) | `3.45 u/s` | `1.75 u` | `0.67` (`+3.0%`) |
| **Tank / Vanguard** | `670` (`+118`) | `60` (`+3.5`) | `42` (`+5.0`) | `34` (`+2.2`) | `3.35 u/s` | `1.50 u` | `0.63` (`+2.2%`) |
| **Assassin** | `590` (`+95`) | `66` (`+3.8`) | `32` (`+4.2`) | `32` (`+2.0`) | `3.50 u/s` | `1.50 u` | `0.69` (`+3.3%`) |
| **Marksman / ADC** | `570` (`+92`) | `60` (`+3.2`) | `26` (`+4.0`) | `30` (`+1.3`) | `3.30 u/s` | `5.50–6.25 u` | `0.68` (`+3.6%`) |
| **Mage / Burst** | `560` (`+90`) | `53` (`+3.0`) | `24` (`+4.2`) | `30` (`+1.3`) | `3.35 u/s` | `5.25–5.75 u` | `0.64` (`+2.0%`) |
| **Support / Enchanter** | `580` (`+94`) | `54` (`+3.0`) | `28` (`+4.4`) | `30` (`+1.5`) | `3.35 u/s` | `5.00 u` | `0.65` (`+2.2%`) |

### Ability & Progression Curves
- **Q (Bread-and-Butter):** `4–8s` CD, `40–65` mana, `65–180` base + `0.65` AP or `0.85` bonus AD.
- **W (Utility / Mobility / Shield):** `10–16s` CD, `50–80` mana.
- **E (CC / Combo Extender):** `9–14s` CD, `50–75` mana (hard CC `0.75–1.5s`).
- **R (Ultimate, unlocked L6 / ranks 6, 11, 16):** `75 / 60 / 45s` CD, `100` mana, `200 / 325 / 450` base + `0.85–1.1` scaling.
- **XP Curve:** `XP_needed(L → L+1) = 280 + 100 * (L - 1)` (L1→2 = `280`, L5→6 = `680`).
- **Passive Gold:** `2.5 g/s` starting at `0:20`; Champion kill = `300 g` (+`150 g` assist pool); First Blood = `400 g`.
- **Death Timer:** `6s + 2.0s * Level` (capped at `35s` for snappy alpha pacing).

---

## 5. Jungle / Forest Camp Timers & Rewards

| Camp Type | Initial Spawn | Respawn | HP (scales +10%/2m) | AD | Gold | XP | Buff / Effect |
|---|---|---|---|---|---|---|---|
| **Forest Pack (Wolves/Raptors)** | `0:35` | `2:00` | `1200` total | `28` | `95 g` | `160` | — |
| **Grove Guardian (Red-style)** | `0:35` | `4:00` | `2100` | `66` | `100 g` | `200` | `90s`: Autos apply `15%` slow + `18` true burn/s |
| **Arcane Stag (Blue-style)** | `0:35` | `4:00` | `2100` | `62` | `100 g` | `200` | `90s`: `+20` Ability Haste + `5` Mana/s |
| **Ancient Behemoth (Boss)** | `4:00` | `5:00` | `6500` | `115` | `250 g` team | `400` | Spawns an **Empowered Siege Wave** of Forest Monsters down mid against enemy convoy |

- **Leash & Patience:** Neutral camps leash at `6.5 u` from home anchor; patience meter drains over `4s` outside leash, then camp sprints home at `5.0 u/s` healing `15% max HP/s`. *(Exception: **Forest Siege Monsters** do not leash—they march to mid lane!)*

---

## 6. Signature Objective: Forest Monsters vs. Mid-Lane Transport Trucks

This is Cyber-MOBA's signature tug-of-war in the middle lane.

### A. Mid-Lane Transport Trucks (Convoys)
- **Spawn Cadence:** Both teams launch 1 **Transport Truck** from base down Mid Lane at **`0:45`**, then every **`60s`** (offset from cannon waves so mid is constantly eventful).
- **Stats:** `HP = 1800 + 250 * floor(matchMinutes)`, `Armor = 40`, `MR = 30`, `Speed = 2.4 u/s` (boosts to `3.1 u/s` when ≥1 allied champion is within `6.0 u` escort aura; stops if blocked by enemy truck or heavy combat).
- **Escort Aura:** Allied champions within `6.0 u` gain `+10%` MS and `+15` Armor/MR.
- **Delivery Win Condition:** If a Transport Truck reaches the enemy outer-most standing mid turret (or enemy base gate):
  - Detonates for **`650` true siege damage** to the turret (bypassing Backdoor DR).
  - Grants **`+150 g` per team member** + `15s` `+15%` Attack Speed team buff.
- **Destruction Penalty:** If destroyed before delivery, drops **`200 g` salvage** split among nearby killers (or spawns a `100 g` glowing scrap crate if killed by neutral Forest Monsters).

### B. Forest Monster Siege Packs
- **Spawn Cadence:** Spawn from **North & South Forest Siege Dens** at **`0:40`**, then every **`45s`**.
- **Pack Composition:** `2 Forest Stalkers` (`HP 520`, `AD 32`, `MS 3.6 u/s`, range `1.6 u`) + `1 Timber Brute` (`HP 1250`, `AD 58`, `MS 2.9 u/s`, range `2.0 u`, cleaves in `2.5 u` arc).
- **AI State Machine:**
  1. `SPAWN_FOREST` → emerge from den with minimap warning ping (`3s` telegraph).
  2. `MARCH_MID` → follow forest ambush trail straight toward Mid Lane (`target = nearest active Transport Truck`, alternating Blue/Red bias if equidistant).
  3. `SIEGE_CONVOY` → lock onto Transport Truck; deal **`1.5×` bonus structural damage** (`~165 DPS` per full pack—destroys an unescorted truck in **`~11–14s`**).
  4. `RETALIATE` → if a champion damages a Forest Monster within `5.5 u`, Stalkers briefly switch to the champion (`2.5s`) while the Brute stays locked on the truck unless taunted/CC'd.
- **Player Counterplay & Harnessing:**
  - **Defend:** Clear the Forest Pack before it wrecks your truck (`40 g` per Stalker, `85 g` per Brute).
  - **Harness / Sabotage:** Last-hitting the **Den Alpha** (or capturing the Forest Beacon beside a den for `3s`) **enrages the next pack** to target **exclusively the enemy team's Transport Truck** with `+25%` MS and a glowing crimson outline.

---

## 7. Cross-Pod Integration & Feel Audit Checklist (for `src/game/` & `src/ui/`)

When `src/game/` and `src/ui/` land, Fixer audits against these exact gates:
1. **Camera & Controls:** Isometric `~55°` pitch, `FOV 45°`, edge-pan + WASD/Space center-lock, crisp right-click move & target highlight, `A`-click attack-move, `Q/W/E/R` cast indicators (range ring / skillshot arrow / AoE reticle).
2. **Combat Readability:** Segmented champion health bars (`100 HP` minor ticks, `1000 HP` bold ticks), distinct team colors (Blue vs Red) + hostile purple/amber for Forest Monsters, clear turret range ring when targeted or diving, floating damage/gold numbers.
3. **Convoy HUD & Minimap:** Dedicated top-center **Convoy Integrity bar** showing Blue/Red Truck HP & lane progress + minimap icons for Trucks and marching Forest Packs.
4. **15 Champions + 3 Modes Parity:** Every champion selectable in `2v2` (3-lane), `3v3` (3-lane), and `5v5` (4-lane) with working Q/W/E/R, unique weapon visual, and zero console/TypeScript errors.
5. **Performance & Stability:** `60 fps` target with pooled projectiles/VFX, `tsc --noEmit` + `npm run build` green, and headless WebGL boot verified.
