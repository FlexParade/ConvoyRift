using System.Collections.Generic;
using ConvoyRift.Core;
using ConvoyRift.Data;
using ConvoyRift.World;
using UnityEngine;

namespace ConvoyRift.Gameplay
{
    /// <summary>Cross-platform input helper supporting the legacy Input Manager and the new Input System.</summary>
    public static class GameInput
    {
        public static Vector2 PointerPosition
        {
            get
            {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
                if (UnityEngine.InputSystem.Touchscreen.current != null && UnityEngine.InputSystem.Touchscreen.current.primaryTouch.press.isPressed)
                    return UnityEngine.InputSystem.Touchscreen.current.primaryTouch.position.ReadValue();
                if (UnityEngine.InputSystem.Mouse.current != null) return UnityEngine.InputSystem.Mouse.current.position.ReadValue();
                return Vector2.zero;
#else
                if (Input.touchCount > 0) return Input.GetTouch(0).position;
                return Input.mousePosition;
#endif
            }
        }

        public static bool PointerDown
        {
            get
            {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
                var ts = UnityEngine.InputSystem.Touchscreen.current;
                if (ts != null && ts.primaryTouch.press.wasPressedThisFrame) return true;
                var m = UnityEngine.InputSystem.Mouse.current;
                return m != null && (m.leftButton.wasPressedThisFrame || m.rightButton.wasPressedThisFrame);
#else
                if (Input.touchCount > 0 && Input.GetTouch(0).phase == TouchPhase.Began) return true;
                return Input.GetMouseButtonDown(0) || Input.GetMouseButtonDown(1);
#endif
            }
        }

        public static bool PointerHeld
        {
            get
            {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
                var ts = UnityEngine.InputSystem.Touchscreen.current;
                if (ts != null && ts.primaryTouch.press.isPressed) return true;
                var m = UnityEngine.InputSystem.Mouse.current;
                return m != null && (m.leftButton.isPressed || m.rightButton.isPressed);
#else
                if (Input.touchCount > 0) { var p = Input.GetTouch(0).phase; return p != TouchPhase.Ended && p != TouchPhase.Canceled; }
                return Input.GetMouseButton(0) || Input.GetMouseButton(1);
#endif
            }
        }

        public static bool PointerUp
        {
            get
            {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
                var ts = UnityEngine.InputSystem.Touchscreen.current;
                if (ts != null && ts.primaryTouch.press.wasReleasedThisFrame) return true;
                var m = UnityEngine.InputSystem.Mouse.current;
                return m != null && (m.leftButton.wasReleasedThisFrame || m.rightButton.wasReleasedThisFrame);
#else
                if (Input.touchCount > 0) { var p = Input.GetTouch(0).phase; return p == TouchPhase.Ended || p == TouchPhase.Canceled; }
                return Input.GetMouseButtonUp(0) || Input.GetMouseButtonUp(1);
#endif
            }
        }

        public static bool KeyDown(KeyCode k)
        {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
            var kb = UnityEngine.InputSystem.Keyboard.current;
            if (kb == null) return false;
            var key = ToKey(k);
            return key != UnityEngine.InputSystem.Key.None && kb[key].wasPressedThisFrame;
#else
            return Input.GetKeyDown(k);
#endif
        }

        public static Vector2 MoveAxis()
        {
            Vector2 v = Vector2.zero;
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
            var kb = UnityEngine.InputSystem.Keyboard.current;
            if (kb != null)
            {
                if (kb.aKey.isPressed || kb.leftArrowKey.isPressed) v.x -= 1f;
                if (kb.dKey.isPressed || kb.rightArrowKey.isPressed) v.x += 1f;
                if (kb.sKey.isPressed || kb.downArrowKey.isPressed) v.y -= 1f;
                if (kb.wKey.isPressed || kb.upArrowKey.isPressed) v.y += 1f;
            }
            var gp = UnityEngine.InputSystem.Gamepad.current;
            if (gp != null) v += gp.leftStick.ReadValue();
#else
            v.x = Input.GetAxisRaw("Horizontal");
            v.y = Input.GetAxisRaw("Vertical");
            try { v += new Vector2(Input.GetAxisRaw("Joy X"), -Input.GetAxisRaw("Joy Y")); } catch (System.Exception) { }
#endif
            return Vector2.ClampMagnitude(v, 1f);
        }

