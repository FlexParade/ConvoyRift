using ConvoyRift.Data;
using ConvoyRift.Gameplay;
using ConvoyRift.World;
using UnityEngine;

namespace ConvoyRift.Combat
{
    /// <summary>
    /// Armored convoy permanently stationed beside a lane crystal (turret) — one for each team in every lane.
    /// It never marches from base. Idle by default; when an enemy champion comes within a short self-defense
    /// radius (a few feet), an animated gunman pops out of the roof hatch and fires slow, powerful homing shots.
    /// When no enemy remains in range, the gunman ducks back inside.
    /// </summary>
    public class ConvoyDefenseController : MonoBehaviour, IDamageable
    {
        /// <summary>Self-defense radius: "a few feet" (~2.4 m) beyond the hull.</summary>
        public const float DefenseRadius = 5.0f;
        public const float ShotDamage = 165f;
        public const float ShotSpeed = 7.5f;
        public const float ShotInterval = 2.4f;
        public const float RespawnSeconds = 45f;

        public Core.MatchManager match;
        public string id;
        public Team team;
        public string lane;
        public string turretId;
        public float hp, maxHp = 4500f, armor = 45f;
        public bool alive = true;
        public float respawnTimer;

        Transform gunman;
        Transform hatch;
        float pop; // 0 = ducked in, 1 = fully out
        bool engaged;
        float shotTimer;
        ChampionController currentTarget;
        Vector3 gunmanHidden, gunmanOut;
        float bobPhase;
        string obstacleId;
        Renderer[] renderers;

        public string UnitId { get { return id; } }
        public Team UnitTeam { get { return team; } }
        public Vector2 Position { get { return new Vector2(transform.position.x, transform.position.z); } }
        public float Radius { get { return 2.4f; } }
        public bool Alive { get { return alive; } }
        public string Kind { get { return "convoy"; } }
        public bool Engaged { get { return engaged; } }

        public void Init(Core.MatchManager m, string convoyId, Team t, string laneId, string turret, Vector2 pos, Vector2 faceToward)
        {
            match = m; id = convoyId; team = t; lane = laneId; turretId = turret;
            obstacleId = id;
            transform.position = new Vector3(pos.x, 0f, pos.y);
            Vector2 f = faceToward - pos;
            if (f.sqrMagnitude > 0.01f) transform.rotation = Quaternion.LookRotation(new Vector3(f.x, 0f, f.y), Vector3.up);
            hp = maxHp;
            bobPhase = Random.value * 6f;

            var model = new GameObject("TruckModel").transform;
            model.SetParent(transform, false);
            string path = laneId.Contains("mid") ? "models/vehicles/convoy_truck_heavy.glb" : "models/vehicles/supply_truck.glb";
            Color tc = Teams.ColorOf(team);
            Core.GlbAssetLoader.Instantiate(this, path, model, () => FallbackTruck(tc), inst => { renderers = GetComponentsInChildren<Renderer>(true); });

            BuildGunman();
            if (m.Collision != null) m.Collision.AddObstacle(obstacleId, "convoy", team, pos, Radius, transform);
        }

        GameObject FallbackTruck(Color tc)
        {
            var g = new GameObject("TruckFallback");
            var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(body.GetComponent<Collider>());
            body.transform.SetParent(g.transform, false);
            body.transform.localScale = new Vector3(2.4f, 1.8f, 5.2f);
            body.transform.localPosition = new Vector3(0f, 1.3f, -0.4f);
            body.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(new Color(0.32f, 0.34f, 0.3f));
            var cab = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(cab.GetComponent<Collider>());
            cab.transform.SetParent(g.transform, false);
            cab.transform.localScale = new Vector3(2.2f, 1.5f, 1.5f);
            cab.transform.localPosition = new Vector3(0f, 1.15f, 2.6f);
            cab.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(tc * 0.8f);
            return g;
        }

        void BuildGunman()
        {
            var h = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(h.GetComponent<Collider>());
            h.name = "RoofHatch";
            h.transform.SetParent(transform, false);
            h.transform.localScale = new Vector3(0.9f, 0.08f, 0.9f);
            h.transform.localPosition = new Vector3(0f, 2.75f, -0.6f);
            h.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(new Color(0.2f, 0.2f, 0.22f));
            hatch = h.transform;

            var g = new GameObject("Gunman").transform;
            g.SetParent(transform, false);
            gunmanHidden = new Vector3(0f, 1.6f, -0.6f);
            gunmanOut = new Vector3(0f, 3.25f, -0.6f);
            g.localPosition = gunmanHidden;
            gunman = g;

            var torso = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            Destroy(torso.GetComponent<Collider>());
            torso.transform.SetParent(g, false);
            torso.transform.localScale = new Vector3(0.55f, 0.45f, 0.55f);
            torso.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(Teams.ColorOf(team) * 0.75f);
            var head = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(head.GetComponent<Collider>());
            head.transform.SetParent(g, false);
            head.transform.localScale = Vector3.one * 0.34f;
            head.transform.localPosition = new Vector3(0f, 0.58f, 0f);
            head.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(new Color(0.85f, 0.72f, 0.6f));
            var gun = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(gun.GetComponent<Collider>());
            gun.transform.SetParent(g, false);
            gun.transform.localScale = new Vector3(0.1f, 0.12f, 0.9f);
            gun.transform.localPosition = new Vector3(0.22f, 0.2f, 0.45f);
            gun.GetComponent<Renderer>().sharedMaterial = MapBuilder.MakeMat(new Color(0.12f, 0.12f, 0.13f));
            g.gameObject.SetActive(false);
        }

