using System.Collections.Generic;
using ConvoyRift.Data;
using UnityEngine;

namespace ConvoyRift.World
{
    /// <summary>A solid circular obstacle on the XZ plane (Base Nexus crystals, lane crystal turrets, stationed convoys).</summary>
    public class SolidObstacle
    {
        public string id;
        public Vector2 center;
        public float radius;
        public string kind; // "nexus", "turret", "convoy"
        public Team team;
        public bool active = true;
        public Transform view;
        public CapsuleCollider collider;
    }

    /// <summary>
    /// Solid collision for every crystal (Base Nexus + lane crystal turrets) and every convoy, plus
    /// smooth tangential obstacle avoidance so champions and mobs steer and curve around them instead of
    /// pushing head-on and getting stuck. Also owns the "spawn on top of the start point" placement.
    /// </summary>
    public class CollisionAndSpawn : MonoBehaviour
    {
        public static CollisionAndSpawn Instance { get; private set; }

        public readonly List<SolidObstacle> obstacles = new List<SolidObstacle>();
        MapConfig map;

        /// <summary>Extra clearance kept between a unit's body and an obstacle surface while steering.</summary>
        public float avoidanceMargin = 0.35f;
        /// <summary>How far ahead (in seconds of travel, minimum meters) a unit looks for obstacles.</summary>
        public float lookAheadSeconds = 0.9f;

        void Awake() { Instance = this; }
        void OnDestroy() { if (Instance == this) Instance = null; }

        public void Configure(MapConfig m) { map = m; obstacles.Clear(); }

        public SolidObstacle AddObstacle(string id, string kind, Team team, Vector2 center, float radius, Transform view)
        {
            var o = new SolidObstacle { id = id, kind = kind, team = team, center = center, radius = radius, view = view };
            if (view != null)
            {
                var col = view.GetComponent<CapsuleCollider>();
                if (col == null) col = view.gameObject.AddComponent<CapsuleCollider>();
                col.radius = radius;
                col.height = Mathf.Max(radius * 2f, kind == "nexus" ? 6f : kind == "turret" ? 5.5f : 3f);
                col.center = new Vector3(0f, col.height * 0.5f, 0f);
                col.direction = 1;
                o.collider = col;
                view.gameObject.isStatic = false;
            }
            obstacles.Add(o);
            return o;
        }

        public void SetObstacleActive(string id, bool active)
        {
            foreach (var o in obstacles)
            {
                if (o.id != id) continue;
                o.active = active;
                if (o.collider != null) o.collider.enabled = active;
            }
        }

        public void MoveObstacle(string id, Vector2 center)
        {
            foreach (var o in obstacles) if (o.id == id) o.center = center;
        }

        // ------------------------------------------------------------------
        // Tangential avoidance
        // ------------------------------------------------------------------

        /// <summary>
        /// Adjusts a desired planar velocity so the unit curves around solid crystals/convoys.
        /// Uses the tangent direction on the side that best matches the goal, with a small persistent
        /// side bias per unit so head-on approaches pick one side and keep it (no left/right jitter).
        /// </summary>
        public Vector2 Avoid(Vector2 pos, Vector2 desiredVel, Vector2 goal, float unitRadius, ref int sideBias, string ignoreId = null)
        {
            float speed = desiredVel.magnitude;
            if (speed < 1e-4f) return desiredVel;
            Vector2 dir = desiredVel / speed;
            float look = Mathf.Max(2.0f, speed * lookAheadSeconds);
            Vector2 result = dir;
            bool steered = false;

            for (int i = 0; i < obstacles.Count; i++)
            {
                var o = obstacles[i];
                if (!o.active || (ignoreId != null && o.id == ignoreId)) continue;
                float R = o.radius + unitRadius + avoidanceMargin;
                Vector2 toC = o.center - pos;
                float distC = toC.magnitude;

                // Already overlapping: the hard resolution below handles it; add an outward push to the steering.
                if (distC < R)
                {
                    Vector2 outward = distC > 1e-4f ? -toC / distC : Vector2.right;
                    result += outward * 1.2f;
                    steered = true;
                    continue;
                }
                if (distC > look + R) continue;

                // Is the obstacle ahead of us?
                float along = Vector2.Dot(toC, dir);
                if (along <= 0f) continue;
                // If the goal is reached before the obstacle, don't bother.
                float goalDist = Vector2.Distance(pos, goal);
                if (goalDist < along - R) continue;

                float lateral = Cross(dir, toC); // >0 means obstacle is to the right of dir (screen convention independent)
                float clearance = R * 1.02f;
                if (Mathf.Abs(lateral) >= clearance) continue; // path misses the obstacle

                // Tangent directions from pos to the inflated circle.
                float tangentLen = Mathf.Sqrt(Mathf.Max(0f, distC * distC - R * R));
                float baseAng = Mathf.Atan2(toC.y, toC.x);
                float off = Mathf.Asin(Mathf.Clamp(R / distC, -1f, 1f));
                Vector2 tLeft = new Vector2(Mathf.Cos(baseAng + off), Mathf.Sin(baseAng + off));
                Vector2 tRight = new Vector2(Mathf.Cos(baseAng - off), Mathf.Sin(baseAng - off));

                int side;
                if (Mathf.Abs(lateral) < R * 0.18f)
                {
                    // Head-on: keep previous bias, otherwise choose the side whose tangent points closer to the goal.
                    if (sideBias != 0) side = sideBias;
                    else
                    {
                        Vector2 toGoal = goal - pos;
                        side = Vector2.Dot(tLeft, toGoal) >= Vector2.Dot(tRight, toGoal) ? 1 : -1;
                    }
                }
                else side = lateral > 0f ? -1 : 1; // obstacle slightly right -> pass on the left
                sideBias = side;
                Vector2 tangent = side > 0 ? tLeft : tRight;

                // Blend: stronger steering the closer and more head-on the obstacle is.
                float closeness = 1f - Mathf.Clamp01((along - R) / Mathf.Max(0.01f, look));
                float headOn = 1f - Mathf.Clamp01(Mathf.Abs(lateral) / clearance);
                float w = Mathf.Clamp01(0.35f + 0.65f * Mathf.Max(closeness, headOn));
                result = Vector2.Lerp(result, tangent, w).normalized;
                steered = true;
                // tangentLen currently unused except for documentation of geometry.
                if (tangentLen < 0f) result = tangent;
            }

            if (!steered) sideBias = 0;
            if (result.sqrMagnitude < 1e-6f) result = dir;
            return result.normalized * speed;
        }