        public static bool GamepadButtonDown(int index)
        {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
            var gp = UnityEngine.InputSystem.Gamepad.current;
            if (gp == null) return false;
            switch (index)
            {
                case 0: return gp.buttonWest.wasPressedThisFrame;   // Q
                case 1: return gp.buttonNorth.wasPressedThisFrame;  // W
                case 2: return gp.buttonEast.wasPressedThisFrame;   // E
                case 3: return gp.rightShoulder.wasPressedThisFrame; // R
                case 4: return gp.buttonSouth.wasPressedThisFrame;  // Attack
                case 5: return gp.leftShoulder.wasPressedThisFrame; // Shop
                case 6: return gp.dpad.left.wasPressedThisFrame;    // Health potion
                case 7: return gp.dpad.right.wasPressedThisFrame;   // Mana potion
                case 8: return gp.rightStickButton.wasPressedThisFrame; // Recall
            }
            return false;
#else
            return Input.GetKeyDown((KeyCode)((int)KeyCode.JoystickButton0 + index));
#endif
        }

#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
        static UnityEngine.InputSystem.Key ToKey(KeyCode k)
        {
            switch (k)
            {
                case KeyCode.Q: return UnityEngine.InputSystem.Key.Q;
                case KeyCode.W: return UnityEngine.InputSystem.Key.W;
                case KeyCode.E: return UnityEngine.InputSystem.Key.E;
                case KeyCode.R: return UnityEngine.InputSystem.Key.R;
                case KeyCode.A: return UnityEngine.InputSystem.Key.A;
                case KeyCode.B: return UnityEngine.InputSystem.Key.B;
                case KeyCode.P: return UnityEngine.InputSystem.Key.P;
                case KeyCode.Alpha7: return UnityEngine.InputSystem.Key.Digit7;
                case KeyCode.Alpha8: return UnityEngine.InputSystem.Key.Digit8;
                case KeyCode.Escape: return UnityEngine.InputSystem.Key.Escape;
                case KeyCode.Space: return UnityEngine.InputSystem.Key.Space;
                case KeyCode.S: return UnityEngine.InputSystem.Key.S;
                default: return UnityEngine.InputSystem.Key.None;
            }
        }
#endif
    }

    /// <summary>Anything that can be targeted and damaged.</summary>
    public interface IDamageable
    {
        string UnitId { get; }
        Team UnitTeam { get; }
        Vector2 Position { get; }
        float Radius { get; }
        bool Alive { get; }
        string Kind { get; } // champion, lane_minion, lane_elite, forest, guardian, boss, turret, nexus, convoy
        void TakeDamage(float amount, DamageType type, object source);
    }

    /// <summary>
    /// Player / bot champion: tap-to-move and drag-to-move with a live ground indicator, keyboard + gamepad,
    /// 4-second opening sprint, deliberate low-level travel speed, smooth steering around solid crystals and convoys,
    /// skeletal locomotion sync, stealth-bush crouch/invisibility, abilities, leveling to 15 and respawn on the fountain.
    /// </summary>
    public class ChampionController : MonoBehaviour, IDamageable
    {
        public const float BaseTravelSpeedScale = 0.5f;
        public const float OpeningSprintSeconds = 4f;
        public const float OpeningSprintMultiplier = 1.7f;
        public const float BushAttackRevealSec = 2.2f;

        public string id;
        public ChampionSpec spec;
        public Team team;
        public bool isPlayer;
        public string lane;
        public ItemInventory inventory;

        public int level = 1;
        public float xp, xpToNext;
        public int kills, deaths, assists, cs;
        public float hp, maxHp, mana, maxMana, ad, ap, armor, mr, attackSpeed, attackRange, baseMoveSpeed;
        public bool alive = true;
        public float respawnTimer;

        public Vector2 moveTarget;
        public bool hasMoveTarget;
        public IDamageable attackTarget;
        public float attackCooldown;
        public readonly float[] cooldowns = new float[4];
        public readonly int[] abilityRanks = { 1, 1, 1, 0 };

        public string inBushId;
        public bool stealthed;
        public bool crouching;
        public float stealthRevealTimer;
        public float slowTimer, slowPower;
        public float rootTimer, stunTimer;
        public float shield;

