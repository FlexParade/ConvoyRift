using System.Collections.Generic;
using ConvoyRift.Combat;
using ConvoyRift.Core;
using ConvoyRift.Data;
using ConvoyRift.World;
using UnityEngine;

namespace ConvoyRift.Gameplay
{
    public enum MobArchetype { LaneMinion, LaneCaster, LaneElite, ForestStalker, ForestShaman, ForestGolem, ApexBehemoth, LaneGuardian }

    /// <summary>
    /// One mob / boss. Lane mobs march their lane in synchronized waves and may attack enemy convoys.
    /// Forest mobs are hard-leashed inside their forest den (never enter lanes, never attack convoys) and use
    /// telegraphed abilities: stalker pounce + rending bite/slow, golem/behemoth AoE ground slam, shaman 3-bolt volley + heal/root pulse.
    /// </summary>
    public class MobUnit : MonoBehaviour, IDamageable
    {
        public MatchManager match;
        public string id;
        public MobArchetype archetype;
        public Team team;
        public string lane;
        public ForestDen den;
        public bool isGuardian, isBoss, persistent;
        public Vector2 home;
        public List<Vector2> path = new List<Vector2>();
        public int waypointIndex = 1;

        public float hp, maxHp, ad, armor, mr, attackRange, attackSpeed, moveSpeed, radius = 0.6f;
        public int goldBounty, xpBounty;
        public bool alive = true;
        public float respawnTimer;
        public float groundSpeed;
        public float slowTimer, slowPower;

        IDamageable target;
        float attackCooldown;
        float abilityCd = 2f;
        float pendingTimer;
        string pendingKind;
        Vector2 pendingPoint;
        GameObject telegraph;
        int sideBias;
        float facing;
        LocomotionAnimator loco;
        Transform modelHolder;
        float aggroTimer;
        float patrolTimer;
        Vector2 patrolPoint;
        float returning;
        Renderer[] renderers;

        public bool IsForest { get { return archetype == MobArchetype.ForestStalker || archetype == MobArchetype.ForestShaman || archetype == MobArchetype.ForestGolem || archetype == MobArchetype.ApexBehemoth; } }
        public bool IsLaneMob { get { return archetype == MobArchetype.LaneMinion || archetype == MobArchetype.LaneCaster || archetype == MobArchetype.LaneElite; } }

        public string UnitId { get { return id; } }
        public Team UnitTeam { get { return team; } }
        public Vector2 Position { get { return new Vector2(transform.position.x, transform.position.z); } }
        public float Radius { get { return radius; } }
        public bool Alive { get { return alive; } }
        public string Kind
        {
            get
            {
                if (IsLaneMob) return archetype == MobArchetype.LaneElite ? "lane_elite" : "lane_minion";
                if (isGuardian) return "guardian";
                if (isBoss) return "boss";
                return "forest";
            }
        }

        public void Setup(MatchManager m, string unitId, MobArchetype a, Team t, Vector3 spawn, string modelPath, float height, Color fallback)
        {
            match = m; id = unitId; archetype = a; team = t;
            transform.position = new Vector3(spawn.x, 0f, spawn.z);
            home = new Vector2(spawn.x, spawn.z);
            modelHolder = new GameObject("Model").transform;
            modelHolder.SetParent(transform, false);
            loco = gameObject.AddComponent<LocomotionAnimator>();
            loco.naturalWalkSpeed = 2.4f;
            Color fc = fallback;
            float h = height;
            GlbAssetLoader.Instantiate(this, modelPath, modelHolder, () => Fallback(fc, h), inst =>
            {
                loco.Bind(inst.root, inst.animation);
                renderers = modelHolder.GetComponentsInChildren<Renderer>(true);
            });
            if (team != Team.Neutral)
            {
                var ring = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                Destroy(ring.GetComponent<Collider>());
                ring.transform.SetParent(transform, false);
                ring.transform.localScale = new Vector3(radius * 2.4f, 0.015f, radius * 2.4f);
                ring.transform.localPosition = new Vector3(0f, 0.025f, 0f);
                ring.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(Teams.ColorOf(team));
            }
            patrolPoint = home;
        }

