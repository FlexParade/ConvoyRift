using System.Collections.Generic;
using ConvoyRift.Combat;
using ConvoyRift.Data;
using ConvoyRift.Gameplay;
using ConvoyRift.World;
using UnityEngine;

namespace ConvoyRift.Core
{
    /// <summary>Lane crystal turret / base nexus runtime state.</summary>
    public class StructureUnit : MonoBehaviour, IDamageable
    {
        public MatchManager match;
        public string id;
        public Team team;
        public string lane, tier;
        public bool isNexus;
        public float hp, maxHp, ad, range = 9.5f, radius = 1.7f;
        public bool alive = true;
        public bool vulnerable = true;
        float attackCooldown;
        IDamageable target;
        Vector3 baseScale;

        public string UnitId { get { return id; } }
        public Team UnitTeam { get { return team; } }
        public Vector2 Position { get { return new Vector2(transform.position.x, transform.position.z); } }
        public float Radius { get { return radius; } }
        public bool Alive { get { return alive; } }
        public string Kind { get { return isNexus ? "nexus" : "turret"; } }

        public void Init(MatchManager m, string sid, Team t, string laneId, string tierId, bool nexus, float maxhp, float damage)
        {
            match = m; id = sid; team = t; lane = laneId; tier = tierId; isNexus = nexus;
            maxHp = hp = maxhp; ad = damage;
            radius = nexus ? MapBuilder.NexusRadius : MapBuilder.TurretRadius;
            range = nexus ? 0f : 9.5f;
            baseScale = transform.localScale;
        }

        void Update()
        {
            if (match == null || !match.Running || !alive || isNexus) return;
            float dt = Time.deltaTime;
            attackCooldown -= dt;
            if (target == null || !target.Alive || Vector2.Distance(Position, target.Position) > range + target.Radius || IsHidden(target))
                target = Acquire();
            if (target != null && attackCooldown <= 0f)
            {
                attackCooldown = 1f;
                match.SpawnHomingShot(this, target, ad, DamageType.Physical, 26f, Teams.ColorOf(team));
                match.PlaySound("turret_shot");
            }
        }

        static bool IsHidden(IDamageable e)
        {
            var c = e as ChampionController;
            return c != null && c.stealthed;
        }

        IDamageable Acquire()
        {
            IDamageable best = null;
            float bd = float.MaxValue;
            bool bestChamp = false;
            foreach (var e in match.AllDamageables())
            {
                if (e == null || !e.Alive || e.UnitTeam == team || e.UnitTeam == Team.Neutral) continue;
                string k = e.Kind;
                if (k != "lane_minion" && k != "lane_elite" && k != "champion") continue;
                if (IsHidden(e)) continue;
                float d = Vector2.Distance(Position, e.Position);
                if (d > range + e.Radius) continue;
                bool champ = k == "champion";
                // Turrets prefer lane mobs, but switch to champions attacking allied champions is skipped for simplicity.
                if (best == null || (!champ && bestChamp) || (champ == bestChamp && d < bd)) { best = e; bd = d; bestChamp = champ; }
            }
            return best;
        }

        public void TakeDamage(float amount, DamageType type, object source)
        {
            if (!alive) return;
            if (isNexus && !vulnerable) return;
            float dmg = type == DamageType.True ? amount : amount * 100f / (100f + 40f);
            hp -= dmg;
            if (hp <= 0f)
            {
                hp = 0f;
                alive = false;
                if (match.Collision != null) match.Collision.SetObstacleActive(id, false);
                foreach (var r in GetComponentsInChildren<Renderer>(true)) r.enabled = false;
                var champ = source as ChampionController;
                if (champ != null && champ.inventory != null) champ.inventory.gold += isNexus ? 0 : 150;
                match.OnStructureDestroyed(this);
            }
        }
    }

    /// <summary>
    /// Match flow: builds the arena, spawns champions on their fountain start, stations convoys at every lane crystal,
    /// runs structures, projectiles, win/lose and audio.
    /// </summary>
    public class MatchManager : MonoBehaviour
    {
        public MapBuilder Builder;
        public CollisionAndSpawn Collision;
        public MobAndBossSystem Mobs;
        public Camera GameCamera;