        public Vector2 velocity;
        public float groundSpeed;
        public bool isSprinting;
        int sideBias;
        float facing;
        float modelYawOffset = 0f; // Meshy models face +Z
        LocomotionAnimator loco;
        Transform modelHolder;
        GameObject indicator;
        Renderer[] renderers;
        float shadowAmount;
        Vector3 spawnPoint;
        MatchManagerRef match;

        // Simple bot brain
        public Vector2 botGoal;
        float botThink;

        public string UnitId { get { return id; } }
        public Team UnitTeam { get { return team; } }
        public Vector2 Position { get { return new Vector2(transform.position.x, transform.position.z); } }
        public float Radius { get { return 0.8f; } }
        public bool Alive { get { return alive; } }
        public string Kind { get { return "champion"; } }

        public class MatchManagerRef { public Core.MatchManager m; }

        public void Init(Core.MatchManager m, string unitId, ChampionSpec s, Team t, bool player, string laneId, Vector3 spawn)
        {
            match = new MatchManagerRef { m = m };
            id = unitId; spec = s; team = t; isPlayer = player; lane = laneId;
            spawnPoint = spawn;
            transform.position = spawn;
            facing = t == Team.Blue ? 45f : 225f;
            level = 1; xp = 0f; xpToNext = ChampionDatabase.XpForLevel(1);
            var st = s.stats;
            maxHp = hp = st.maxHp; maxMana = mana = st.maxMana;
            ad = st.attackDamage; ap = st.abilityPower; armor = st.armor; mr = st.magicResist;
            attackSpeed = st.attackSpeed; attackRange = st.attackRange; baseMoveSpeed = st.moveSpeed;
            inventory = gameObject.AddComponent<ItemInventory>();
            inventory.owner = this;
            RefreshStats();
            hp = maxHp; mana = maxMana;

            modelHolder = new GameObject("Model").transform;
            modelHolder.SetParent(transform, false);
            loco = gameObject.AddComponent<LocomotionAnimator>();
            Color pc = s.primary;
            GlbAssetLoader.Instantiate(this, s.modelPath.Replace("assets/", ""), modelHolder, () => FallbackBody(pc), inst =>
            {
                loco.Bind(inst.root, inst.animation);
                renderers = modelHolder.GetComponentsInChildren<Renderer>(true);
            });
            var ring = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Destroy(ring.GetComponent<Collider>());
            ring.name = "TeamRing";
            ring.transform.SetParent(transform, false);
            ring.transform.localScale = new Vector3(1.9f, 0.02f, 1.9f);
            ring.transform.localPosition = new Vector3(0f, 0.03f, 0f);
            ring.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(Teams.ColorOf(team));

            if (isPlayer)
            {
                indicator = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                Destroy(indicator.GetComponent<Collider>());
                indicator.name = "MoveIndicator";
                indicator.transform.localScale = new Vector3(1.2f, 0.015f, 1.2f);
                var im = MapBuilder.MakeMat(new Color(0.3f, 1f, 0.55f));
                indicator.GetComponent<Renderer>().sharedMaterial = im;
                indicator.SetActive(false);
            }
            botGoal = CollisionAndSpawn.Flat(spawn);
        }

        GameObject FallbackBody(Color c)
        {
            var g = new GameObject("ChampionFallback");
            var body = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            Destroy(body.GetComponent<Collider>());
            body.transform.SetParent(g.transform, false);
            body.transform.localScale = new Vector3(0.8f, 0.75f, 0.8f);
            body.transform.localPosition = new Vector3(0f, 0.75f, 0f);
            body.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(c);
            var head = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(head.GetComponent<Collider>());
            head.transform.SetParent(g.transform, false);
            head.transform.localScale = Vector3.one * 0.45f;
            head.transform.localPosition = new Vector3(0f, 1.65f, 0f);
            head.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(spec.accent);
            return g;
        }