        GameObject Fallback(Color c, float h)
        {
            var g = GameObject.CreatePrimitive(archetype == MobArchetype.ForestStalker ? PrimitiveType.Capsule : PrimitiveType.Capsule);
            Destroy(g.GetComponent<Collider>());
            g.transform.localScale = new Vector3(h * 0.45f, h * 0.5f, h * 0.45f);
            g.transform.localPosition = new Vector3(0f, h * 0.5f, 0f);
            if (archetype == MobArchetype.ForestStalker)
            {
                g.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
                g.transform.localScale = new Vector3(h * 0.5f, h * 0.8f, h * 0.5f);
                g.transform.localPosition = new Vector3(0f, h * 0.45f, 0f);
            }
            g.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(c);
            return g;
        }

        void Update()
        {
            if (match == null || !match.Running) return;
            float dt = Time.deltaTime;
            if (!alive)
            {
                if (persistent)
                {
                    respawnTimer -= dt;
                    if (respawnTimer <= 0f) Revive();
                }
                return;
            }
            attackCooldown -= dt;
            abilityCd -= dt;
            slowTimer -= dt;
            aggroTimer -= dt;
            Vector2 before = Position;
            if (IsLaneMob) UpdateLaneMob(dt);
            else if (isGuardian) UpdateGuardian(dt);
            else UpdateForestMob(dt);
            Vector2 after = Position;
            groundSpeed = dt > 0f ? Vector2.Distance(before, after) / dt : 0f;
            if (loco != null) loco.Tick(groundSpeed, false, false, dt);
        }

        // ------------------------------------------------------------------
        // Movement helpers with tangential avoidance + solid resolution
        // ------------------------------------------------------------------
        void MoveToward(Vector2 goal, float speed, float dt, bool stopAtGoal = true)
        {
            Vector2 pos = Position;
            Vector2 to = goal - pos;
            float d = to.magnitude;
            if (d < 0.12f && stopAtGoal) return;
            if (slowTimer > 0f) speed *= 1f - Mathf.Clamp(slowPower, 0f, 0.9f);
            Vector2 vel = to / Mathf.Max(d, 1e-4f) * speed;
            if (match.Collision != null) vel = match.Collision.Avoid(pos, vel, goal, radius, ref sideBias);
            Vector2 next = pos + vel * dt;
            if (d < speed * dt && stopAtGoal && match.Collision != null && !match.Collision.OverlapsAny(goal, radius)) next = goal;
            if (match.Collision != null) next = match.Collision.Resolve(next, radius);
            if (IsForest && den != null) next = MapDatabase.ClampToForest(match.Map, den, next);
            transform.position = new Vector3(next.x, 0f, next.y);
            if (vel.sqrMagnitude > 0.001f)
            {
                facing = Mathf.MoveTowardsAngle(facing, Mathf.Atan2(vel.x, vel.y) * Mathf.Rad2Deg, 540f * dt);
                transform.rotation = Quaternion.Euler(0f, facing, 0f);
            }
        }

        void FaceTarget(Vector2 p, float dt)
        {
            Vector2 to = p - Position;
            if (to.sqrMagnitude < 0.001f) return;
            facing = Mathf.MoveTowardsAngle(facing, Mathf.Atan2(to.x, to.y) * Mathf.Rad2Deg, 540f * dt);
            transform.rotation = Quaternion.Euler(0f, facing, 0f);
        }

        // ------------------------------------------------------------------
        // Lane mobs
        // ------------------------------------------------------------------
        void UpdateLaneMob(float dt)
        {
            target = AcquireLaneTarget();
            if (target != null)
            {
                float reach = attackRange + radius + target.Radius;
                float d = Vector2.Distance(Position, target.Position);
                if (d > reach) MoveToward(target.Position, moveSpeed * MinionTurretTuning.SpeedMult, dt);
                else
                {
                    FaceTarget(target.Position, dt);
                    if (attackCooldown <= 0f)
                    {
                        attackCooldown = 1f / attackSpeed;
                        if (loco != null) loco.PlayAction(LocomotionState.Attack, 0.5f);
                        if (attackRange > 3f) match.SpawnAutoProjectile(this, target, ad, DamageType.Physical);
                        else target.TakeDamage(ad, DamageType.Physical, this);
                    }
                }
                return;
            }
            if (waypointIndex < path.Count)
            {
                Vector2 wp = path[waypointIndex];
                if (Vector2.Distance(Position, wp) < 1.5f) waypointIndex++;
                else MoveToward(wp, moveSpeed * MinionTurretTuning.SpeedMult, dt);
            }
        }

