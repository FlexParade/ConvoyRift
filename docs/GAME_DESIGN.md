# CONVOY RIFT — Master Game Design Document (v1.0 Alpha)

> **Studio Authority:** Game Director  
> **Stack:** Three.js + Vite + TypeScript (WebGL 3D, native Meshy `.glb` loader + stylized procedural fallback meshes)  
> **Data Source of Truth:** `/workspace/MOBA/src/data/champions.ts`

---

## 1. High Concept & Core Pillars

**CONVOY RIFT** is a fast, crisp, League-of-Legends-style 3D isometric MOBA built around lane combat, jungle control, and a signature mid-map tug-of-war: **Armored Transport Convoys** roll down the central highway while **Forest Monsters** emerge from the wild jungle to ambush and destroy them.

### Core Gameplay Loop
1. **Pick & Deploy:** Choose from **15 unique champions** with signature weapons, distinct silhouettes, and a full **Passive + Q / W / E / R** kit.
2. **Select Mode:**
   - **2v2 Skirmish** — 3 Lanes + 2 Compact Forest Pockets
   - **3v3 Clash** — 3 Lanes + Full Twin Forests
   - **5v5 Rift** — 4 Lanes + Deep Multi-Zone Forests
3. **Push, Farm, Fight:** Clear lane minion waves, destroy enemy turrets, level up Q/W/E/R, and contest jungle camps.
4. **Defend or Ambush the Convoy:** Every 60 seconds, allied and enemy **Transport Trucks & Supply Convoys** roll down the central lane(s). Simultaneously, **Forest Monsters** spawn in the deep woods, march into the middle, and actively hunt and smash transport trucks.
   - **Protect your convoy** (kill the forest monsters before they wreck your truck) → truck reaches the enemy front line, explodes into a **Siege Buff + Gold Bounty + Turret EMP**.
   - **Slay the Forest Boss / Monster Pack** → earn **Jungle Relics** and redirect a **Tamed Forest Behemoth** to smash the enemy convoy.
5. **Victory Condition:** Destroy the enemy **Core Nexus** inside their base (accelerated by escorting convoys and breaking lane turrets).

---

## 2. Game Modes & Map Specifications

All coordinates use right-handed Three.js world units (`1 unit = 1 meter`, `Y` is up, map centered at `(0, 0, 0)`). Blue Team spawns at `(-halfSize, 0, +halfSize)` (Southwest); Red Team spawns at `(+halfSize, 0, -halfSize)` (Northeast).

| Mode | Team Size | Lanes | Map Size | Forest Zones | Turrets / Lane | Convoy Route | Target Match Length |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: |
| **`2v2`** | 2v2 | **3 Lanes** (Top, Mid Highway, Bot) | `120m × 120m` | 2 (North Woods, South Woods) | 1 Outer + 1 Base | Mid Highway | 8–12 min |
| **`3v3`** | 3v3 | **3 Lanes** (Top, Mid Highway, Bot) | `150m × 150m` | 4 (NW, NE, SW, SE Forests) | 2 (Outer, Inner) | Mid Highway | 12–16 min |
| **`5v5`** | 5v5 | **4 Lanes** (Top, Upper-Mid Highway, Lower-Mid Highway, Bot) | `200m × 200m` | 6 (Deep North, Center Grove, Deep South + River Crossings) | 2 (Outer, Inner) + Nexus | Dual Center Highways (Upper-Mid & Lower-Mid) | 18–25 min |

### Map Landmarks
- **Bases & Nexuses:** Each base has a **Spawn Fountain** (rapid HP/Mana heal), **Nexus Core** (`3500 HP` in 2v2/3v3, `5000 HP` in 5v5), and **Base Gates**.
- **Lanes:** Clear visual contrast—paved asphalt/stone for **Mid Convoy Highways** (with lane stripes and guardrails), weathered stone paths for outer **Top/Bot Lanes**.
- **Forest / Jungle Areas:** Dense stylized pine & bioluminescent canopy trees, brush patches (stealth/ambush), monster dens, and dirt trails funneling straight into the middle highway(s).