        public MapConfig Map { get; private set; }
        public GameMode Mode { get; private set; }
        public bool Running { get; private set; }
        public float MatchTime { get; private set; }
        public Team Winner { get; private set; } = Team.Neutral;
        public string Announcement { get; private set; } = "";
        public float AnnouncementTimer;

        public readonly List<ChampionController> Champions = new List<ChampionController>();
        public readonly List<StructureUnit> Structures = new List<StructureUnit>();
        public readonly List<ConvoyDefenseController> Convoys = new List<ConvoyDefenseController>();
        public ChampionController Player { get; private set; }

        readonly Dictionary<string, AudioClip> sounds = new Dictionary<string, AudioClip>();
        AudioSource sfx;
        AudioSource music;
        System.Func<Vector2, bool> uiBlocker;

        public void SetUIBlocker(System.Func<Vector2, bool> blocker) { uiBlocker = blocker; }
        public bool PointerOverUI(Vector2 screen) { return uiBlocker != null && uiBlocker(screen); }

        public void SetupAudio()
        {
            if (sfx != null) return;
            sfx = gameObject.AddComponent<AudioSource>();
            music = gameObject.AddComponent<AudioSource>();
            music.loop = true;
            music.volume = 0.35f;
            string[] names = { "auto_attack_hit", "weapon_swing", "spell_cast_q", "spell_cast_w", "spell_cast_e", "spell_cast_r", "turret_shot", "truck_explosion", "jungle_spawn_roar", "announcer_kill", "announcer_objective", "announcer_victory", "announcer_defeat", "battle_music_loop" };
            foreach (var n in names)
            {
                string key = n;
                StartCoroutine(StreamingAssetCache.LoadAudio("audio/" + key + ".ogg", clip =>
                {
                    if (clip == null) return;
                    sounds[key] = clip;
                    if (key == "battle_music_loop") { music.clip = clip; music.Play(); }
                }));
            }
        }

        public void PlaySound(string key)
        {
            AudioClip c;
            if (sfx != null && sounds.TryGetValue(key, out c) && c != null) sfx.PlayOneShot(c, 0.6f);
        }

        public void Announce(string msg)
        {
            Announcement = msg;
            AnnouncementTimer = 3.5f;
        }

        // ------------------------------------------------------------------
        public void StartMatch(GameMode mode, string playerChampionId)
        {
            ClearMatch();
            Mode = mode;
            Map = MapDatabase.Get(mode);
            Builder.Build(Map, Collision);
            MatchTime = 0f;
            Winner = Team.Neutral;

            SpawnStructures();
            SpawnChampions(playerChampionId);
            SpawnStationedConvoys();
            Mobs.Init(this);
            SetupCamera();
            Running = true;
            Announce(MapDatabase.Label(mode) + " - destroy the enemy Nexus!");
        }

        void ClearMatch()
        {
            Running = false;
            foreach (var c in Champions) if (c != null) Destroy(c.gameObject);
            Champions.Clear();
            foreach (var s in Structures) if (s != null) Destroy(s.gameObject);
            Structures.Clear();
            foreach (var c in Convoys) if (c != null) Destroy(c.gameObject);
            Convoys.Clear();
            foreach (var p in FindObjectsOfType<HomingProjectile>()) Destroy(p.gameObject);
            Player = null;
        }

        void SpawnStructures()
        {
            foreach (var team in new[] { Team.Blue, Team.Red })
            {
                string id = "nexus-" + (team == Team.Blue ? "blue" : "red");
                Transform view;
                if (!Builder.structures.TryGetValue(id, out view)) continue;
                var s = view.gameObject.AddComponent<StructureUnit>();
                s.Init(this, id, team, "", "nexus", true, Map.nexusHp, 0f);
                Structures.Add(s);
            }
            foreach (var t in Map.turrets)
            {
                Transform view;
                if (!Builder.structures.TryGetValue(t.id, out view)) continue;
                var s = view.gameObject.AddComponent<StructureUnit>();
                s.Init(this, t.id, t.team, t.lane, t.tier, false, t.hp, t.ad);
                Structures.Add(s);
            }
        }