        IDamageable AcquireLaneTarget()
        {
            IDamageable best = null;
            float bestScore = float.MaxValue;
            float aggro = 8.5f;
            foreach (var e in match.AllDamageables())
            {
                if (e == null || !e.Alive || e.UnitTeam == team) continue;
                string k = e.Kind;
                // Lane mobs fight enemy lane mobs, champions, convoys, turrets and the nexus.
                if (k == "forest" || k == "boss" || k == "guardian") continue;
                var champ = e as ChampionController;
                if (champ != null && champ.stealthed) continue;
                float d = Vector2.Distance(Position, e.Position);
                if (d > aggro + e.Radius) continue;
                float score = d;
                if (k == "champion") score -= 1.5f;
                if (k == "turret" || k == "nexus") score += 1f;
                if (score < bestScore) { bestScore = score; best = e; }
            }
            return best;
        }

        // ------------------------------------------------------------------
        // Lane guardian bosses (3 per lane per side), stationary ranged defenders.
        // ------------------------------------------------------------------
        void UpdateGuardian(float dt)
        {
            IDamageable best = null;
            float bd = attackRange + radius;
            foreach (var e in match.AllDamageables())
            {
                if (e == null || !e.Alive || e.UnitTeam == team) continue;
                string k = e.Kind;
                if (k != "champion" && k != "lane_minion" && k != "lane_elite") continue;
                var champ = e as ChampionController;
                if (champ != null && champ.stealthed) continue;
                float d = Vector2.Distance(Position, e.Position);
                float score = k == "champion" ? d - 3f : d;
                if (d <= bd && score < bestScore(best, bd, score)) { bd = score; best = e; }
            }
            if (best == null)
            {
                if (hp < maxHp) hp = Mathf.Min(maxHp, hp + maxHp * 0.01f * dt);
                if (Vector2.Distance(Position, home) > 0.5f) MoveToward(home, 3f, dt);
                return;
            }
            FaceTarget(best.Position, dt);
            if (attackCooldown <= 0f)
            {
                attackCooldown = 1f / attackSpeed;
                if (loco != null) loco.PlayAction(LocomotionState.Attack, 0.6f);
                match.SpawnHomingShot(this, best, ad, DamageType.Magic, 22f, Teams.ColorOf(team));
            }
        }

        static float bestScore(IDamageable best, float bd, float score) { return best == null ? float.MaxValue : bd; }

