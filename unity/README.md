# Convoy Rift — Unity Version

A complete, ready-to-open **Unity 2022.3 LTS** project (also opens in **Unity 6**, which upgrades it automatically) ported from the web build of Convoy Rift. All gameplay data, map layouts and assets match the web source 1:1:

- 15 champions from `src/data/champions.ts` (stats, passives, Q/W/E/R) with class-based per-level growth from `src/game/ChampionCatalog.ts`, **level cap 15**.
- Shop items from `src/data/items.ts`: flat and **percentage** items, Overdrive Capacitor ramp passive, modest clutch **Healing Potion (20% max HP / 6s)** and **Mana Potion (22% max Mana / 6s)**, **6 item slots + 2 smaller potion slots**.
- Map layouts for **2v2 (3 lanes)**, **3v3 (3 lanes)** and **5v5 (4 lanes)** generated from `src/game/MapConfig.ts`.

## Open and play

1. Install **Unity Hub** and **Unity 2022.3 LTS** (or Unity 6).
2. In Unity Hub choose **Add → Add project from disk** and select this `unity/` folder.
3. Wait for the Package Manager to resolve packages (first open needs internet): Input System, TextMeshPro, uGUI, Universal RP and **glTFast** (`com.unity.cloud.gltfast`).
4. Open `Assets/Scenes/ConvoyRift.unity` and press **Play**.
5. Pick a mode (2v2 / 3v3 / 5v5) and a champion, then **START MATCH**.

No manual asset copying is needed: all 37 Meshy `.glb` files (the 35 manifest models plus the two alias copies under `models/props/`) and `manifest.json` are in `Assets/StreamingAssets/models/`, all 80 ability/action/potion icons are in `Assets/StreamingAssets/icons/abilities/`, and the 14 `.ogg` clips plus `audio-manifest.json` are in `Assets/StreamingAssets/audio/`.

If glTFast has not resolved yet, the game still runs with clean procedural fallback models.

### Render pipeline
Scripts pick `Universal Render Pipeline/Lit` when URP is active and fall back to `Standard` otherwise, so the project works with the Built-in pipeline or URP. The wind shaders (`ConvoyRift/GrassWind`, `ConvoyRift/ClothWind`) are surface shaders for the Built-in pipeline; under URP the bushes still render with their imported materials.

## Controls

| Action | Desktop | Touch (iOS / Android) | Gamepad / Console |
| --- | --- | --- | --- |
| Move | Left click / right click on ground, or WASD / arrows | Tap to move, drag to move (live ground indicator) | Left stick |
| Q / W / E / R | Q W E R | Ability buttons on the bottom bar | X / Y / B / RB (West / North / East / Right shoulder) |
| Attack nearest | A | Attack button | A (South) |
| Recall | B | Recall button | Right stick click |
| Shop | P or Shop button (click an item slot) | Shop button | LB (Left shoulder) |
| Health / Mana potion | 7 / 8 | Potion slots | D-pad Left / Right |
| Stop | S | — | — |

Tapping an enemy targets and attacks it. R unlocks at level 6.

Both the legacy Input Manager and the new Input System are supported (`activeInputHandler: Both`).

## Gameplay implemented

- **Spawn on top of the start:** champions spawn directly on their team spawn fountain shrine; lane mobs spawn on top of their lane start; forest mobs spawn on their den camp center.
- **Solid crystals and convoys:** Base Nexus crystals, every lane crystal turret and every stationed convoy get a `CapsuleCollider` plus radial solid collision resolution.
- **Smooth steering:** champions and mobs use tangential obstacle avoidance (tangent choice toward the goal, sticky side for head-on approaches) plus solid resolution, so they curve around crystals and convoys instead of pushing head-on and getting stuck.
- **Stationed convoys:** one convoy is permanently parked beside each lane crystal of both teams in every lane; none march from base. They are idle until an enemy champion enters the short self-defense radius (5 m). Then a gunman pops out of the roof hatch and fires **slow (7.5 m/s), powerful (165) homing shells** every 2.4 s, ducking back in when clear. Destroyed convoys return after 45 s.
- **Movement feel:** tap/drag-to-move travels the full distance and stops crisply; 4-second opening sprint (1.7x) before deliberate low-level travel speed (~2.6–3.1 m/s); smooth turning.
- **Animation sync:** rigged GLB clips Idle, Walk, Run, CrouchIdle, CrouchWalk, Attack, Cast with crossfades and ground-speed playback scaling; procedural fallback motion when a model has no clips.
- **Stealth grass:** `stealth_bush.glb` clusters with wind sway and walk-through rustle; champions crouch / crouch-walk inside (no speed penalty), become fully invisible to enemies, and are revealed for 2.2 s by attacking or when an enemy shares the bush.
- **Lane waves:** all lanes and both teams spawn on the same tick (first at 3 s, then every 25 s; elite siege mob every 3rd wave). Only lane mobs and champions damage convoys.
- **Forest mobs:** stalkers, shamans and golems are hard-leashed inside their forest (never enter lane corridors), sized from the manifest (stalker 1.45 m quadruped, shaman 2.25 m, golem 2.40 m vs 1.90 m champions), with telegraphed pounce + rend/slow, AoE ground slam + slow/knockback, and shaman 3-bolt volley + heal/root pulse.
- **Bosses:** Apex Rift Behemoth every 90 s in the jungle boss pit; 3 lane guardian bosses (outer / inner / citadel) per lane on both sides.
- **Structures:** lane crystal turrets shoot enemies in range; the Nexus is invulnerable until that team's turrets fall; destroying the enemy Nexus wins.

## Project layout

```
unity/
  Assets/
    Scenes/ConvoyRift.unity          Main Camera, Directional Light, EventSystem, ConvoyRiftBootstrap
    Scripts/
      ConvoyRift.asmdef
      Data/ChampionData.cs           15 champions, stats, growth, abilities
      Data/ItemData.cs               shop items, potions, 6 + 2 slots
      Data/MapData.cs                2v2 / 3v3 / 5v5 layouts, forest leash helpers
      Core/GlbAssetLoader.cs         glTFast runtime loader + StreamingAssets sprite/audio cache
      Core/MatchManager.cs           match flow, structures, projectiles, queries
      Core/ConvoyRiftBootstrap.cs    runtime bootstrapper
      World/MapBuilder.cs            arena, roads, crystals, jungle, bushes
      World/CollisionAndSpawn.cs     solid obstacles, avoidance, spawn placement
      Combat/ConvoyDefenseController.cs  stationed convoys + pop-out gunman
      Combat/HomingProjectile.cs     straight / homing projectiles
      Gameplay/ChampionController.cs (+ GameInput, IDamageable)
      Gameplay/MobAndBossSystem.cs   (+ MobUnit)
      Gameplay/ItemInventory.cs
      Gameplay/LocomotionAnimator.cs
      UI/HudManager.cs
      UI/ShopModalUI.cs
    Shaders/GrassWind.shader, ClothWind.shader
    StreamingAssets/models, icons/abilities, audio
  Packages/manifest.json
  ProjectSettings/
```

## Builds

- **Desktop:** File → Build Settings → Windows / macOS / Linux.
- **iOS / Android:** switch platform in Build Settings. Touch tap/drag controls and the responsive two-row bottom bar are built in; StreamingAssets are read through `UnityWebRequest` on Android.
- **Console / Gamepad:** gamepad bindings above use the Input System gamepad (or legacy joystick buttons).