---

## 3. Signature Objective: Forest Monsters vs. Transport Truck Convoys

This is the heart of **CONVOY RIFT** and must be unmistakably readable on screen and on the minimap.

### A. Transport Trucks & Convoys
- **Spawn Cadence:** First convoy deploys at `0:30`, then every `60s` from both Blue and Red depots.
- **Convoy Composition (cycles every wave):**
  1. **Armored Supply Truck** (`1400 HP`, `2.6 m/s`): Carries glowing energy crates; delivering it grants `+250 team gold` and a `15s +20% Move/Attack Speed` aura.
  2. **Fuel Tanker Rig** (`1800 HP`, `2.3 m/s`): If it reaches an enemy turret, detonates for `800 true siege damage` and disables the turret for `5s`.
  3. **Heavy Siege Convoy (Lead Truck + 2 Escort Drones)** (`2400 HP` truck, `2.1 m/s`, spawns every 3rd wave): Fires suppressing bolts at enemy minions and drops a **Super Core Relic** on delivery.
- **Behavior:** Convoys follow the **Mid Highway** waypoints (`Mid` in 2v2/3v3; alternating `Upper-Mid` and `Lower-Mid` in 5v5). They do not retreat; they rely on champions to clear monsters and enemy heroes.

### B. Forest Monsters (The Convoy Hunters)
- **Spawn Location:** Deep Forest Dens north and south of the central highway(s).
- **March & Targeting AI:**
  1. Spawn inside the forest with a `5s` warning howl + minimap ping.
  2. Walk out of the forest along dirt trails directly into the **middle highway**.
  3. **Priority Target #1:** Nearest **Transport Truck / Convoy** (deals **2.0× bonus wrecking damage** to vehicles).
  4. **Priority Target #2:** Champions attacking them within aggro leash (`10m`).
  5. **Priority Target #3:** Lane minions if no convoy is active.
- **Monster Roster:**
  - **Briar Stalker** (Pack of 3, `420 HP`, `4.4 m/s`, fast claw swipes that shred truck tires & slow convoys by `35%`).
  - **Timber Golem** (Solo bruiser, `1350 HP`, `3.0 m/s`, heavy ground slam that deals massive AoE damage to transport trucks and knocks back defenders).
  - **Apex Rift Behemoth** (Boss monster, spawns every `180s` from Center Grove, `3200 HP`, `3.2 m/s`, charges straight down the middle smashing **both** teams' convoys unless slain; killer's team gets `+400 gold`, `+25% damage buff for 45s`, and an instant armored convoy wave).
- **Destruction Payoff:** When a monster destroys a transport truck, the truck bursts in a dramatic flame/debris VFX, dropping **Salvage Crates** (`+120 gold` pickup for whichever champion grabs them first), turning every monster ambush into a chaotic teamfight!

---

## 4. Controls & Combat Feel (LoL Standard)

- **Right-Click Ground:** Move to point (with crisp ground click indicator).
- **Right-Click Enemy / Monster:** Auto-attack (chases into `attackRange`).
- **A + Left-Click:** Attack-Move.
- **Q / W / E / R:** Cast champion abilities (smart-cast toward cursor; hover tooltip shows cooldown, mana cost, and description).
- **Space:** Center camera on champion; **Y:** Toggle camera lock; **Mouse Edge / WASD (optional toggle):** Pan camera.
- **B:** Recall to base fountain (`4s` channel in alpha for snappy pace).
- **Tab:** Scoreboard (K/D/A, CS, Convoys Escorted, Monsters Slain).

---

## 5. The 15 Unique Champions

All 15 champions have unique silhouettes, cool signature weapons, Meshy `.glb` asset slots (`assets/models/champions/<id>.glb`), and stylized procedural fallback geometry so the alpha is 100% playable immediately.