        // ------------------------------------------------------------------
        // Forest mobs: hard-leashed camps with telegraphed abilities
        // ------------------------------------------------------------------
        void UpdateForestMob(float dt)
        {
            // Acquire a champion inside the forest leash only.
            ChampionController prey = null;
            float pd = isBoss ? 9f : 7f;
            foreach (var c in match.Champions)
            {
                if (!c.alive || c.stealthed) continue;
                if (!MapDatabase.IsInsideForestLeash(match.Map, den, c.Position) && Vector2.Distance(c.Position, home) > (den != null ? den.leashRadius : 8f)) continue;
                float d = Vector2.Distance(Position, c.Position);
                if (d < pd) { pd = d; prey = c; }
            }
            if (prey == null && target is ChampionController && aggroTimer > 0f && ((ChampionController)target).alive) prey = (ChampionController)target;

            if (prey == null)
            {
                target = null;
                ClearTelegraph();
                pendingKind = null;
                if (hp < maxHp) hp = Mathf.Min(maxHp, hp + maxHp * 0.04f * dt);
                // Idle patrol inside the camp radius.
                patrolTimer -= dt;
                if (Vector2.Distance(Position, patrolPoint) < 0.3f || patrolTimer <= 0f)
                {
                    patrolTimer = 3f + Random.value * 3f;
                    float a = Random.value * Mathf.PI * 2f;
                    float r = den != null ? Random.value * den.campRadius : 2f;
                    patrolPoint = home + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r;
                    if (den != null) patrolPoint = MapDatabase.ClampToForest(match.Map, den, patrolPoint);
                }
                if (Vector2.Distance(Position, home) > (den != null ? den.leashRadius : 10f) || returning > 0f)
                {
                    returning = 0f;
                    MoveToward(home, moveSpeed, dt);
                }
                else if (Vector2.Distance(Position, patrolPoint) > 0.3f && patrolTimer < 2.5f) MoveToward(patrolPoint, moveSpeed * 0.5f, dt);
                return;
            }

            target = prey;
            float reach = attackRange + radius + prey.Radius;
            float dist = Vector2.Distance(Position, prey.Position);

            // Resolve a pending telegraphed ability.
            if (pendingKind != null)
            {
                pendingTimer -= dt;
                if (telegraph != null) telegraph.transform.Rotate(0f, 90f * dt, 0f);
                if (pendingTimer <= 0f) ResolveAbility(prey);
                return;
            }

            if (abilityCd <= 0f)
            {
                if (archetype == MobArchetype.ForestStalker && dist >= 2.2f && dist <= 7f)
                {
                    StartTelegraph("pounce", 0.4f, prey.Position, 2.6f, new Color(0.98f, 0.57f, 0.24f));
                    abilityCd = 4.8f;
                    return;
                }
                if ((archetype == MobArchetype.ForestGolem || archetype == MobArchetype.ApexBehemoth) && dist <= reach + 1.5f)
                {
                    float r = archetype == MobArchetype.ApexBehemoth ? 5.2f : 4.2f;
                    StartTelegraph("slam", 0.65f, prey.Position, r, new Color(0.75f, 0.52f, 0.99f));
                    abilityCd = 5.6f;
                    return;
                }
                if (archetype == MobArchetype.ForestShaman && dist <= reach + 1f)
                {
                    StartTelegraph("shaman_pulse", 0.55f, prey.Position, 4f, new Color(0.2f, 0.83f, 0.6f));
                    abilityCd = 5.2f;
                    return;
                }
            }

            if (dist > reach)
            {
                MoveToward(prey.Position, moveSpeed, dt);
                // If the prey left the forest, give up and return home (hard leash).
                if (den != null && !MapDatabase.IsInsideForestLeash(match.Map, den, prey.Position)) { target = null; returning = 1f; MoveToward(home, moveSpeed, dt); }
            }
            else
            {
                FaceTarget(prey.Position, dt);
                if (attackCooldown <= 0f)
                {
                    attackCooldown = 1f / Mathf.Max(0.1f, attackSpeed);
                    if (loco != null) loco.PlayAction(LocomotionState.Attack, 0.5f);
                    if (archetype == MobArchetype.ForestShaman) ShamanVolley(prey);
                    else if (archetype == MobArchetype.ForestGolem || archetype == MobArchetype.ApexBehemoth)
                    {
                        foreach (var c in match.Champions)
                            if (c.alive && Vector2.Distance(prey.Position, c.Position) <= 3.6f) c.TakeDamage(ad, DamageType.Physical, this);
                    }
                    else prey.TakeDamage(ad, DamageType.Physical, this);
                }
            }
        }

        void ShamanVolley(ChampionController prey)
        {
            Vector2 to = prey.Position - Position;
            float baseAng = Mathf.Atan2(to.x, to.y);
            float[] spread = { -0.18f, 0f, 0.18f };
            foreach (var s in spread)
            {
                float ang = baseAng + s;
                Vector3 dir = new Vector3(Mathf.Sin(ang), 0f, Mathf.Cos(ang));
                match.SpawnStraightShot(this, transform.position + Vector3.up * 1.4f, dir, ad * (s == 0f ? 0.65f : 0.45f), DamageType.Magic, 19f, new Color(0.2f, 0.83f, 0.6f), s == 0f ? prey : null);
            }
        }

        void StartTelegraph(string kind, float time, Vector2 at, float radius, Color color)
        {
            pendingKind = kind;
            pendingTimer = time;
            pendingPoint = at;
            if (den != null) pendingPoint = MapDatabase.ClampToForest(match.Map, den, pendingPoint);
            ClearTelegraph();
            telegraph = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Destroy(telegraph.GetComponent<Collider>());
            telegraph.name = "Telegraph_" + kind;
            telegraph.transform.position = new Vector3(pendingPoint.x, 0.06f, pendingPoint.y);
            telegraph.transform.localScale = new Vector3(radius * 2f, 0.02f, radius * 2f);
            var mat = MapBuilder.MakeMat(color);
            telegraph.GetComponent<Renderer>().sharedMaterial = mat;
        }