        void SpawnChampions(string playerChampionId)
        {
            int size = Map.teamSize;
            var roster = ChampionDatabase.All;
            string[] laneCycle = Map.lanes.Count == 4
                ? new[] { "top", "upper-mid", "lower-mid", "bot", "lower-mid" }
                : new[] { "mid", "top", "bot", "mid", "top" };
            foreach (var team in new[] { Team.Blue, Team.Red })
            {
                for (int i = 0; i < size; i++)
                {
                    bool isPlayer = team == Team.Blue && i == 0;
                    string champId;
                    if (isPlayer) champId = playerChampionId;
                    else champId = roster[(i + (team == Team.Blue ? 1 : 5) + (int)Mode) % roster.Count].id;
                    var spec = ChampionDatabase.Get(champId);
                    // Spawn directly on top of the team start (spawn fountain shrine).
                    Vector3 spawn = Collision.ChampionSpawn(team, i, size);
                    var go = new GameObject(team + "-" + i + "-" + spec.id);
                    go.transform.SetParent(transform, false);
                    var c = go.AddComponent<ChampionController>();
                    c.Init(this, team + "-" + i, spec, team, isPlayer, laneCycle[i % laneCycle.Length], spawn);
                    Champions.Add(c);
                    if (isPlayer) Player = c;
                }
            }
        }

        /// <summary>
        /// Convoys are permanently stationed at both teams' lane crystals in every lane (never spawn from base).
        /// Each convoy parks just off the lane beside its crystal.
        /// </summary>
        void SpawnStationedConvoys()
        {
            foreach (var t in Map.turrets)
            {
                var lane = Map.Lane(t.lane);
                // Lane direction at the turret.
                Vector2 dir = LaneDirectionAt(lane, t.position);
                Vector2 side = new Vector2(-dir.y, dir.x);
                float offset = MapBuilder.TurretRadius + 2.4f + 0.6f;
                Vector2 p = t.position + side * offset;
                if (Mathf.Max(Mathf.Abs(p.x), Mathf.Abs(p.y)) > Map.halfSize - 3f) p = t.position - side * offset;
                p = Collision.FindFreeSpot(p, 2.4f);
                // Face along the lane toward the enemy side.
                Vector2 face = t.team == Team.Blue ? p + dir : p - dir;
                var go = new GameObject("Convoy-" + t.id);
                go.transform.SetParent(transform, false);
                var convoy = go.AddComponent<ConvoyDefenseController>();
                convoy.Init(this, "convoy-" + t.id, t.team, t.lane, t.id, p, face);
                Convoys.Add(convoy);
            }
        }

        static Vector2 LaneDirectionAt(LaneConfig lane, Vector2 p)
        {
            float best = float.MaxValue;
            Vector2 dir = Vector2.right;
            for (int i = 0; i < lane.waypoints.Count - 1; i++)
            {
                float d = MapDatabase.DistanceToSegment(p, lane.waypoints[i], lane.waypoints[i + 1]);
                if (d < best) { best = d; dir = (lane.waypoints[i + 1] - lane.waypoints[i]).normalized; }
            }
            return dir;
        }

        void SetupCamera()
        {
            if (GameCamera == null) GameCamera = Camera.main;
            if (GameCamera == null) return;
            GameCamera.orthographic = false;
            GameCamera.fieldOfView = 40f;
            GameCamera.farClipPlane = 600f;
        }

        void LateUpdate()
        {
            if (GameCamera == null || Player == null) return;
            Vector3 focus = Player.transform.position;
            // Isometric MOBA angle ~55 degrees from horizontal.
            Quaternion rot = Quaternion.Euler(55f, 45f, 0f);
            float dist = 30f;
            Vector3 desired = focus - rot * Vector3.forward * dist;
            GameCamera.transform.rotation = rot;
            GameCamera.transform.position = Vector3.Lerp(GameCamera.transform.position, desired, 1f - Mathf.Exp(-6f * Time.deltaTime));
        }

        void Update()
        {
            if (!Running) return;
            MatchTime += Time.deltaTime;
            AnnouncementTimer -= Time.deltaTime;
            UpdateNexusVulnerability();
        }

        void UpdateNexusVulnerability()
        {
            foreach (var n in Structures)
            {
                if (!n.isNexus) continue;
                bool anyTurret = false;
                foreach (var t in Structures) if (!t.isNexus && t.team == n.team && t.alive) { anyTurret = true; break; }
                n.vulnerable = !anyTurret;
            }
        }

