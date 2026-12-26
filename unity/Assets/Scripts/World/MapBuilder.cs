using System.Collections.Generic;
using ConvoyRift.Core;
using ConvoyRift.Data;
using UnityEngine;

namespace ConvoyRift.World
{
    /// <summary>Runtime handle for a stealth bush cluster.</summary>
    public class BushView
    {
        public BushZone zone;
        public Transform root;
        public readonly List<Material> materials = new List<Material>();
        public float rustle;
    }

    /// <summary>
    /// Builds the full Convoy Rift arena for 2v2 (3 lanes), 3v3 (3 lanes) and 5v5 (4 lanes):
    /// modular 3D Meshy road / highway tiles, Base Nexus crystals, lane crystal turrets, spawn fountain shrines,
    /// jungle trees, ruin rocks, highway pylons and stealth grass bushes with wind sway.
    /// Every GLB has a clean procedural fallback so the arena always builds.
    /// </summary>
    public class MapBuilder : MonoBehaviour
    {
        public MapConfig map;
        public Transform root;
        public readonly List<BushView> bushes = new List<BushView>();
        public readonly Dictionary<string, Transform> structures = new Dictionary<string, Transform>();
        public CollisionAndSpawn collision;

        Material groundMat, laneMat, highwayMat, riverMat, bushMat, stoneMat;
        Shader grassShader;
        readonly List<GameObject> spawned = new List<GameObject>();

        public const float NexusRadius = 3.2f;
        public const float TurretRadius = 1.7f;

        public void Clear()
        {
            foreach (var g in spawned) if (g != null) Destroy(g);
            spawned.Clear();
            bushes.Clear();
            structures.Clear();
            if (root != null) Destroy(root.gameObject);
            root = null;
        }

        public void Build(MapConfig m, CollisionAndSpawn col)
        {
            Clear();
            map = m;
            collision = col;
            collision.Configure(map);
            root = new GameObject("Arena_" + map.mode).transform;
            root.SetParent(transform, false);

            grassShader = Shader.Find("ConvoyRift/GrassWind");
            groundMat = MakeMat(new Color(0.16f, 0.27f, 0.15f));
            laneMat = MakeMat(new Color(0.42f, 0.40f, 0.36f));
            highwayMat = MakeMat(new Color(0.30f, 0.31f, 0.35f));
            riverMat = MakeMat(new Color(0.12f, 0.32f, 0.45f));
            stoneMat = MakeMat(new Color(0.45f, 0.47f, 0.52f));
            bushMat = MakeMat(new Color(0.20f, 0.48f, 0.18f));

            BuildGround();
            BuildRoads();
            BuildBases();
            BuildTurrets();
            BuildJungle();
            BuildBushes();
        }

        public static Material MakeMat(Color c)
        {
            Shader s = Shader.Find("Universal Render Pipeline/Lit");
            if (s == null) s = Shader.Find("Standard");
            if (s == null) s = Shader.Find("Diffuse");
            var m = new Material(s);
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
            if (m.HasProperty("_Color")) m.SetColor("_Color", c);
            if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", 0.25f);
            if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", 0.25f);
            return m;
        }

        public static void Tint(GameObject go, Color c)
        {
            foreach (var r in go.GetComponentsInChildren<Renderer>(true))
            {
                var m = r.material;
                if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
                if (m.HasProperty("_Color")) m.SetColor("_Color", c);
            }
        }

        GameObject Track(GameObject g) { spawned.Add(g); return g; }

        GameObject Prim(PrimitiveType t, string name, Vector3 pos, Vector3 scale, Material mat, Transform parent = null)
        {
            var g = GameObject.CreatePrimitive(t);
            g.name = name;
            var c = g.GetComponent<Collider>();
            if (c != null) Destroy(c);
            g.transform.SetParent(parent != null ? parent : root, false);
            g.transform.localPosition = pos;
            g.transform.localScale = scale;
            if (mat != null) g.GetComponent<Renderer>().sharedMaterial = mat;
            return Track(g);
        }