        void ClearTelegraph()
        {
            if (telegraph != null) Destroy(telegraph);
            telegraph = null;
        }

        void ResolveAbility(ChampionController prey)
        {
            string kind = pendingKind;
            pendingKind = null;
            ClearTelegraph();
            if (loco != null) loco.PlayAction(LocomotionState.Attack, 0.5f);
            if (kind == "pounce")
            {
                Vector2 to = pendingPoint - Position;
                float ld = to.magnitude;
                if (ld > 0.2f)
                {
                    Vector2 next = Position + to / ld * Mathf.Min(ld, 4.2f);
                    if (den != null) next = MapDatabase.ClampToForest(match.Map, den, next);
                    if (match.Collision != null) next = match.Collision.Resolve(next, radius);
                    transform.position = new Vector3(next.x, 0f, next.y);
                }
                foreach (var c in match.Champions)
                {
                    if (!c.alive || Vector2.Distance(Position, c.Position) > 2.8f) continue;
                    c.TakeDamage(ad * 1.35f, DamageType.Physical, this);
                    c.ApplySlow(1.1f, 0.28f);
                }
                match.SpawnImpact(transform.position + Vector3.up * 0.3f, new Color(0.98f, 0.45f, 0.1f));
            }
            else if (kind == "slam")
            {
                float r = archetype == MobArchetype.ApexBehemoth ? 5.2f : 4.2f;
                foreach (var c in match.Champions)
                {
                    if (!c.alive) continue;
                    float cd = Vector2.Distance(pendingPoint, c.Position);
                    if (cd > r) continue;
                    c.TakeDamage(ad * 1.45f, DamageType.Physical, this);
                    c.ApplySlow(1.5f, 0.38f);
                    if (cd > 0.1f)
                    {
                        Vector2 k = (c.Position - pendingPoint) / cd;
                        Vector2 np = c.Position + k * 2f;
                        if (match.Collision != null) np = match.Collision.Resolve(np, c.Radius);
                        c.transform.position = new Vector3(np.x, 0f, np.y);
                    }
                }
                match.SpawnImpact(new Vector3(pendingPoint.x, 0.2f, pendingPoint.y), new Color(0.66f, 0.33f, 0.97f));
            }
            else if (kind == "shaman_pulse")
            {
                foreach (var ally in match.Mobs.Units)
                {
                    if (ally == null || !ally.alive || !ally.IsForest || Vector2.Distance(Position, ally.Position) > 6.5f) continue;
                    ally.hp = Mathf.Min(ally.maxHp, ally.hp + ally.maxHp * 0.08f);
                }
                foreach (var c in match.Champions)
                {
                    if (!c.alive || Vector2.Distance(pendingPoint, c.Position) > 4f) continue;
                    c.TakeDamage(ad * 0.85f, DamageType.Magic, this);
                    c.ApplyRoot(0.8f);
                    c.ApplySlow(1.6f, 0.5f);
                }
                match.SpawnImpact(new Vector3(pendingPoint.x, 0.2f, pendingPoint.y), new Color(0.2f, 0.83f, 0.6f));
            }
        }

        public void OnDamagedBy(object source)
        {
            var c = source as ChampionController;
            if (c != null && IsForest) { target = c; aggroTimer = 4f; }
            lastHit = source;
        }
        object lastHit;

        public void TakeDamage(float amount, DamageType type, object source)
        {
            if (!alive) return;
            float dmg = amount;
            if (type == DamageType.Physical) dmg = amount * 100f / (100f + Mathf.Max(0f, armor));
            else if (type == DamageType.Magic) dmg = amount * 100f / (100f + Mathf.Max(0f, mr));
            hp -= dmg;
            OnDamagedBy(source);
            if (hp <= 0f) Die(source);
        }

        void Die(object source)
        {
            alive = false;
            hp = 0f;
            ClearTelegraph();
            var killer = source as ChampionController;
            if (killer == null && lastHit is ChampionController) killer = (ChampionController)lastHit;
            if (killer != null)
            {
                killer.AddXp(xpBounty);
                if (killer.inventory != null) killer.inventory.gold += goldBounty;
                if (IsLaneMob) killer.cs++;
            }
            match.OnMobDied(this);
            if (persistent) { respawnTimer = isBoss ? 90f : 60f; SetVisible(false); }
            else Destroy(gameObject, 0.05f);
        }