        public void RefreshStats()
        {
            var st = spec.stats;
            int lv = level - 1;
            float baseHp = st.maxHp + st.hpPerLevel * lv;
            float baseMana = st.maxMana + st.manaPerLevel * lv;
            float baseAd = st.attackDamage + st.adPerLevel * lv;
            float baseAp = st.abilityPower + st.apPerLevel * lv;
            float baseArmor = st.armor + st.armorPerLevel * lv;
            float baseMr = st.magicResist + st.mrPerLevel * lv;
            var inv = inventory;
            float oldMaxHp = maxHp, oldMaxMana = maxMana;
            maxHp = baseHp * (1f + (inv != null ? inv.maxHpPct : 0f)) + (inv != null ? inv.bonusHp : 0f);
            maxMana = baseMana + (inv != null ? inv.bonusMana : 0f);
            ad = baseAd * (1f + (inv != null ? inv.adPct : 0f)) + (inv != null ? inv.bonusAd : 0f);
            ap = baseAp * (1f + (inv != null ? inv.apPct : 0f)) + (inv != null ? inv.bonusAp : 0f);
            armor = baseArmor * (1f + (inv != null ? inv.armorPct : 0f)) + (inv != null ? inv.bonusArmor : 0f);
            mr = baseMr * (1f + (inv != null ? inv.mrPct : 0f)) + (inv != null ? inv.bonusMr : 0f);
            if (oldMaxHp > 0f) hp += Mathf.Max(0f, maxHp - oldMaxHp);
            if (oldMaxMana > 0f) mana += Mathf.Max(0f, maxMana - oldMaxMana);
            hp = Mathf.Min(hp, maxHp);
            mana = Mathf.Min(mana, maxMana);
        }

        public static float BaseTravelSpeed(float authored)
        {
            return Mathf.Min(3.1f, Mathf.Max(2.6f, authored * BaseTravelSpeedScale));
        }

        public float MoveSpeed
        {
            get
            {
                var inv = inventory;
                float ms = BaseTravelSpeed(baseMoveSpeed) * (1f + (inv != null ? inv.moveSpeedPct : 0f)) + (inv != null ? inv.moveSpeedFlat : 0f);
                if (match.m.MatchTime < OpeningSprintSeconds) ms *= OpeningSprintMultiplier;
                if (slowTimer > 0f) ms *= 1f - Mathf.Clamp(slowPower, 0f, 0.9f);
                return ms;
            }
        }

        public bool IsSprinting { get { return match.m.MatchTime < OpeningSprintSeconds && groundSpeed > 0.15f; } }

        public void IssueMove(Vector2 target)
        {
            moveTarget = target;
            hasMoveTarget = true;
            attackTarget = null;
        }

        public void Stop() { hasMoveTarget = false; velocity = Vector2.zero; }

        // ------------------------------------------------------------------
        void Update()
        {
            var m = match.m;
            if (m == null || !m.Running) return;
            float dt = Time.deltaTime;

            if (!alive)
            {
                respawnTimer -= dt;
                if (respawnTimer <= 0f) Respawn();
                return;
            }

            for (int i = 0; i < 4; i++) cooldowns[i] = Mathf.Max(0f, cooldowns[i] - dt);
            attackCooldown -= dt;
            slowTimer -= dt; rootTimer -= dt; stunTimer -= dt;
            stealthRevealTimer -= dt;

            // Regen
            var st = spec.stats;
            float hpRegen = st.hpRegen + (inventory != null ? inventory.hpRegen : 0f);
            float manaRegen = st.manaRegen + (inventory != null ? inventory.manaRegen : 0f);
            Vector2 fountain = m.Map.FountainOf(team);
            if (Vector2.Distance(Position, fountain) < m.Map.fountainRadius) { hpRegen += maxHp * 0.08f; manaRegen += maxMana * 0.1f; }
            hp = Mathf.Min(maxHp, hp + hpRegen * dt);
            mana = Mathf.Min(maxMana, mana + manaRegen * dt);

            if (isPlayer) ReadPlayerInput(m);
            else UpdateBot(m, dt);

            UpdateMovement(m, dt);
            UpdateAttack(m, dt);
            UpdateStealth(m, dt);
            UpdateVisuals(dt);
        }

        // ------------------------------------------------------------------
        // Input: tap-to-move, drag-to-move, keyboard, gamepad
        // ------------------------------------------------------------------
        bool pointerDownOnWorld;
        Vector2 pointerDownScreen;
        float pointerDownTime;
        bool dragging;