        void BuildGround()
        {
            float size = map.mapSize;
            Prim(PrimitiveType.Cube, "Ground", new Vector3(0f, -0.5f, 0f), new Vector3(size + 12f, 1f, size + 12f), groundMat);
            // River along the anti-diagonal (NW -> SE) crossing the middle of the map.
            var river = Prim(PrimitiveType.Cube, "River", new Vector3(0f, -0.02f, 0f), new Vector3(size * 1.25f, 0.06f, 9f), riverMat);
            river.transform.localRotation = Quaternion.Euler(0f, -45f, 0f);
            // Boundary walls (visual only).
            float h = map.halfSize + 5f;
            var wallMat = MakeMat(new Color(0.10f, 0.12f, 0.14f));
            Prim(PrimitiveType.Cube, "WallN", new Vector3(0f, 1f, h), new Vector3(size + 12f, 2f, 1.5f), wallMat);
            Prim(PrimitiveType.Cube, "WallS", new Vector3(0f, 1f, -h), new Vector3(size + 12f, 2f, 1.5f), wallMat);
            Prim(PrimitiveType.Cube, "WallE", new Vector3(h, 1f, 0f), new Vector3(1.5f, 2f, size + 12f), wallMat);
            Prim(PrimitiveType.Cube, "WallW", new Vector3(-h, 1f, 0f), new Vector3(1.5f, 2f, size + 12f), wallMat);
        }

        // ------------------------------------------------------------------
        // Roads: modular 4m x 4m Meshy tiles laid along every lane polyline.
        // ------------------------------------------------------------------
        void BuildRoads()
        {
            foreach (var lane in map.lanes)
            {
                string tile = lane.isHighway ? "models/environment/convoy_highway_tile.glb" : "models/environment/lane_road_tile.glb";
                Material fallbackMat = lane.isHighway ? highwayMat : laneMat;
                for (int i = 0; i < lane.waypoints.Count - 1; i++)
                {
                    Vector2 a = lane.waypoints[i];
                    Vector2 b = lane.waypoints[i + 1];
                    float len = Vector2.Distance(a, b);
                    int steps = Mathf.Max(1, Mathf.RoundToInt(len / 4f));
                    Vector2 dir = (b - a).normalized;
                    float yaw = Mathf.Atan2(dir.x, dir.y) * Mathf.Rad2Deg;
                    for (int s = 0; s < steps; s++)
                    {
                        Vector2 p = Vector2.Lerp(a, b, (s + 0.5f) / steps);
                        bool corner = false;
                        // Corner tiles at lane bends (outer lanes).
                        if (s == 0 && i > 0) corner = true;
                        string path = corner && !lane.isHighway ? "models/environment/road_corner_tile.glb" : tile;
                        var holder = new GameObject("Road_" + lane.id + "_" + i + "_" + s).transform;
                        holder.SetParent(root, false);
                        holder.position = new Vector3(p.x, 0.005f, p.y);
                        holder.rotation = Quaternion.Euler(0f, yaw, 0f);
                        Track(holder.gameObject);
                        Material fm = fallbackMat;
                        GlbAssetLoader.Instantiate(this, path, holder, () =>
                        {
                            var q = GameObject.CreatePrimitive(PrimitiveType.Cube);
                            Destroy(q.GetComponent<Collider>());
                            q.transform.localScale = new Vector3(4.05f, 0.1f, 4.05f);
                            q.transform.localPosition = new Vector3(0f, 0.05f, 0f);
                            q.GetComponent<Renderer>().sharedMaterial = fm;
                            return q;
                        }, inst => { });
                    }
                }
                // Intersection plazas at both base ends.
                foreach (var end in new[] { lane.waypoints[0], lane.waypoints[lane.waypoints.Count - 1] })
                {
                    string key = "Plaza_" + Mathf.RoundToInt(end.x) + "_" + Mathf.RoundToInt(end.y);
                    if (structures.ContainsKey(key)) continue;
                    var holder = new GameObject(key).transform;
                    holder.SetParent(root, false);
                    holder.position = new Vector3(end.x, 0.002f, end.y);
                    holder.localScale = Vector3.one * 2.2f;
                    structures[key] = holder;
                    Track(holder.gameObject);
                    GlbAssetLoader.Instantiate(this, "models/environment/road_intersection_tile.glb", holder, () =>
                    {
                        var q = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                        Destroy(q.GetComponent<Collider>());
                        q.transform.localScale = new Vector3(4f, 0.05f, 4f);
                        q.GetComponent<Renderer>().sharedMaterial = laneMat;
                        return q;
                    }, inst => { });
                }
                if (lane.isHighway) BuildHighwayPylons(lane);
            }
        }