        void Revive()
        {
            alive = true;
            hp = maxHp;
            transform.position = new Vector3(home.x, 0f, home.y);
            SetVisible(true);
            match.OnMobRespawned(this);
        }

        void SetVisible(bool v)
        {
            foreach (var r in GetComponentsInChildren<Renderer>(true)) if (r != null) r.enabled = v;
        }
    }

    public static class MinionTurretTuning
    {
        public const float SpeedMult = 1.4f;
        public const float WaveInterval = 25f;
        public const float FirstWaveAt = 3f;
    }

    /// <summary>
    /// Spawns synchronized lane waves (all lanes, both teams, same tick), hard-leashed forest camps,
    /// the 90-second jungle boss and 3 lane guardian bosses per lane on both sides.
    /// </summary>
    public class MobAndBossSystem : MonoBehaviour
    {
        public MatchManager match;
        public readonly List<MobUnit> Units = new List<MobUnit>();
        public float nextWaveAt = MinionTurretTuning.FirstWaveAt;
        public int waveCount;
        public float nextForestWaveAt = 20f;
        public int forestWave;
        public float nextBehemothAt = 90f;
        public bool behemothAlive;
        public MobUnit behemoth;

        public float NextWaveIn { get { return Mathf.Max(0f, nextWaveAt - match.MatchTime); } }
        public float NextBossIn { get { return behemothAlive ? 0f : Mathf.Max(0f, nextBehemothAt - match.MatchTime); } }

        public void Init(MatchManager m)
        {
            match = m;
            foreach (var u in Units) if (u != null) Destroy(u.gameObject);
            Units.Clear();
            nextWaveAt = MinionTurretTuning.FirstWaveAt;
            waveCount = 0;
            nextForestWaveAt = 15f;
            forestWave = 0;
            nextBehemothAt = 90f;
            behemothAlive = false;
            SpawnLaneGuardians();
            SpawnForestCamps();
        }

        void Update()
        {
            if (match == null || !match.Running) return;
            float t = match.MatchTime;
            if (t >= nextWaveAt)
            {
                SpawnSynchronizedWave();
                nextWaveAt += MinionTurretTuning.WaveInterval;
            }
            if (t >= nextForestWaveAt)
            {
                forestWave++;
                RespawnForestCamps();
                nextForestWaveAt += 45f;
            }
            if (!behemothAlive && t >= nextBehemothAt) SpawnBehemoth();
            Units.RemoveAll(u => u == null);
        }

        MobUnit Create(string id, MobArchetype a, Team t, Vector3 spawn, string model, float height, Color c)
        {
            var go = new GameObject(id);
            go.transform.SetParent(transform, false);
            var u = go.AddComponent<MobUnit>();
            u.Setup(match, id, a, t, spawn, model, height, c);
            Units.Add(u);
            return u;
        }