        void Update()
        {
            if (match == null || !match.Running) return;
            float dt = Time.deltaTime;

            if (!alive)
            {
                respawnTimer -= dt;
                if (respawnTimer <= 0f) Revive();
                return;
            }

            // Subtle idle suspension motion so the stationed truck doesn't look rigid.
            bobPhase += dt;
            transform.position = new Vector3(transform.position.x, Mathf.Sin(bobPhase * 1.7f) * 0.025f, transform.position.z);

            currentTarget = FindThreat();
            engaged = currentTarget != null;
            pop = Mathf.MoveTowards(pop, engaged ? 1f : 0f, dt * (engaged ? 3.2f : 2.0f));
            if (gunman != null)
            {
                bool visible = pop > 0.01f;
                if (gunman.gameObject.activeSelf != visible) gunman.gameObject.SetActive(visible);
                float eased = pop * pop * (3f - 2f * pop);
                gunman.localPosition = Vector3.Lerp(gunmanHidden, gunmanOut, eased);
                if (hatch != null) hatch.localRotation = Quaternion.Euler(-85f * eased, 0f, 0f);
                if (currentTarget != null)
                {
                    Vector3 tp = new Vector3(currentTarget.Position.x, gunman.position.y, currentTarget.Position.y);
                    if ((tp - gunman.position).sqrMagnitude > 0.01f)
                        gunman.rotation = Quaternion.Slerp(gunman.rotation, Quaternion.LookRotation(tp - gunman.position, Vector3.up), 1f - Mathf.Exp(-8f * dt));
                }
            }

            shotTimer -= dt;
            if (engaged && pop > 0.85f && shotTimer <= 0f)
            {
                shotTimer = ShotInterval;
                Fire(currentTarget);
            }
        }

        ChampionController FindThreat()
        {
            ChampionController best = null;
            float bd = DefenseRadius;
            foreach (var c in match.Champions)
            {
                if (!c.alive || c.team == team || c.team == Team.Neutral) continue;
                if (c.stealthed) continue; // hidden in stealth grass
                float d = Vector2.Distance(Position, c.Position);
                if (d < bd) { bd = d; best = c; }
            }
            return best;
        }

        void Fire(ChampionController target)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(go.GetComponent<Collider>());
            go.name = "ConvoyHomingShell";
            Vector3 origin = gunman != null ? gunman.position + gunman.forward * 0.6f : transform.position + Vector3.up * 3f;
            Vector3 dir = new Vector3(target.Position.x, 1.1f, target.Position.y) - origin;
            var p = go.AddComponent<HomingProjectile>();
            Color c = team == Team.Blue ? new Color(0.45f, 0.8f, 1f) : new Color(1f, 0.55f, 0.3f);
            p.Setup(match, origin, dir, c, 0.55f);
            p.homing = true;
            p.target = target;
            p.team = team;
            p.source = this;
            p.damage = ShotDamage;
            p.damageType = DamageType.Physical;
            p.speed = ShotSpeed;          // slow
            p.turnRateDeg = 160f;         // powerful homing, but dodgeable with a sharp turn
            p.life = 5f;
            p.radius = 0.5f;
            match.PlaySound("turret_shot");
            if (gunman != null) StartCoroutine(Recoil());
        }

        System.Collections.IEnumerator Recoil()
        {
            float t = 0f;
            while (t < 0.18f && gunman != null)
            {
                t += Time.deltaTime;
                gunman.localPosition += -gunman.forward * 0.02f;
                yield return null;
            }
        }

        public void TakeDamage(float amount, DamageType type, object source)
        {
            if (!alive) return;
            // Only enemy lane mobs and enemy champions may damage convoys (forest mobs never attack convoys).
            var mob = source as MobUnit;
            if (mob != null && mob.IsForest) return;
            float dmg = type == DamageType.True ? amount : amount * 100f / (100f + armor);
            hp -= dmg;
            if (hp <= 0f)
            {
                alive = false;
                hp = 0f;
                respawnTimer = RespawnSeconds;
                engaged = false;
                if (gunman != null) gunman.gameObject.SetActive(false);
                SetRenderers(false);
                if (match.Collision != null) match.Collision.SetObstacleActive(obstacleId, false);
                var champ = source as ChampionController;
                if (champ != null && champ.inventory != null) { champ.inventory.gold += 150; champ.AddXp(120f); }
                match.PlaySound("truck_explosion");
                match.SpawnImpact(transform.position + Vector3.up * 1.5f, new Color(1f, 0.5f, 0.1f));
            }
        }

        void Revive()
        {
            alive = true;
            hp = maxHp;
            pop = 0f;
            SetRenderers(true);
            if (match.Collision != null) match.Collision.SetObstacleActive(obstacleId, true);
        }

        void SetRenderers(bool v)
        {
            if (renderers == null) renderers = GetComponentsInChildren<Renderer>(true);
            foreach (var r in renderers) if (r != null) r.enabled = v;
            if (gunman != null && !v) gunman.gameObject.SetActive(false);
        }
    }
}