        void BuildHighwayPylons(LaneConfig lane)
        {
            for (int i = 0; i < lane.waypoints.Count - 1; i++)
            {
                Vector2 a = lane.waypoints[i];
                Vector2 b = lane.waypoints[i + 1];
                float len = Vector2.Distance(a, b);
                Vector2 dir = (b - a).normalized;
                Vector2 side = new Vector2(-dir.y, dir.x);
                for (float d = 14f; d < len - 10f; d += 16f)
                {
                    Vector2 p = a + dir * d;
                    for (int s = -1; s <= 1; s += 2)
                    {
                        Vector2 q = p + side * (5.2f * s);
                        var holder = new GameObject("Pylon").transform;
                        holder.SetParent(root, false);
                        holder.position = new Vector3(q.x, 0f, q.y);
                        Track(holder.gameObject);
                        GlbAssetLoader.Instantiate(this, "models/environment/highway_pylon.glb", holder, () =>
                        {
                            var c = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                            Destroy(c.GetComponent<Collider>());
                            c.transform.localScale = new Vector3(0.5f, 1.3f, 0.5f);
                            c.transform.localPosition = new Vector3(0f, 1.3f, 0f);
                            c.GetComponent<Renderer>().sharedMaterial = stoneMat;
                            return c;
                        }, inst => { });
                    }
                }
            }
        }

        void BuildBases()
        {
            foreach (var team in new[] { Team.Blue, Team.Red })
            {
                Vector2 n = map.NexusOf(team);
                Vector2 f = map.FountainOf(team);
                Color tc = Teams.ColorOf(team);

                var nexus = new GameObject("Nexus_" + team).transform;
                nexus.SetParent(root, false);
                nexus.position = new Vector3(n.x, 0f, n.y);
                nexus.rotation = Quaternion.LookRotation(new Vector3(-n.x, 0f, -n.y).normalized, Vector3.up);
                structures["nexus-" + (team == Team.Blue ? "blue" : "red")] = nexus;
                Track(nexus.gameObject);
                GlbAssetLoader.Instantiate(this, "models/environment/base_nexus.glb", nexus, () => FallbackCrystal(tc, 6f), inst => TintCrystal(inst.root, tc));
                collision.AddObstacle("nexus-" + (team == Team.Blue ? "blue" : "red"), "nexus", team, n, NexusRadius, nexus);

                var fountain = new GameObject("Fountain_" + team).transform;
                fountain.SetParent(root, false);
                fountain.position = new Vector3(f.x, 0f, f.y);
                structures["fountain-" + (team == Team.Blue ? "blue" : "red")] = fountain;
                Track(fountain.gameObject);
                GlbAssetLoader.Instantiate(this, "models/environment/spawn_fountain.glb", fountain, () =>
                {
                    var c = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    Destroy(c.GetComponent<Collider>());
                    c.transform.localScale = new Vector3(6f, 0.15f, 6f);
                    c.transform.localPosition = new Vector3(0f, 0.15f, 0f);
                    c.GetComponent<Renderer>().sharedMaterial = MakeMat(tc * 0.7f);
                    return c;
                }, inst => { });
            }
        }

        GameObject FallbackCrystal(Color c, float height)
        {
            var g = new GameObject("CrystalFallback");
            var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(body.GetComponent<Collider>());
            body.transform.SetParent(g.transform, false);
            body.transform.localScale = new Vector3(height * 0.35f, height * 0.8f, height * 0.35f);
            body.transform.localPosition = new Vector3(0f, height * 0.45f, 0f);
            body.transform.localRotation = Quaternion.Euler(0f, 45f, 0f);
            var m = MakeMat(c);
            if (m.HasProperty("_EmissionColor")) { m.EnableKeyword("_EMISSION"); m.SetColor("_EmissionColor", c * 1.5f); }
            body.GetComponent<Renderer>().sharedMaterial = m;
            var baseP = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Destroy(baseP.GetComponent<Collider>());
            baseP.transform.SetParent(g.transform, false);
            baseP.transform.localScale = new Vector3(height * 0.7f, 0.25f, height * 0.7f);
            baseP.transform.localPosition = new Vector3(0f, 0.25f, 0f);
            baseP.GetComponent<Renderer>().sharedMaterial = stoneMat;
            return g;
        }