        void ReadPlayerInput(Core.MatchManager m)
        {
            if (GameInput.PointerDown && !m.PointerOverUI(GameInput.PointerPosition))
            {
                pointerDownOnWorld = true;
                pointerDownScreen = GameInput.PointerPosition;
                pointerDownTime = Time.time;
                dragging = false;
            }
            if (pointerDownOnWorld && GameInput.PointerHeld)
            {
                if (!dragging && ((GameInput.PointerPosition - pointerDownScreen).magnitude > 18f || Time.time - pointerDownTime > 0.22f)) dragging = true;
                if (dragging)
                {
                    Vector2 g;
                    if (ScreenToGround(m, GameInput.PointerPosition, out g)) IssueMove(g);
                }
            }
            if (pointerDownOnWorld && GameInput.PointerUp)
            {
                if (!dragging)
                {
                    Vector2 g;
                    if (ScreenToGround(m, GameInput.PointerPosition, out g))
                    {
                        var enemy = m.FindEnemyNear(g, team, 1.6f);
                        if (enemy != null) attackTarget = enemy;
                        else IssueMove(g);
                    }
                }
                pointerDownOnWorld = false;
                dragging = false;
            }

            Vector2 axis = GameInput.MoveAxis();
            if (axis.sqrMagnitude > 0.04f)
            {
                // Camera-relative: screen up is world -X-Z diagonal for the isometric view; use camera basis.
                var cam = m.GameCamera;
                Vector3 f = cam != null ? Vector3.ProjectOnPlane(cam.transform.forward, Vector3.up).normalized : Vector3.forward;
                Vector3 r = cam != null ? Vector3.ProjectOnPlane(cam.transform.right, Vector3.up).normalized : Vector3.right;
                Vector3 d = f * axis.y + r * axis.x;
                IssueMove(Position + new Vector2(d.x, d.z) * 2.5f);
            }

            if (GameInput.KeyDown(KeyCode.Q) || GameInput.GamepadButtonDown(0)) CastAbility(0);
            if (GameInput.KeyDown(KeyCode.W) || GameInput.GamepadButtonDown(1)) CastAbility(1);
            if (GameInput.KeyDown(KeyCode.E) || GameInput.GamepadButtonDown(2)) CastAbility(2);
            if (GameInput.KeyDown(KeyCode.R) || GameInput.GamepadButtonDown(3)) CastAbility(3);
            if (GameInput.KeyDown(KeyCode.A) || GameInput.GamepadButtonDown(4)) AttackNearest();
            if (GameInput.KeyDown(KeyCode.Alpha7) || GameInput.GamepadButtonDown(6)) inventory.UsePotion(0);
            if (GameInput.KeyDown(KeyCode.Alpha8) || GameInput.GamepadButtonDown(7)) inventory.UsePotion(1);
            if (GameInput.KeyDown(KeyCode.B) || GameInput.GamepadButtonDown(8)) Recall();
            if (GameInput.KeyDown(KeyCode.S)) Stop();
        }

        public static bool ScreenToGround(Core.MatchManager m, Vector2 screen, out Vector2 ground)
        {
            ground = Vector2.zero;
            var cam = m.GameCamera;
            if (cam == null) return false;
            Ray ray = cam.ScreenPointToRay(screen);
            var plane = new Plane(Vector3.up, Vector3.zero);
            float enter;
            if (!plane.Raycast(ray, out enter)) return false;
            Vector3 p = ray.GetPoint(enter);
            ground = new Vector2(p.x, p.z);
            return true;
        }

        public void AttackNearest()
        {
            var e = match.m.FindNearestEnemy(Position, team, attackRange + 4f, this);
            if (e != null) { attackTarget = e; hasMoveTarget = false; }
        }

        public void Recall()
        {
            IssueMove(match.m.Map.FountainOf(team));
        }