| # | Champion | Title | Role | Cool Weapon | Attack | Core Identity |
| :-: | :--- | :--- | :--- | :--- | :---: | :--- |
| 1 | **Kaelen** | The Sunblade Vanguard | Fighter | Twin Solar Greatswords | Melee | Solar cleave bruiser with fiery spin & meteor slam |
| 2 | **Vespera** | The Void Reaper | Assassin | Phase-Link Crescent Scythe | Melee | Shadow-blinking scythe executioner with void tether |
| 3 | **Bramwell** | The Iron Bastion | Tank | Hydraulic Siege Hammer & Tower Shield | Melee | Convoy bodyguard with directional shield wall & quake |
| 4 | **Sera** | The Astral Weaver | Mage | Orbiting Starlight Grimoire & Prism Staff | Ranged | Long-range starfall artillery & constellation root |
| 5 | **Jettrix** | The Railgun Ace | Marksman | Twin-Barrel Rail Carbine | Ranged | High-velocity piercing rail shots & overdrive jet-dash |
| 6 | **Mordekai** | The Cinder Warden | Tank | Molten Chain Flail | Melee | Hook-and-burn juggernaut who drags monsters off trucks |
| 7 | **Nyxia** | The Mirror Blade | Assassin | Dual Glass-Edge Katanas | Melee | Dash-resetting blade dancer with decoy clone burst |
| 8 | **Orin** | The Storm Caller | Mage | Tesla Halberd | Ranged | Chain-lightning battlemage with tempest zone control |
| 9 | **Taliah** | The Thorn Empress | Support | Living Briar Whip-Staff | Ranged | Healing/rooting forest warden who buffs convoys & allies |
| 10 | **Garrick** | The Timber Breaker | Fighter | Rocket-Powered Twin Battleaxes | Melee | Berserker jungler with rocket leap & spinning axe throw |
| 11 | **Lyra** | The Pulse Archer | Marksman | Hard-Light Compound Longbow | Ranged | Volley & global piercing light-arrow sniper |
| 12 | **Zephyr** | The Chrono Trickster | Mage | Floating Pendulum Chakram | Ranged | Time-slow bubbles, boomerang chakram, & stasis dome |
| 13 | **Korr** | The Frost Juggernaut | Tank | Glacial Anchor Greataxe | Melee | Ice-wall tank with frost breath & glacier shatter |
| 14 | **Vexel** | The Plague Alchemist | Assassin | Twin Venom Hand-Crossbows | Ranged | Poison-stacking skirmisher with toxic smoke stealth |
| 15 | **Solstice** | The Dawn Cleric | Support | Radiant Banner-Lance | Melee | Frontline paladin with AoE shield, lance charge, & solar dome |

*Full stats, scaling, cooldowns, mana costs, CC, and VFX colors are defined in `/workspace/MOBA/src/data/champions.ts`.*

---

## 6. Art Direction, UI & 3D Asset Pipeline

- **Visual Style:** Stylized cel/painterly League-inspired 3D—high-contrast readable silhouettes from isometric 55° camera angle, saturated ability VFX, crisp team-colored ground rings (Blue `#3b82f6` vs. Red `#ef4444`, Jungle Monsters `#a855f7`, Convoys `#f59e0b`).
- **3D Models (Meshy + Fallbacks):**
  - Load `assets/models/champions/<id>.glb`, `assets/models/vehicles/transport_truck.glb`, `assets/models/monsters/<type>.glb` when present.
  - Seamlessly render stylized low-poly Three.js hero/weapon/truck/monster meshes using each champion's `palette` and `weapon.style` if a `.glb` is not yet on disk.
- **HUD:**
  - Bottom-center: Champion portrait, HP/Mana bars, Level & XP bar, Passive + Q/W/E/R icons with cooldown sweeps & hotkeys.
  - Bottom-right: Interactive **Minimap** showing all 3 or 4 lanes, turrets, forest zones, **live moving Transport Trucks**, and **Forest Monster alerts**.
  - Top-center: Match timer, Blue vs. Red kills, **Convoy Escort Counter**, and **Next Convoy / Monster Wave Countdown**.