        void TintCrystal(GameObject go, Color c)
        {
            // Keep the Meshy texture; add a subtle team-colored light instead of recoloring.
            var l = new GameObject("CrystalGlow").AddComponent<Light>();
            l.type = LightType.Point;
            l.color = c;
            l.range = 12f;
            l.intensity = 2.2f;
            l.transform.SetParent(go.transform, false);
            l.transform.localPosition = new Vector3(0f, 4f, 0f);
        }

        void BuildTurrets()
        {
            foreach (var t in map.turrets)
            {
                var holder = new GameObject(t.id).transform;
                holder.SetParent(root, false);
                holder.position = new Vector3(t.position.x, 0f, t.position.y);
                Vector2 toBase = map.NexusOf(t.team) - t.position;
                if (toBase.sqrMagnitude > 0.01f) holder.rotation = Quaternion.LookRotation(new Vector3(toBase.x, 0f, toBase.y), Vector3.up);
                structures[t.id] = holder;
                Track(holder.gameObject);
                Color tc = Teams.ColorOf(t.team);
                GlbAssetLoader.Instantiate(this, "models/environment/lane_turret.glb", holder, () => FallbackCrystal(tc, 5.5f), inst => { });
                collision.AddObstacle(t.id, "turret", t.team, t.position, TurretRadius, holder);
            }
        }

        void BuildJungle()
        {
            var rng = new System.Random(1337 + (int)map.mode);
            foreach (var den in map.forestDens)
            {
                int trees = map.mode == GameMode.FiveVFive ? 9 : 7;
                for (int i = 0; i < trees; i++)
                {
                    float a = (float)rng.NextDouble() * Mathf.PI * 2f;
                    float r = den.radius * (0.55f + 0.45f * (float)rng.NextDouble());
                    Vector2 p = den.position + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r;
                    if (MapDatabase.DistanceToNearestLane(map, p) < map.laneCorridorHalfWidth + 1.5f) continue;
                    if (Mathf.Max(Mathf.Abs(p.x), Mathf.Abs(p.y)) > map.halfSize - 3f) continue;
                    float scale = 0.8f + 0.4f * (float)rng.NextDouble();
                    PlaceProp("models/environment/jungle_tree.glb", p, (float)rng.NextDouble() * 360f, scale, true);
                }
                for (int i = 0; i < 3; i++)
                {
                    float a = (float)rng.NextDouble() * Mathf.PI * 2f;
                    float r = den.radius * (0.35f + 0.5f * (float)rng.NextDouble());
                    Vector2 p = den.position + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r;
                    if (MapDatabase.DistanceToNearestLane(map, p) < map.laneCorridorHalfWidth + 1f) continue;
                    PlaceProp("models/environment/jungle_ruin_rock.glb", p, (float)rng.NextDouble() * 360f, 0.9f, false);
                }
            }
            // Boss pit marker rocks.
            for (int i = 0; i < 5; i++)
            {
                float a = i * Mathf.PI * 2f / 5f;
                Vector2 p = map.bossPit + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * 7.5f;
                if (MapDatabase.DistanceToNearestLane(map, p) < map.laneCorridorHalfWidth + 1f) continue;
                PlaceProp("models/environment/jungle_ruin_rock.glb", p, a * Mathf.Rad2Deg, 1.1f, false);
            }
        }