        static float Cross(Vector2 a, Vector2 b) { return a.x * b.y - a.y * b.x; }

        // ------------------------------------------------------------------
        // Solid collision resolution
        // ------------------------------------------------------------------

        /// <summary>Pushes a unit out of every solid obstacle it overlaps. Returns the resolved position.</summary>
        public Vector2 Resolve(Vector2 pos, float unitRadius, string ignoreId = null)
        {
            for (int iter = 0; iter < 3; iter++)
            {
                bool moved = false;
                for (int i = 0; i < obstacles.Count; i++)
                {
                    var o = obstacles[i];
                    if (!o.active || (ignoreId != null && o.id == ignoreId)) continue;
                    float R = o.radius + unitRadius;
                    Vector2 d = pos - o.center;
                    float dist = d.magnitude;
                    if (dist < R)
                    {
                        Vector2 n = dist > 1e-4f ? d / dist : new Vector2(0.7071f, 0.7071f);
                        pos = o.center + n * (R + 0.001f);
                        moved = true;
                    }
                }
                if (!moved) break;
            }
            if (map != null)
            {
                float h = map.halfSize - unitRadius;
                pos.x = Mathf.Clamp(pos.x, -h, h);
                pos.y = Mathf.Clamp(pos.y, -h, h);
            }
            return pos;
        }

        public bool OverlapsAny(Vector2 pos, float unitRadius)
        {
            foreach (var o in obstacles)
                if (o.active && Vector2.Distance(pos, o.center) < o.radius + unitRadius) return true;
            return false;
        }

        /// <summary>Finds a free spot near a desired point (spiral search) that does not overlap solids.</summary>
        public Vector2 FindFreeSpot(Vector2 desired, float unitRadius)
        {
            if (!OverlapsAny(desired, unitRadius)) return desired;
            for (int ring = 1; ring <= 12; ring++)
            {
                float r = ring * 0.8f;
                for (int k = 0; k < 12; k++)
                {
                    float a = k * Mathf.PI * 2f / 12f;
                    Vector2 p = desired + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r;
                    if (!OverlapsAny(p, unitRadius)) return Resolve(p, unitRadius);
                }
            }
            return Resolve(desired, unitRadius);
        }

        // ------------------------------------------------------------------
        // Spawning on top of start points
        // ------------------------------------------------------------------

        /// <summary>
        /// Champion start: directly on top of the team spawn fountain shrine. Team-mates are placed in a tight
        /// row across the fountain top (never beside / below it) and kept clear of solid crystals.
        /// </summary>
        public Vector3 ChampionSpawn(Team team, int index, int teamSize)
        {
            Vector2 f = map.FountainOf(team);
            float off = (index - (teamSize - 1) / 2f) * 1.6f;
            // Spread along the anti-diagonal so the row stays on the fountain platform.
            Vector2 p = f + new Vector2(off, off) * 0.7071f;
            p = FindFreeSpot(p, 0.8f);
            return new Vector3(p.x, 0f, p.y);
        }

        /// <summary>Lane mob start: on top of the lane start (the base end of the lane), in a crisp formation.</summary>
        public Vector3 LaneMobSpawn(LaneConfig lane, Team team, int index)
        {
            var path = new List<Vector2>(lane.waypoints);
            if (team == Team.Red) path.Reverse();
            Vector2 start = path[0];
            Vector2 next = path.Count > 1 ? path[1] : start + Vector2.right;
            Vector2 fwd = (next - start).normalized;
            Vector2 side = new Vector2(-fwd.y, fwd.x);
            int row = index / 3;
            int col = (index % 3) - 1;
            Vector2 p = start + fwd * (row * 1.8f) + side * (col * 1.3f);
            p = FindFreeSpot(p, 0.6f);
            return new Vector3(p.x, 0f, p.y);
        }

        /// <summary>Forest mob start: on top of its den camp center (inside the forest leash).</summary>
        public Vector3 ForestMobSpawn(ForestDen den, int index, int count)
        {
            float a = count > 1 ? index * Mathf.PI * 2f / count : 0f;
            float r = count > 1 ? Mathf.Min(den.campRadius, 2.2f) : 0f;
            Vector2 p = den.position + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r;
            p = MapDatabase.ClampToForest(map, den, p);
            return new Vector3(p.x, 0f, p.y);
        }

        public static Vector2 Flat(Vector3 v) { return new Vector2(v.x, v.z); }
        public static Vector3 World3(Vector2 p, float y = 0f) { return new Vector3(p.x, y, p.y); }
    }
}