        // ------------------------------------------------------------------
        // Abilities (data-driven from ChampionData)
        // ------------------------------------------------------------------
        public bool CastAbility(int index)
        {
            if (!alive || index < 0 || index > 3 || stunTimer > 0f) return false;
            AbilityKey key = (AbilityKey)(index + 1);
            var a = spec.Ability(key);
            if (a == null || cooldowns[index] > 0f || mana < a.manaCost) return false;
            if (key == AbilityKey.R && level < 6) return false;
            mana -= a.manaCost;
            cooldowns[index] = a.cooldown;
            var m = match.m;

            float dmg = a.baseDamage + a.scalingRatio * (a.scalingStat == "ap" ? ap : a.scalingStat == "hp" ? maxHp : ad);
            Vector2 aim = Position;
            Vector2 cursor;
            if (isPlayer && ScreenToGround(m, GameInput.PointerPosition, out cursor)) aim = cursor;
            else if (attackTarget != null && attackTarget.Alive) aim = attackTarget.Position;
            else aim = Position + new Vector2(Mathf.Sin(facing * Mathf.Deg2Rad), Mathf.Cos(facing * Mathf.Deg2Rad)) * Mathf.Max(3f, a.range);
            Vector2 dir = aim - Position;
            if (dir.sqrMagnitude < 0.01f) dir = new Vector2(Mathf.Sin(facing * Mathf.Deg2Rad), Mathf.Cos(facing * Mathf.Deg2Rad));
            dir.Normalize();
            if (a.range > 0f && Vector2.Distance(aim, Position) > a.range) aim = Position + dir * a.range;

            switch (a.kind)
            {
                case AbilityKind.Dash:
                case AbilityKind.Blink:
                    {
                        float dist = a.range > 0f ? a.range : 6f;
                        Vector2 dest = Position + dir * dist;
                        dest = m.Collision.Resolve(dest, Radius);
                        transform.position = new Vector3(dest.x, transform.position.y, dest.y);
                        m.DamageArea(dest, Mathf.Max(1.5f, a.radius), dmg, a.damageType, team, this, a.cc);
                        break;
                    }
                case AbilityKind.Shield:
                case AbilityKind.Buff:
                    shield += Mathf.Max(40f, a.baseDamage + a.scalingRatio * (a.scalingStat == "hp" ? maxHp : ap));
                    break;
                case AbilityKind.Skillshot:
                case AbilityKind.Beam:
                    m.SpawnSkillshot(this, dir, a, dmg);
                    break;
                default:
                    {
                        Vector2 center = (a.kind == AbilityKind.Cone || a.range <= 0.1f) ? Position : aim;
                        if (a.kind == AbilityKind.Cone) center = Position + dir * a.range * 0.5f;
                        m.DamageArea(center, Mathf.Max(2f, a.radius), dmg, a.damageType, team, this, a.cc);
                        break;
                    }
            }
            if (loco != null) loco.PlayAction(a.kind == AbilityKind.Cone ? LocomotionState.Attack : LocomotionState.Cast, 0.6f);
            RevealFromAttack();
            m.PlaySound("spell_cast_" + key.ToString().ToLower());
            facing = Mathf.Atan2(dir.x, dir.y) * Mathf.Rad2Deg;
            return true;
        }

        // ------------------------------------------------------------------
        void UpdateMovement(Core.MatchManager m, float dt)
        {
            Vector2 pos = Position;
            Vector2 goal;
            bool wantsMove = false;
            if (attackTarget != null)
            {
                if (!attackTarget.Alive || (attackTarget is ChampionController && ((ChampionController)attackTarget).stealthed && team != attackTarget.UnitTeam))
                    attackTarget = null;
                else if (Vector2.Distance(pos, attackTarget.Position) > attackRange + attackTarget.Radius)
                {
                    goal = attackTarget.Position;
                    wantsMove = true;
                }
            }
            goal = pos;
            if (attackTarget != null && Vector2.Distance(pos, attackTarget.Position) > attackRange + attackTarget.Radius) { goal = attackTarget.Position; wantsMove = true; }
            else if (hasMoveTarget) { goal = moveTarget; wantsMove = true; }

            Vector2 desired = Vector2.zero;
            if (wantsMove && rootTimer <= 0f && stunTimer <= 0f)
            {
                Vector2 to = goal - pos;
                float d = to.magnitude;
                if (hasMoveTarget && attackTarget == null && d < 0.12f)
                {
                    hasMoveTarget = false; // crisp stop on arrival
                }
                else if (d > 0.001f)
                {
                    float speed = MoveSpeed;
                    desired = to / d * speed;
                    var col = m.Collision;
                    if (col != null) desired = col.Avoid(pos, desired, goal, Radius, ref sideBias);
                }
            }

            // Smooth acceleration / turning of velocity.
            velocity = Vector2.Lerp(velocity, desired, 1f - Mathf.Exp(-14f * dt));
            if (desired.sqrMagnitude < 1e-5f && velocity.magnitude < 0.08f) velocity = Vector2.zero;
            Vector2 next = pos + velocity * dt;
            if (m.Collision != null) next = m.Collision.Resolve(next, Radius);
            groundSpeed = dt > 0f ? Vector2.Distance(next, pos) / dt : 0f;
            transform.position = new Vector3(next.x, 0f, next.y);

            if (velocity.sqrMagnitude > 0.01f)
            {
                float targetFacing = Mathf.Atan2(velocity.x, velocity.y) * Mathf.Rad2Deg;
                facing = Mathf.MoveTowardsAngle(facing, targetFacing, 720f * dt);
            }
            else if (attackTarget != null && attackTarget.Alive)
            {
                Vector2 to = attackTarget.Position - next;
                if (to.sqrMagnitude > 0.01f) facing = Mathf.MoveTowardsAngle(facing, Mathf.Atan2(to.x, to.y) * Mathf.Rad2Deg, 720f * dt);
            }
            transform.rotation = Quaternion.Euler(0f, facing + modelYawOffset, 0f);
            isSprinting = IsSprinting;

            if (indicator != null)
            {
                bool show = hasMoveTarget && isPlayer;
                indicator.SetActive(show);
                if (show)
                {
                    indicator.transform.position = new Vector3(moveTarget.x, 0.05f, moveTarget.y);
                    float pulse = 1f + Mathf.Sin(Time.time * 6f) * 0.12f;
                    indicator.transform.localScale = new Vector3(1.2f * pulse, 0.015f, 1.2f * pulse);
                }
            }
        }