        void PlaceProp(string path, Vector2 p, float yaw, float scale, bool tree)
        {
            var holder = new GameObject(tree ? "JungleTree" : "RuinRock").transform;
            holder.SetParent(root, false);
            holder.position = new Vector3(p.x, 0f, p.y);
            holder.rotation = Quaternion.Euler(0f, yaw, 0f);
            holder.localScale = Vector3.one * scale;
            Track(holder.gameObject);
            GlbAssetLoader.Instantiate(this, path, holder, () =>
            {
                if (tree)
                {
                    var g = new GameObject("TreeFallback");
                    var trunk = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    Destroy(trunk.GetComponent<Collider>());
                    trunk.transform.SetParent(g.transform, false);
                    trunk.transform.localScale = new Vector3(0.6f, 1.6f, 0.6f);
                    trunk.transform.localPosition = new Vector3(0f, 1.6f, 0f);
                    trunk.GetComponent<Renderer>().sharedMaterial = MakeMat(new Color(0.32f, 0.22f, 0.12f));
                    var crown = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                    Destroy(crown.GetComponent<Collider>());
                    crown.transform.SetParent(g.transform, false);
                    crown.transform.localScale = new Vector3(4f, 4.2f, 4f);
                    crown.transform.localPosition = new Vector3(0f, 4.4f, 0f);
                    crown.GetComponent<Renderer>().sharedMaterial = MakeMat(new Color(0.12f, 0.36f, 0.14f));
                    return g;
                }
                var rock = GameObject.CreatePrimitive(PrimitiveType.Cube);
                Destroy(rock.GetComponent<Collider>());
                rock.transform.localScale = new Vector3(2.4f, 2.2f, 2f);
                rock.transform.localPosition = new Vector3(0f, 1.1f, 0f);
                rock.transform.localRotation = Quaternion.Euler(0f, 30f, 8f);
                rock.GetComponent<Renderer>().sharedMaterial = stoneMat;
                return rock;
            }, inst => { });
        }

        void BuildBushes()
        {
            foreach (var b in map.bushes)
            {
                var view = new BushView { zone = b };
                var holder = new GameObject("Bush_" + b.id).transform;
                holder.SetParent(root, false);
                holder.position = new Vector3(b.x, 0f, b.z);
                view.root = holder;
                Track(holder.gameObject);
                int clumps = Mathf.Clamp(Mathf.RoundToInt(b.radius * 0.9f), 3, 7);
                for (int i = 0; i < clumps; i++)
                {
                    float a = i * Mathf.PI * 2f / clumps;
                    float r = i == 0 ? 0f : b.radius * 0.45f;
                    var c = new GameObject("Clump").transform;
                    c.SetParent(holder, false);
                    c.localPosition = new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r);
                    c.localRotation = Quaternion.Euler(0f, a * Mathf.Rad2Deg, 0f);
                    float s = Mathf.Clamp(b.radius / 2.2f, 0.9f, 1.8f);
                    c.localScale = Vector3.one * s;
                    BushView v = view;
                    GlbAssetLoader.Instantiate(this, "models/environment/stealth_bush.glb", c, () =>
                    {
                        var g = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                        Destroy(g.GetComponent<Collider>());
                        g.transform.localScale = new Vector3(2.2f, 1.4f, 2.2f);
                        g.transform.localPosition = new Vector3(0f, 0.6f, 0f);
                        g.GetComponent<Renderer>().sharedMaterial = bushMat;
                        return g;
                    }, inst => ApplyGrassWind(inst.root, v));
                }
                bushes.Add(view);
            }
        }

        void ApplyGrassWind(GameObject go, BushView view)
        {
            foreach (var r in go.GetComponentsInChildren<Renderer>(true))
            {
                var mats = r.materials;
                for (int i = 0; i < mats.Length; i++)
                {
                    if (grassShader != null)
                    {
                        Texture tex = null;
                        if (mats[i].HasProperty("_BaseMap")) tex = mats[i].GetTexture("_BaseMap");
                        if (tex == null && mats[i].HasProperty("_MainTex")) tex = mats[i].GetTexture("_MainTex");
                        var wind = new Material(grassShader);
                        if (tex != null) wind.SetTexture("_MainTex", tex);
                        mats[i] = wind;
                    }
                    view.materials.Add(mats[i]);
                }
                r.materials = mats;
            }
        }

        /// <summary>Walk-through rustling: bushes shake harder while a champion moves inside them.</summary>
        public void Rustle(string bushId, float amount)
        {
            foreach (var b in bushes) if (b.zone.id == bushId) b.rustle = Mathf.Max(b.rustle, amount);
        }

        public BushZone BushAt(Vector2 p)
        {
            foreach (var b in map.bushes) if (Vector2.Distance(p, new Vector2(b.x, b.z)) <= b.radius) return b;
            return null;
        }

        void Update()
        {
            float dt = Time.deltaTime;
            foreach (var b in bushes)
            {
                b.rustle = Mathf.MoveTowards(b.rustle, 0f, dt * 1.5f);
                foreach (var m in b.materials)
                    if (m != null && m.HasProperty("_Rustle")) m.SetFloat("_Rustle", b.rustle);
            }
        }
    }
}