        // ------------------------------------------------------------------
        // Queries
        // ------------------------------------------------------------------
        public IEnumerable<IDamageable> AllDamageables()
        {
            foreach (var c in Champions) if (c != null) yield return c;
            if (Mobs != null) foreach (var m in Mobs.Units) if (m != null) yield return m;
            foreach (var s in Structures) if (s != null) yield return s;
            foreach (var c in Convoys) if (c != null) yield return c;
        }

        public IDamageable FindNearestEnemy(Vector2 p, Team team, float range, object exclude)
        {
            IDamageable best = null;
            float bd = range;
            foreach (var e in AllDamageables())
            {
                if (e == null || !e.Alive || ReferenceEquals(e, exclude)) continue;
                if (e.UnitTeam == team) continue;
                var champ = e as ChampionController;
                if (champ != null && champ.stealthed) continue;
                float d = Vector2.Distance(p, e.Position) - e.Radius;
                if (d < bd) { bd = d; best = e; }
            }
            return best;
        }

        public IDamageable FindEnemyNear(Vector2 p, Team team, float range)
        {
            return FindNearestEnemy(p, team, range, null);
        }

        public IDamageable FindHostileAt(Vector2 p, Team team, float radius, object source)
        {
            foreach (var e in AllDamageables())
            {
                if (e == null || !e.Alive || ReferenceEquals(e, source)) continue;
                if (e.UnitTeam == team) continue;
                var mob = source as MobUnit;
                if (mob != null && mob.IsForest && e.Kind == "convoy") continue;
                var champ = e as ChampionController;
                if (champ != null && champ.stealthed && champ.team != team) continue;
                if (Vector2.Distance(p, e.Position) <= radius + e.Radius) return e;
            }
            return null;
        }

        // ------------------------------------------------------------------
        // Combat helpers
        // ------------------------------------------------------------------
        public void DamageArea(Vector2 center, float radius, float damage, DamageType type, Team team, object source, CrowdControlSpec cc)
        {
            foreach (var e in AllDamageables())
            {
                if (e == null || !e.Alive || ReferenceEquals(e, source) || e.UnitTeam == team) continue;
                var champ = e as ChampionController;
                if (champ != null && champ.stealthed) continue;
                if (Vector2.Distance(center, e.Position) > radius + e.Radius) continue;
                e.TakeDamage(damage, type, source);
                if (champ != null && cc != null && cc.type != CrowdControlType.None)
                {
                    if (cc.type == CrowdControlType.Slow) champ.ApplySlow(cc.duration, cc.strength > 0f ? cc.strength : 0.3f);
                    else if (cc.type == CrowdControlType.Root) champ.ApplyRoot(cc.duration);
                    else champ.ApplyStun(cc.duration);
                }
            }
            RevealBushesAt(center, radius, team);
            SpawnImpact(new Vector3(center.x, 0.2f, center.y), Color.white);
        }

        public void SpawnSkillshot(ChampionController owner, Vector2 dir, AbilitySpec a, float damage)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(go.GetComponent<Collider>());
            go.name = "Skillshot_" + a.name;
            var p = go.AddComponent<HomingProjectile>();
            p.Setup(this, owner.transform.position + Vector3.up * 1.1f, new Vector3(dir.x, 0f, dir.y), a.vfxColor, Mathf.Max(0.35f, a.radius * 0.5f));
            p.team = owner.team;
            p.source = owner;
            p.damage = damage;
            p.damageType = a.damageType;
            p.speed = a.projectileSpeed > 0f ? a.projectileSpeed : 20f;
            p.maxDistance = Mathf.Max(4f, a.range);
            p.radius = Mathf.Max(0.4f, a.radius * 0.5f);
            p.revealBushes = true;
        }

        public void SpawnAutoProjectile(object owner, IDamageable target, float damage, DamageType type)
        {
            Team team = Team.Neutral;
            Vector3 origin = Vector3.zero;
            var champ = owner as ChampionController;
            var mob = owner as MobUnit;
            if (champ != null) { team = champ.team; origin = champ.transform.position; }
            if (mob != null) { team = mob.team; origin = mob.transform.position; }
            SpawnHomingShot(owner, target, damage, type, 24f, Teams.ColorOf(team), origin + Vector3.up * 1.1f);
        }

