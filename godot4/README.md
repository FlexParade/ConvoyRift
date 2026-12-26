# Convoy Rift — Godot 4 Edition

A complete **Godot 4.3+ / GDScript** port of Convoy Rift, matching the web (Three.js) build's
15 champions, item shop, map layouts and Meshy 3D assets. Everything needed is inside this
folder, so there is no extra setup.

## Open and run (desktop)

1. Install **Godot 4.3 or newer** (standard build, not required to be .NET).
2. Open Godot → **Import** → choose `godot4/project.godot` → **Import & Edit**.
3. Wait for the first import of the GLB models, PNG icons and OGG audio to finish.
4. Press **F5** (Run Project). The main scene is `res://scenes/Main.tscn`.
5. Pick a mode (**2v2**, **3v3**, **5v5**) and one of the 15 champions, then **START MATCH**.

Command line:

```bash
godot --path godot4                 # run the game
godot --headless --path godot4 --import   # import assets only
godot --headless --path godot4 --script res://tools/smoke_test.gd   # automated smoke test
```

## Controls

| Action | Keyboard / Mouse | Touch | Gamepad (standard) |
| --- | --- | --- | --- |
| Move | Tap / click ground, drag to steer, right-click, arrow keys | Tap, drag, virtual joystick (bottom-left) | Left stick |
| Abilities Q / W / E / R | Q / W / E / R | Bottom-bar ability buttons | X / Y / LB / RB |
| Attack nearest enemy | Space | Attack button | Right-stick click |
| Recall | B | Recall button | B |
| Shop | P | Shop button | Back/Select |
| Health / Mana potion | 7 / 8 | Potion slots | D-pad down / left |
| Stop | X | – | A |
| Back to menu | Esc | – | Start |

Movement uses click-to-move with a live ground ring that stays until the champion arrives.
For the first **4 seconds** of a match every champion has a full-speed opening sprint (1.7×),
then settles to normal travel speed.

## Mobile export

- Install the Android/iOS export templates in Godot (**Editor → Manage Export Templates**).
- **Project → Export → Add… → Android** (or iOS). The project uses the *Forward Plus* renderer on
  desktop and falls back to **GL Compatibility** on mobile (`renderer/rendering_method.mobile`),
  with 3D MSAA 2×.
- Touch input is enabled by default; mouse touches are emulated from touch for UI buttons.
- Landscape orientation is set (`window/handheld/orientation=4`).

## Gameplay rules implemented

- **Modes:** 2v2 (3 lanes, 162 m), 3v3 (3 lanes, 202 m), 5v5 (4 lanes, 270 m), same layout math as `src/game/MapConfig.ts`.
- **Spawning:** champions spawn on top of their start (spawn fountain), lane mobs spawn on their lane start point, all grounded at Y = 0.
- **Solid crystals & convoys:** every Base Nexus crystal, lane crystal turret and convoy has a `StaticBody3D` cylinder plus gameplay collision. Champions and mobs use tangential obstacle avoidance (they commit to one side and curve around) plus solid push-out resolution and stuck-side flipping, so they don't jam head-on against a crystal.
- **Convoys:** permanently stationed beside **both teams' lane crystals in every lane**; they never spawn from base and never move. Idle by default. When an enemy champion enters the short self-defense radius (6 m), a gunman pops out of the roof hatch and fires slow (7.5 m/s), powerful (165) homing shells every 2.4 s, then ducks back in when clear. Only enemy lane mobs and champions can damage convoys.
- **Lane mobs:** synchronized waves on all lanes for both teams every 25 s (first at 3 s); siege elites every 3rd wave.
- **Forest mobs:** wolves (`forest_stalker`), shamans and golems are hard-leashed inside their forest and never enter lane corridors. They use their authored size (1.45 m / 2.25 m / 2.40 m vs 1.9 m champions). Telegraphed abilities: wolf pounce + rending bite, golem AoE ground slam, shaman 3-bolt fan volley + heal/root pulse.
- **Bosses:** Apex Behemoth jungle boss every 90 s in the boss pit (countdown pill on the HUD); 3 lane guardian bosses (outer / inner / citadel) per lane on both sides.
- **Stealth bushes:** `stealth_bush.glb` clusters with the `grass_wind.gdshader` wind sway and walk-through rustle. Champions inside crouch / crouch-walk (no speed penalty) and are invisible to enemies unless an enemy shares the bush or the champion attacks / is hit.
- **Progression:** level cap 15 with class-based growth; 6 item slots + 2 potion slots; flat and percentage items; Health Potion restores 20% max HP and Mana Potion 22% max mana over 6 s.
- **Animation:** GLB `AnimationPlayer` clips Idle / Walk / Run / CrouchIdle / CrouchWalk / Attack / Cast, with playback speed synced to ground speed; cloth wind shader on cloth/cape meshes.

## Project layout

```
godot4/
  project.godot
  scenes/        Main.tscn (menu), Arena.tscn (match), Hud.tscn, ShopModal.tscn
  scripts/
    data/        ChampionData.gd, ItemData.gd
    game/        GameState.gd, MapBuilder.gd, CollisionSystem.gd, ConvoyDefenseSystem.gd,
                 ChampionController.gd, MobAndBossSystem.gd, MatchManager.gd
    ui/          MainMenu.gd, HudController.gd, ShopModal.gd
  shaders/       grass_wind.gdshader, cloth_wind.gdshader
  assets/
    models/      37 Meshy .glb files + manifest.json (copied from the web build)
    icons/abilities/  80 ability / action / potion icons
    audio/       14 .ogg clips + audio-manifest.json
  tools/         smoke_test.gd (headless validation)
```