        void UpdateAttack(Core.MatchManager m, float dt)
        {
            if (attackTarget == null || !attackTarget.Alive || stunTimer > 0f) return;
            float d = Vector2.Distance(Position, attackTarget.Position);
            if (d > attackRange + attackTarget.Radius + 0.2f) return;
            if (attackCooldown > 0f) return;
            float aspd = attackSpeed * (inventory != null ? inventory.AttackSpeedMultiplier : 1f);
            attackCooldown = 1f / Mathf.Max(0.2f, aspd);
            bool crit = Random.value < spec.stats.critChance;
            float dmg = ad * (crit ? 1.75f : 1f);
            if (spec.attackType == AttackType.Ranged)
                m.SpawnAutoProjectile(this, attackTarget, dmg, DamageType.Physical);
            else
            {
                attackTarget.TakeDamage(dmg, DamageType.Physical, this);
                if (inventory != null && inventory.lifestealPct > 0f) hp = Mathf.Min(maxHp, hp + dmg * inventory.lifestealPct);
                m.PlaySound("auto_attack_hit");
            }
            if (inventory != null) inventory.OnAutoAttack();
            if (loco != null) loco.PlayAction(LocomotionState.Attack, 0.45f / Mathf.Max(0.5f, aspd));
            m.PlaySound("weapon_swing");
            RevealFromAttack();
        }

        public void RevealFromAttack() { if (inBushId != null) stealthRevealTimer = Mathf.Max(stealthRevealTimer, BushAttackRevealSec); }

        void UpdateStealth(Core.MatchManager m, float dt)
        {
            var bush = m.Builder.BushAt(Position);
            inBushId = bush != null ? bush.id : null;
            bool hidden = false;
            if (inBushId != null && stealthRevealTimer <= 0f)
            {
                bool enemyInSame = false;
                foreach (var c in m.Champions)
                    if (c != this && c.alive && c.team != team && c.inBushId == inBushId) { enemyInSame = true; break; }
                hidden = !enemyInSame;
            }
            stealthed = hidden;
            crouching = inBushId != null; // crouch / crouch-walk inside stealth grass, no speed penalty
            if (inBushId != null && groundSpeed > 0.2f) m.Builder.Rustle(inBushId, 1f);
        }

        void UpdateVisuals(float dt)
        {
            if (loco != null) loco.Tick(groundSpeed, crouching, isSprinting, dt);
            if (renderers == null && modelHolder != null) renderers = modelHolder.GetComponentsInChildren<Renderer>(true);
            if (renderers == null) return;
            var player = match.m.Player;
            bool enemyOfPlayer = player != null && player.team != team;
            float target = 0f;
            if (stealthed) target = enemyOfPlayer ? 1f : 0.45f; // fully invisible to enemies; shadowed for allies/self
            shadowAmount = Mathf.MoveTowards(shadowAmount, target, dt * 4f);
            foreach (var r in renderers)
            {
                if (r == null) continue;
                bool hide = enemyOfPlayer && shadowAmount > 0.9f;
                r.enabled = !hide;
                if (!hide && r.material != null)
                {
                    var mat = r.material;
                    Color c = Color.Lerp(Color.white, new Color(0.35f, 0.4f, 0.55f), shadowAmount);
                    if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", c);
                    else if (mat.HasProperty("_Color")) mat.SetColor("_Color", c);
                }
            }
        }