        /// <summary>Every lane and both teams spawn on the exact same tick.</summary>
        public void SpawnSynchronizedWave()
        {
            waveCount++;
            bool siege = waveCount % 3 == 0;
            float scale = 1f + match.MatchTime / 240f;
            var map = match.Map;
            foreach (var lane in map.lanes)
            {
                foreach (var team in new[] { Team.Blue, Team.Red })
                {
                    var types = new List<MobArchetype> { MobArchetype.LaneMinion, MobArchetype.LaneMinion, MobArchetype.LaneMinion, MobArchetype.LaneCaster, MobArchetype.LaneCaster, MobArchetype.LaneCaster };
                    if (siege) types.Add(MobArchetype.LaneElite);
                    for (int i = 0; i < types.Count; i++)
                    {
                        var type = types[i];
                        bool elite = type == MobArchetype.LaneElite;
                        Vector3 spawn = match.Collision.LaneMobSpawn(lane, team, i);
                        string model = elite ? "models/mobs/lane_elite.glb" : "models/mobs/lane_minion.glb";
                        float height = elite ? 1.55f * 1.45f : 1.3f;
                        var u = Create("minion-" + waveCount + "-" + lane.id + "-" + team + "-" + i, type, team, spawn, model, height, team == Team.Blue ? new Color(0.3f, 0.5f, 0.9f) : new Color(0.9f, 0.35f, 0.3f));
                        u.lane = lane.id;
                        u.path = new List<Vector2>(lane.waypoints);
                        if (team == Team.Red) u.path.Reverse();
                        u.waypointIndex = 1;
                        if (type == MobArchetype.LaneMinion) { u.maxHp = 450f; u.ad = 14f; u.attackRange = 1.8f; u.moveSpeed = 2.45f; u.attackSpeed = 0.8f; u.radius = 0.6f; u.goldBounty = 21; u.xpBounty = 60; }
                        else if (type == MobArchetype.LaneCaster) { u.maxHp = 290f; u.ad = 24f; u.attackRange = 7f; u.moveSpeed = 2.45f; u.attackSpeed = 0.67f; u.radius = 0.55f; u.goldBounty = 14; u.xpBounty = 30; }
                        else { u.maxHp = 1500f; u.ad = 70f; u.attackRange = 8f; u.moveSpeed = 2.1f; u.attackSpeed = 0.6f; u.radius = 1.3f; u.goldBounty = 110; u.xpBounty = 190; }
                        u.maxHp *= scale; u.ad *= scale; u.hp = u.maxHp;
                        u.armor = elite ? 20f : 0f;
                    }
                }
            }
            match.Announce("Minion wave " + waveCount + " marches out on all lanes");
        }

        struct ForestSpec { public float hp, ad, speed, range, asp, radius, armor, mr; public int gold, xp; public float height; public string model; }

        static ForestSpec Spec(MobArchetype a)
        {
            // Visual heights follow the manifest: champions 1.9 m; stalker 1.45 m (quadruped), shaman 2.25 m, golem 2.40 m (~1.15-1.3x), behemoth 4.2 m.
            switch (a)
            {
                case MobArchetype.ForestStalker: return new ForestSpec { hp = 760, ad = 42, speed = 2.8f, range = 2.0f, asp = 1.15f, radius = 1.0f, armor = 20, mr = 18, gold = 80, xp = 105, height = 1.45f, model = "models/mobs/forest_stalker.glb" };
                case MobArchetype.ForestGolem: return new ForestSpec { hp = 2300, ad = 95, speed = 2.4f, range = 2.8f, asp = 0.55f, radius = 1.9f, armor = 60, mr = 45, gold = 190, xp = 240, height = 2.4f, model = "models/mobs/forest_golem.glb" };
                case MobArchetype.ForestShaman: return new ForestSpec { hp = 1150, ad = 78, speed = 2.5f, range = 8.5f, asp = 0.7f, radius = 1.3f, armor = 28, mr = 40, gold = 150, xp = 200, height = 2.25f, model = "models/mobs/forest_shaman.glb" };
                default: return new ForestSpec { hp = 5200, ad = 165, speed = 2.2f, range = 3.8f, asp = 0.5f, radius = 3.0f, armor = 70, mr = 60, gold = 500, xp = 520, height = 4.2f, model = "models/monsters/apex_behemoth.glb" };
            }
        }

        void SpawnForestCamps()
        {
            forestWave = 1;
            FillCamps(false);
        }

        void RespawnForestCamps()
        {
            FillCamps(forestWave % 2 == 0);
        }

        void FillCamps(bool golemWave)
        {
            var map = match.Map;
            float scale = 1f + match.MatchTime / 600f;
            for (int i = 0; i < map.forestDens.Count; i++)
            {
                var den = map.forestDens[i];
                if (map.mode == GameMode.FiveVFive && den.id == "center-grove") continue; // behemoth pit area kept separate
                int aliveHere = 0;
                foreach (var u in Units) if (u != null && u.alive && u.IsForest && u.den == den && !u.isBoss) aliveHere++;
                if (aliveHere > 0) continue;
                var list = new List<MobArchetype>();
                if (golemWave && i % 2 == 0) { list.Add(MobArchetype.ForestGolem); list.Add(MobArchetype.ForestShaman); }
                else
                {
                    int pack = map.mode == GameMode.TwoVTwo ? 2 : 3;
                    for (int k = 0; k < pack; k++) list.Add(MobArchetype.ForestStalker);
                    if (i % 2 == 1) list.Add(MobArchetype.ForestShaman);
                }
                for (int k = 0; k < list.Count; k++)
                {
                    var s = Spec(list[k]);
                    Vector3 spawn = match.Collision.ForestMobSpawn(den, k, list.Count);
                    var u = Create("forest-" + den.id + "-" + forestWave + "-" + k, list[k], Team.Neutral, spawn, s.model, s.height, new Color(0.45f, 0.3f, 0.6f));
                    u.den = den;
                    u.home = den.position;
                    u.maxHp = s.hp * scale; u.hp = u.maxHp; u.ad = s.ad * scale;
                    u.moveSpeed = s.speed; u.attackRange = s.range; u.attackSpeed = s.asp; u.radius = s.radius;
                    u.armor = s.armor; u.mr = s.mr; u.goldBounty = s.gold; u.xpBounty = s.xp;
                }
            }
        }