        public void SpawnHomingShot(object owner, IDamageable target, float damage, DamageType type, float speed, Color color)
        {
            Vector3 origin = Vector3.zero;
            var comp = owner as Component;
            if (comp != null) origin = comp.transform.position;
            SpawnHomingShot(owner, target, damage, type, speed, color, origin + Vector3.up * 2f);
        }

        public void SpawnHomingShot(object owner, IDamageable target, float damage, DamageType type, float speed, Color color, Vector3 origin)
        {
            Team team = Team.Neutral;
            var champ = owner as ChampionController;
            var mob = owner as MobUnit;
            var st = owner as StructureUnit;
            if (champ != null) team = champ.team;
            if (mob != null) team = mob.team;
            if (st != null) team = st.team;
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(go.GetComponent<Collider>());
            go.name = "HomingShot";
            var p = go.AddComponent<HomingProjectile>();
            Vector3 dir = new Vector3(target.Position.x, 1f, target.Position.y) - origin;
            p.Setup(this, origin, dir, color, 0.35f);
            p.homing = true;
            p.target = target;
            p.team = team;
            p.source = owner;
            p.damage = damage;
            p.damageType = type;
            p.speed = speed;
            p.turnRateDeg = 540f;
            p.life = 4f;
        }

        public void SpawnStraightShot(object owner, Vector3 origin, Vector3 dir, float damage, DamageType type, float speed, Color color, IDamageable homingTarget)
        {
            Team team = Team.Neutral;
            var mob = owner as MobUnit;
            if (mob != null) team = mob.team;
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(go.GetComponent<Collider>());
            go.name = "Bolt";
            var p = go.AddComponent<HomingProjectile>();
            p.Setup(this, origin, dir, color, 0.35f);
            p.team = team;
            p.source = owner;
            p.damage = damage;
            p.damageType = type;
            p.speed = speed;
            p.maxDistance = 24f;
            if (homingTarget != null) { p.homing = true; p.target = homingTarget; p.turnRateDeg = 120f; }
        }

        public void SpawnImpact(Vector3 pos, Color color)
        {
            var g = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(g.GetComponent<Collider>());
            g.transform.position = pos;
            g.transform.localScale = Vector3.one * 0.8f;
            g.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(color);
            Destroy(g, 0.25f);
        }

        public void RevealBushesAt(Vector2 p, float radius, Team sourceTeam)
        {
            if (Map == null) return;
            foreach (var b in Map.bushes)
            {
                if (Vector2.Distance(p, new Vector2(b.x, b.z)) > b.radius + radius) continue;
                foreach (var c in Champions)
                    if (c.alive && c.inBushId == b.id && c.team != sourceTeam)
                        c.stealthRevealTimer = Mathf.Max(c.stealthRevealTimer, ChampionController.BushAttackRevealSec);
            }
        }

        // ------------------------------------------------------------------
        // Events
        // ------------------------------------------------------------------
        public void OnChampionDied(ChampionController victim, ChampionController killer)
        {
            if (Player != null && (victim == Player || killer == Player)) PlaySound("announcer_kill");
            Announce(victim.spec.name + " (" + Teams.NameOf(victim.team) + ") has been slain");
        }

        public void OnMobDied(MobUnit mob)
        {
            if (mob.isBoss) Mobs.NotifyBossDied(mob);
        }

        public void OnMobRespawned(MobUnit mob) { }

        public void OnStructureDestroyed(StructureUnit s)
        {
            PlaySound("announcer_objective");
            if (s.isNexus)
            {
                Winner = Teams.Other(s.team);
                Running = false;
                Announce(Teams.NameOf(Winner) + " team wins!");
                PlaySound(Player != null && Winner == Player.team ? "announcer_victory" : "announcer_defeat");
            }
            else Announce(Teams.NameOf(s.team) + " " + s.lane + " crystal turret destroyed");
        }

        public StructureUnit Nexus(Team t)
        {
            foreach (var s in Structures) if (s.isNexus && s.team == t) return s;
            return null;
        }
    }
}