        // ------------------------------------------------------------------
        public void TakeDamage(float amount, DamageType type, object source)
        {
            if (!alive) return;
            float dmg = amount;
            if (type == DamageType.Physical) dmg = amount * 100f / (100f + Mathf.Max(0f, armor));
            else if (type == DamageType.Magic) dmg = amount * 100f / (100f + Mathf.Max(0f, mr));
            if (shield > 0f)
            {
                float absorbed = Mathf.Min(shield, dmg);
                shield -= absorbed;
                dmg -= absorbed;
            }
            hp -= dmg;
            if (inBushId != null) stealthRevealTimer = Mathf.Max(stealthRevealTimer, 0.6f);
            if (hp <= 0f) Die(source);
        }

        void Die(object source)
        {
            alive = false;
            hp = 0f;
            deaths++;
            respawnTimer = ChampionDatabase.RespawnDelay(level);
            hasMoveTarget = false;
            attackTarget = null;
            velocity = Vector2.zero;
            groundSpeed = 0f;
            var killer = source as ChampionController;
            if (killer != null && killer != this)
            {
                killer.kills++;
                killer.AddXp(120f + level * 20f);
                if (killer.inventory != null) killer.inventory.gold += 300;
            }
            if (loco != null) loco.PlayAction(LocomotionState.Death, 1f);
            SetVisible(false);
            match.m.OnChampionDied(this, killer);
        }

        void SetVisible(bool v)
        {
            foreach (var r in GetComponentsInChildren<Renderer>(true)) r.enabled = v;
        }

        public void Respawn()
        {
            alive = true;
            RefreshStats();
            hp = maxHp; mana = maxMana;
            Vector3 p = spawnPoint;
            var col = match.m.Collision;
            if (col != null) { var f = col.FindFreeSpot(CollisionAndSpawn.Flat(p), Radius); p = new Vector3(f.x, 0f, f.y); }
            transform.position = p;
            SetVisible(true);
        }

        public void AddXp(float amount)
        {
            if (level >= ChampionDatabase.MaxLevel) return;
            xp += amount;
            while (level < ChampionDatabase.MaxLevel && xp >= xpToNext)
            {
                xp -= xpToNext;
                level++;
                xpToNext = ChampionDatabase.XpForLevel(level);
                RefreshStats();
            }
            if (level >= ChampionDatabase.MaxLevel) xp = 0f;
        }

        public void ApplySlow(float duration, float power) { slowTimer = Mathf.Max(slowTimer, duration); slowPower = Mathf.Max(slowPower, power); }
        public void ApplyRoot(float duration) { rootTimer = Mathf.Max(rootTimer, duration); }
        public void ApplyStun(float duration) { stunTimer = Mathf.Max(stunTimer, duration); }

        // ------------------------------------------------------------------
        // Lightweight bot behaviour: lane, fight nearby enemies, retreat when low.
        // ------------------------------------------------------------------
        void UpdateBot(Core.MatchManager m, float dt)
        {
            botThink -= dt;
            if (botThink > 0f) return;
            botThink = 0.35f + Random.value * 0.2f;
            if (hp < maxHp * 0.25f) { IssueMove(m.Map.FountainOf(team)); return; }
            var enemy = m.FindNearestEnemy(Position, team, 9f, this);
            if (enemy != null && !(enemy is ChampionController && ((ChampionController)enemy).stealthed))
            {
                attackTarget = enemy;
                hasMoveTarget = false;
                if (Random.value < 0.25f) CastAbility(Random.Range(0, level >= 6 ? 4 : 3));
                return;
            }
            var laneCfg = m.Map.Lane(lane);
            var path = new List<Vector2>(laneCfg.waypoints);
            if (team == Team.Red) path.Reverse();
            // Advance toward the enemy base along the lane.
            Vector2 best = path[path.Count - 1];
            float bestD = float.MaxValue;
            int bestIdx = 0;
            for (int i = 0; i < path.Count; i++)
            {
                float d = Vector2.Distance(Position, path[i]);
                if (d < bestD) { bestD = d; bestIdx = i; }
            }
            best = path[Mathf.Min(path.Count - 1, bestIdx + 1)];
            IssueMove(best);
        }
    }
}