        void SpawnBehemoth()
        {
            var map = match.Map;
            var den = map.forestDens.Count > 0 ? map.forestDens[0] : null;
            float best = float.MaxValue;
            foreach (var d in map.forestDens)
            {
                float dist = Vector2.Distance(d.position, map.bossPit);
                if (dist < best) { best = dist; den = d; }
            }
            var s = Spec(MobArchetype.ApexBehemoth);
            Vector2 p = map.bossPit;
            if (den != null && Vector2.Distance(p, den.position) > den.leashRadius) p = den.position;
            behemoth = Create("apex-behemoth", MobArchetype.ApexBehemoth, Team.Neutral, new Vector3(p.x, 0f, p.y), s.model, s.height, new Color(0.75f, 0.15f, 0.83f));
            behemoth.den = den;
            behemoth.home = p;
            behemoth.isBoss = true;
            behemoth.persistent = false;
            float scale = 1f + match.MatchTime / 600f;
            behemoth.maxHp = s.hp * scale; behemoth.hp = behemoth.maxHp; behemoth.ad = s.ad * scale;
            behemoth.moveSpeed = s.speed; behemoth.attackRange = s.range; behemoth.attackSpeed = s.asp; behemoth.radius = s.radius;
            behemoth.armor = s.armor; behemoth.mr = s.mr; behemoth.goldBounty = s.gold; behemoth.xpBounty = s.xp;
            behemothAlive = true;
            match.Announce("The Apex Rift Behemoth has spawned in the jungle!");
            match.PlaySound("jungle_spawn_roar");
        }

        void SpawnLaneGuardians()
        {
            foreach (var g in match.Map.laneGuardians)
            {
                bool golem = g.tier != "outer";
                string model = golem ? "models/mobs/forest_golem.glb" : "models/mobs/lane_elite.glb";
                float scale = g.tier == "outer" ? 1.9f : g.tier == "inner" ? 2.1f : 2.35f;
                float baseH = golem ? 2.4f : 1.55f;
                var u = Create(g.id, MobArchetype.LaneGuardian, g.team, new Vector3(g.position.x, 0f, g.position.y), model, Mathf.Min(baseH * scale * 0.75f, 3.6f), Teams.ColorOf(g.team));
                u.isGuardian = true;
                u.persistent = true;
                u.lane = g.lane;
                u.home = g.position;
                u.maxHp = g.tier == "outer" ? 2600f : g.tier == "inner" ? 3400f : 4400f;
                u.ad = g.tier == "outer" ? 85f : g.tier == "inner" ? 105f : 130f;
                u.armor = g.tier == "outer" ? 45f : g.tier == "inner" ? 55f : 65f;
                u.mr = u.armor;
                u.attackRange = g.tier == "citadel" ? 8f : 7.5f;
                u.attackSpeed = 0.7f;
                u.moveSpeed = 0f;
                u.radius = 1.6f * scale * 0.8f;
                u.goldBounty = g.tier == "outer" ? 160 : g.tier == "inner" ? 220 : 300;
                u.xpBounty = g.tier == "outer" ? 200 : g.tier == "inner" ? 270 : 360;
                u.hp = u.maxHp;
            }
        }

        public void NotifyBossDied(MobUnit u)
        {
            if (u == behemoth)
            {
                behemothAlive = false;
                nextBehemothAt = match.MatchTime + 90f;
                match.Announce("The Apex Rift Behemoth has been slain! It returns in 90 seconds.");
            }
        }
    }
}
