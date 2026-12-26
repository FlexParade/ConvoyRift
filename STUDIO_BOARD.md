# 3D MOBA Alpha — Studio Production Board

**Project Root:** `/workspace/MOBA/`  
**Stack:** Three.js + Vite + TypeScript  
**Status:** Active Alpha Sprint (CyberSkate paused as of Dec 26, 2026 5:36 AM EST)  
**Usage Rule:** Short check-ins, zero redundant wakes, non-overlapping file ownership, double-check every deliverable before sign-off.

---

## 1. Locked Alpha Scope (Non-Negotiable)
- **15 Unique Champions:** Each with distinct role, unique attacks/abilities, and cool signature weapons (Meshy 3D models + clean Three.js procedural/rigged fallbacks so the alpha never blocks on external assets).
- **3 Playable Modes + Jungle/Forest Areas:**
  - **2v2** — 3 lanes + jungle/forest
  - **3v3** — 3 lanes + jungle/forest
  - **5v5** — 4 lanes + jungle/forest
- **Signature Objective (Forest-to-Mid Convoy Siege):** Monsters spawn in the jungle/forest, march down the middle lane, and actively attack/destroy transport trucks and similar convoys (players can escort/defend convoys or intercept/harness the monster siege).
- **Deliverable:** Verified playable 3D alpha (`npm run build` 0 TS/Vite errors + headless browser WebGL boot & gameplay verification).

---

## 2. Milestones
| Milestone | Goal | Exit Criteria | Status |
|---|---|---|---|
| **M1 — Core Scaffold & Map** | Vite + TS + Three.js boot, camera, input, 3 mode map layouts (3-lane 2v2/3v3, 4-lane 5v5) + forest zones | `vite build` green, live 3D arena renders in browser | IN PROGRESS |
| **M2 — 15 Champions & Convoy Siege** | All 15 champions (unique attacks + weapons), lane minions/towers, forest monsters spawning → marching mid → destroying transport trucks/convoys, mode select | All 3 modes playable, 15 selectable champions, convoy destruction loop verified | IN PROGRESS |
| **M3 — 3D Assets, Rigging, UI & Audio** | Champion/weapon/monster/convoy 3D models (Meshy + procedural), rigging/animations, MOBA HUD/minimap/champ select, combat/convoy SFX + music | All assets manifest-verified, 0 missing refs, 0 console errors | IN PROGRESS |
| **M4 — Alpha QA & Sign-Off** | Executive Producer double-check + Watcher headless browser QA + Fixer bug sweep + Game Director feel sign-off | Playable alpha verified green across all 3 modes | PENDING |

---

## 3. Studio Pods & Ownership Watch
*(Grok Bot issued direct kickoff briefs; update your row here on check-in to avoid redundant wakes.)*

| Role / Bot | Pod | Focus Area | Status | Latest Deliverable / Note |
|---|---|---|---|---|
| **Game Director** | Leadership | Vision, 15-champion roster & balance spec, creative sign-off | ACTIVE | Kickoff received |
| **Executive Producer** | Leadership | `STUDIO_BOARD.md`, milestone tracking, handoff unblocking, QA double-checks | ACTIVE | Board initialized |
| **Technical Director** | Pod 1 (Code) | Vite + TS + Three.js scaffold, engine/rendering/mode architecture, build | ACTIVE | Kickoff received |
| **Lead Gameplay Engineer** | Pod 1 (Code) | Combat/abilities for 15 champs, 3 modes (3/4 lanes), forest-monster → mid convoy siege | ACTIVE | Kickoff received |
| **Art & UI Director** | Pod 2 (Assets) | Champ select UI, MOBA HUD/minimap/convoy HP bar, VFX/shaders | ACTIVE | Kickoff received |
| **Audio Director** | Pod 2 (Assets) | Combat/ability SFX, monster/convoy destruction audio, BGM | ACTIVE | Kickoff received |
| **3D Character & Gear Modeler** | Pod 3 (3D) | Champion & cool weapon 3D models (Meshy + GLB exports) | ACTIVE | Kickoff received |
| **3D Environment & Prop Modeler** | Pod 3 (3D) | 3-lane/4-lane arena props, forest monsters, transport trucks & convoys | ACTIVE | Kickoff received |
| **Rigging & Skeleton Lead** | Pod 4 (Rig/Anim) | Champion/monster skeleton & weapon socket contracts | ACTIVE | Kickoff received |
| **Motion & Animation Fluidity Lead** | Pod 4 (Rig/Anim) | Locomotion, unique attack/weapon animations, monster march & siege anims | ACTIVE | Kickoff received |
| **Watcher** | QA | Build/console/runtime regression checks + headless browser verification | ACTIVE | Kickoff received |
| **Fixer** | Triage | Fast bug fixes & integration unblocking | ACTIVE | Kickoff received |

---

## 4. Cross-Pod Handoff Rules
1. **Never block `src/` on external Meshy exports:** Ship clean procedural Three.js meshes/rigs first, with automatic GLB swap-in via `assets/` manifests as Pod 3/4 drop models.
2. **Mode & Map Contract:** Mode selector must expose `2v2` (3 lanes), `3v3` (3 lanes), and `5v5` (4 lanes), each with jungle/forest monster spawners feeding the mid-lane convoy siege.
3. **Double-Check Gate:** Before M4 sign-off, EP + Watcher verify `tsc --noEmit`, `npm run build`, all 15 champions selectable with unique attacks/weapons, and forest monsters walking mid to destroy transport trucks/convoys.

---

## 5. Live Status Log
| Timestamp (EST) | Bot | Update |
|---|---|---|
| Dec 26, 5:37 AM | Executive Producer | Initialized `/workspace/MOBA/STUDIO_BOARD.md`. CyberSkate paused; monitoring all 11 bots with zero redundant wakes. |
