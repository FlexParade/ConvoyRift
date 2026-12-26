using System.Collections.Generic;
using UnityEngine;

namespace ConvoyRift.Data
{
    public enum GameMode { TwoVTwo, ThreeVThree, FiveVFive }
    public enum Team { Blue, Red, Neutral }

    public static class Teams
    {
        public static Team Other(Team t) { return t == Team.Blue ? Team.Red : t == Team.Red ? Team.Blue : Team.Neutral; }
        public static Color ColorOf(Team t) { return t == Team.Blue ? new Color(0.29f, 0.64f, 1f) : t == Team.Red ? new Color(1f, 0.35f, 0.35f) : new Color(0.66f, 0.33f, 0.97f); }
        public static string NameOf(Team t) { return t == Team.Blue ? "Blue" : t == Team.Red ? "Red" : "Neutral"; }
    }

    [System.Serializable] public class LaneConfig { public string id, name; public bool isHighway; public List<Vector2> waypoints = new List<Vector2>(); }
    [System.Serializable] public class TurretSpawn { public string id, lane, tier; public Team team; public Vector2 position; public float hp, ad; }
    [System.Serializable] public class ForestDen { public string id, name; public Vector2 position; public float radius, leashRadius, campRadius, laneDistance; }
    [System.Serializable] public class BushZone { public string id, zone; public float x, z, radius; }
    [System.Serializable] public class LaneGuardianSpawn { public string id, lane, tier; public Team team; public Vector2 position; }

    public class MapConfig
    {
        public GameMode mode;
        public int teamSize;
        public float mapSize, halfSize, nexusHp, fountainRadius = 9f, laneCorridorHalfWidth = 7f;
        public List<LaneConfig> lanes = new List<LaneConfig>();
        public List<string> middleLanes = new List<string>();
        public Vector2 blueNexus, redNexus, blueFountain, redFountain, bossPit;
        public List<TurretSpawn> turrets = new List<TurretSpawn>();
        public List<ForestDen> forestDens = new List<ForestDen>();
        public List<BushZone> bushes = new List<BushZone>();
        public List<LaneGuardianSpawn> laneGuardians = new List<LaneGuardianSpawn>();

        public Vector2 FountainOf(Team t) { return t == Team.Blue ? blueFountain : redFountain; }
        public Vector2 NexusOf(Team t) { return t == Team.Blue ? blueNexus : redNexus; }
        public LaneConfig Lane(string id) { foreach (var l in lanes) if (l.id == id) return l; return lanes[0]; }
        public ForestDen Den(string id) { foreach (var d in forestDens) if (d.id == id) return d; return forestDens.Count > 0 ? forestDens[0] : null; }
    }

    /// <summary>Map layouts for 2v2 / 3v3 / 5v5, generated from src/game/MapConfig.ts getMapConfig().</summary>
    public static class MapDatabase
    {
        public const float LaneCorridorHalfWidth = 7f;
        static Vector2 V(float x, float z) { return new Vector2(x, z); }

        public static int TeamSize(GameMode m) { return m == GameMode.TwoVTwo ? 2 : m == GameMode.ThreeVThree ? 3 : 5; }
        public static string Label(GameMode m) { return m == GameMode.TwoVTwo ? "2v2 Skirmish (3 Lanes)" : m == GameMode.ThreeVThree ? "3v3 Clash (3 Lanes)" : "5v5 Grand Rift (4 Lanes)"; }

        public static Vector2 PointAlongPath(IList<Vector2> path, float t)
        {
            if (path.Count == 0) return Vector2.zero;
            if (path.Count == 1) return path[0];
            float total = 0f;
            for (int i = 0; i < path.Count - 1; i++) total += Vector2.Distance(path[i], path[i + 1]);
            float target = Mathf.Clamp01(t) * total;
            for (int i = 0; i < path.Count - 1; i++)
            {
                float l = Vector2.Distance(path[i], path[i + 1]);
                if (target <= l || i == path.Count - 2)
                {
                    float fr = l > 0f ? Mathf.Clamp01(target / l) : 0f;
                    return Vector2.Lerp(path[i], path[i + 1], fr);
                }
                target -= l;
            }
            return path[path.Count - 1];
        }

        public static float DistanceToSegment(Vector2 p, Vector2 a, Vector2 b)
        {
            Vector2 d = b - a;
            float l2 = d.sqrMagnitude;
            float t = l2 > 0f ? Mathf.Clamp01(Vector2.Dot(p - a, d) / l2) : 0f;
            return Vector2.Distance(p, a + d * t);
        }

        public static float DistanceToNearestLane(MapConfig map, Vector2 p)
        {
            float best = float.MaxValue;
            foreach (var lane in map.lanes)
                for (int i = 0; i < lane.waypoints.Count - 1; i++)
                    best = Mathf.Min(best, DistanceToSegment(p, lane.waypoints[i], lane.waypoints[i + 1]));
            return best;
        }

        public static bool IsInLaneCorridor(MapConfig map, Vector2 p)
        {
            return DistanceToNearestLane(map, p) < map.laneCorridorHalfWidth;
        }

        public static bool IsInsideForestLeash(MapConfig map, ForestDen den, Vector2 p)
        {
            if (den == null) return false;
            if (Vector2.Distance(p, den.position) > den.leashRadius + 1e-4f) return false;
            return !IsInLaneCorridor(map, p);
        }

        /// <summary>Clamp a position back inside the den leash and out of every lane corridor.</summary>
        public static Vector2 ClampToForest(MapConfig map, ForestDen den, Vector2 p)
        {
            if (den == null) return p;
            Vector2 c = den.position;
            float d = Vector2.Distance(p, c);
            if (d > den.leashRadius && d > 0f) p = c + (p - c) / d * den.leashRadius;
            if (IsInLaneCorridor(map, p))
            {
                for (int i = 1; i <= 20; i++)
                {
                    Vector2 q = Vector2.Lerp(p, c, i / 20f);
                    if (!IsInLaneCorridor(map, q)) return q;
                }
                return c;
            }
            return p;
        }

        public static MapConfig Get(GameMode mode)
        {
            switch (mode)
            {
                case GameMode.TwoVTwo: return Build2v2();
                case GameMode.ThreeVThree: return Build3v3();
                default: return Build5v5();
            }
        }

        static MapConfig Build2v2()
        {
            var m = new MapConfig { mode = GameMode.TwoVTwo, teamSize = 2, mapSize = 162.0f, halfSize = 81.0f, nexusHp = 3500.0f, fountainRadius = 9.0f, laneCorridorHalfWidth = 7.0f };
            m.blueNexus = V(-61.56f, 61.56f); m.redNexus = V(61.56f, -61.56f); m.blueFountain = V(-69.66f, 69.66f); m.redFountain = V(69.66f, -69.66f); m.bossPit = V(-35.64f, -35.64f);
            m.lanes.Add(new LaneConfig { id = "top", name = "Top Lane", isHighway = false, waypoints = new List<Vector2> { V(-61.56f, 61.56f), V(-68.04f, 24.3f), V(-68.04f, -68.04f), V(-24.3f, -68.04f), V(61.56f, -61.56f) } });
            m.lanes.Add(new LaneConfig { id = "mid", name = "Mid Highway", isHighway = true, waypoints = new List<Vector2> { V(-61.56f, 61.56f), V(0.0f, 0.0f), V(61.56f, -61.56f) } });
            m.lanes.Add(new LaneConfig { id = "bot", name = "Bot Lane", isHighway = false, waypoints = new List<Vector2> { V(-61.56f, 61.56f), V(-24.3f, 68.04f), V(68.04f, 68.04f), V(68.04f, -24.3f), V(61.56f, -61.56f) } });
            m.middleLanes.AddRange(new[] { "mid" });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-outer", team = Team.Blue, lane = "top", tier = "outer", position = V(-68.04f, -31.482f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-outer", team = Team.Red, lane = "top", tier = "outer", position = V(-31.7971f, -68.04f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-base", team = Team.Blue, lane = "top", tier = "base", position = V(-68.04f, 17.9187f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-base", team = Team.Red, lane = "top", tier = "base", position = V(17.4848f, -64.8864f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-mid-outer", team = Team.Blue, lane = "mid", tier = "outer", position = V(-17.2368f, 17.2368f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-mid-outer", team = Team.Red, lane = "mid", tier = "outer", position = V(17.2368f, -17.2368f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-mid-base", team = Team.Blue, lane = "mid", tier = "base", position = V(-40.6296f, 40.6296f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-mid-base", team = Team.Red, lane = "mid", tier = "base", position = V(40.6296f, -40.6296f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-outer", team = Team.Blue, lane = "bot", tier = "outer", position = V(31.5954f, 68.04f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-outer", team = Team.Red, lane = "bot", tier = "outer", position = V(68.04f, 31.5954f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-base", team = Team.Blue, lane = "bot", tier = "base", position = V(-17.8651f, 68.04f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-base", team = Team.Red, lane = "bot", tier = "base", position = V(68.04f, -17.8651f), hp = 1900.0f, ad = 130.0f });
            m.forestDens.Add(new ForestDen { id = "north-woods", name = "North Woods", position = V(-34.02f, -34.02f), radius = 12.96f, leashRadius = 10.368f, campRadius = 3.6288f, laneDistance = 34.02f });
            m.forestDens.Add(new ForestDen { id = "south-woods", name = "South Woods", position = V(34.02f, 34.02f), radius = 12.96f, leashRadius = 10.368f, campRadius = 3.6288f, laneDistance = 34.02f });
            m.bushes.Add(new BushZone { id = "bush-lane-top-30", zone = "lane", x = -62.54f, z = -15.8818f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-lane-top-70", zone = "lane", x = -15.8059f, z = -72.9146f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-lane-mid-30", zone = "lane", x = -20.7349f, z = 28.5131f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-lane-mid-70", zone = "lane", x = 20.7349f, z = -28.5131f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-lane-bot-30", zone = "lane", x = 15.9763f, z = 73.54f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-lane-bot-70", zone = "lane", x = 62.54f, z = 15.9763f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-river-nw", zone = "river", x = -16.2f, z = -16.2f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-river-se", zone = "river", x = 16.2f, z = 16.2f, radius = 4.455f });
            m.bushes.Add(new BushZone { id = "bush-forest-north-woods-a", zone = "forest", x = -26.892f, z = -36.8712f, radius = 4.1472f });
            m.bushes.Add(new BushZone { id = "bush-forest-north-woods-b", zone = "forest", x = -39.7224f, z = -29.7432f, radius = 3.888f });
            m.bushes.Add(new BushZone { id = "bush-forest-south-woods-a", zone = "forest", x = 41.148f, z = 31.1688f, radius = 4.1472f });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-outer", team = Team.Blue, lane = "top", tier = "outer", position = V(-61.54f, -23.6819f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-outer", team = Team.Red, lane = "top", tier = "outer", position = V(-24.2711f, -61.5229f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-inner", team = Team.Blue, lane = "top", tier = "inner", position = V(-61.54f, 7.5186f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-inner", team = Team.Red, lane = "top", tier = "inner", position = V(6.6249f, -59.1876f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-citadel", team = Team.Blue, lane = "top", tier = "citadel", position = V(-59.6111f, 34.8304f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-citadel", team = Team.Red, lane = "top", tier = "citadel", position = V(35.1442f, -57.0352f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-mid-outer", team = Team.Blue, lane = "mid", tier = "outer", position = V(-16.3342f, 25.5266f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-mid-outer", team = Team.Red, lane = "mid", tier = "outer", position = V(25.5266f, -16.3342f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-mid-inner", team = Team.Blue, lane = "mid", tier = "inner", position = V(-31.1086f, 40.301f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-mid-inner", team = Team.Red, lane = "mid", tier = "inner", position = V(40.301f, -31.1086f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-mid-citadel", team = Team.Blue, lane = "mid", tier = "citadel", position = V(-44.6518f, 53.8442f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-mid-citadel", team = Team.Red, lane = "mid", tier = "citadel", position = V(53.8442f, -44.6518f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-outer", team = Team.Blue, lane = "bot", tier = "outer", position = V(23.7858f, 74.54f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-outer", team = Team.Red, lane = "bot", tier = "outer", position = V(74.54f, 23.7858f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-inner", team = Team.Blue, lane = "bot", tier = "inner", position = V(-7.4524f, 74.54f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-inner", team = Team.Red, lane = "bot", tier = "inner", position = V(74.54f, -7.4524f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-citadel", team = Team.Blue, lane = "bot", tier = "citadel", position = V(-37.0268f, 72.4242f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-citadel", team = Team.Red, lane = "bot", tier = "citadel", position = V(72.4242f, -37.0268f) });
            return m;
        }
        static MapConfig Build3v3()
        {
            var m = new MapConfig { mode = GameMode.ThreeVThree, teamSize = 3, mapSize = 202.0f, halfSize = 101.0f, nexusHp = 4000.0f, fountainRadius = 9.0f, laneCorridorHalfWidth = 7.0f };
            m.blueNexus = V(-76.76f, 76.76f); m.redNexus = V(76.76f, -76.76f); m.blueFountain = V(-86.86f, 86.86f); m.redFountain = V(86.86f, -86.86f); m.bossPit = V(-44.44f, -44.44f);
            m.lanes.Add(new LaneConfig { id = "top", name = "Top Lane", isHighway = false, waypoints = new List<Vector2> { V(-76.76f, 76.76f), V(-84.84f, 30.3f), V(-84.84f, -84.84f), V(-30.3f, -84.84f), V(76.76f, -76.76f) } });
            m.lanes.Add(new LaneConfig { id = "mid", name = "Mid Highway", isHighway = true, waypoints = new List<Vector2> { V(-76.76f, 76.76f), V(0.0f, 0.0f), V(76.76f, -76.76f) } });
            m.lanes.Add(new LaneConfig { id = "bot", name = "Bot Lane", isHighway = false, waypoints = new List<Vector2> { V(-76.76f, 76.76f), V(-30.3f, 84.84f), V(84.84f, 84.84f), V(84.84f, -30.3f), V(76.76f, -76.76f) } });
            m.middleLanes.AddRange(new[] { "mid" });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-outer", team = Team.Blue, lane = "top", tier = "outer", position = V(-84.84f, -45.7393f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-outer", team = Team.Red, lane = "top", tier = "outer", position = V(-46.1322f, -84.84f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-inner", team = Team.Blue, lane = "top", tier = "inner", position = V(-84.84f, 12.617f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-inner", team = Team.Red, lane = "top", tier = "inner", position = V(12.1035f, -81.6397f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-mid-outer", team = Team.Blue, lane = "mid", tier = "outer", position = V(-18.4224f, 18.4224f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-mid-outer", team = Team.Red, lane = "mid", tier = "outer", position = V(18.4224f, -18.4224f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-mid-inner", team = Team.Blue, lane = "mid", tier = "inner", position = V(-46.056f, 46.056f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-mid-inner", team = Team.Red, lane = "mid", tier = "inner", position = V(46.056f, -46.056f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-outer", team = Team.Blue, lane = "bot", tier = "outer", position = V(45.8886f, 84.84f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-outer", team = Team.Red, lane = "bot", tier = "outer", position = V(84.84f, 45.8886f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-inner", team = Team.Blue, lane = "bot", tier = "inner", position = V(-12.5384f, 84.84f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-inner", team = Team.Red, lane = "bot", tier = "inner", position = V(84.84f, -12.5384f), hp = 1900.0f, ad = 130.0f });
            m.forestDens.Add(new ForestDen { id = "nw-forest", name = "Northwest Forest", position = V(-46.46f, -20.2f), radius = 16.16f, leashRadius = 12.928f, campRadius = 4.5248f, laneDistance = 38.38f });
            m.forestDens.Add(new ForestDen { id = "ne-forest", name = "Northeast Forest", position = V(20.2f, -46.46f), radius = 16.16f, leashRadius = 10.0686f, campRadius = 3.524f, laneDistance = 18.5686f });
            m.forestDens.Add(new ForestDen { id = "sw-forest", name = "Southwest Forest", position = V(-20.2f, 46.46f), radius = 16.16f, leashRadius = 10.0686f, campRadius = 3.524f, laneDistance = 18.5686f });
            m.forestDens.Add(new ForestDen { id = "se-forest", name = "Southeast Forest", position = V(46.46f, 20.2f), radius = 16.16f, leashRadius = 12.928f, campRadius = 4.5248f, laneDistance = 38.38f });
            m.bushes.Add(new BushZone { id = "bush-lane-top-30", zone = "lane", x = -79.34f, z = -19.8032f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-lane-top-70", zone = "lane", x = -19.8108f, z = -89.564f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-lane-mid-30", zone = "lane", x = -26.8149f, z = 34.5931f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-lane-mid-70", zone = "lane", x = 26.8149f, z = -34.5931f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-lane-bot-30", zone = "lane", x = 19.9211f, z = 90.34f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-lane-bot-70", zone = "lane", x = 79.34f, z = 19.9211f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-river-nw", zone = "river", x = -20.2f, z = -20.2f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-river-se", zone = "river", x = 20.2f, z = 20.2f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-river-n", zone = "river", x = 5.05f, z = -36.36f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-river-s", zone = "river", x = -5.05f, z = 36.36f, radius = 5.555f });
            m.bushes.Add(new BushZone { id = "bush-forest-nw-forest-a", zone = "forest", x = -37.572f, z = -23.7552f, radius = 5.1712f });
            m.bushes.Add(new BushZone { id = "bush-forest-nw-forest-b", zone = "forest", x = -53.5704f, z = -14.8672f, radius = 4.848f });
            m.bushes.Add(new BushZone { id = "bush-forest-ne-forest-a", zone = "forest", x = 29.088f, z = -50.0152f, radius = 5.1712f });
            m.bushes.Add(new BushZone { id = "bush-forest-sw-forest-a", zone = "forest", x = -11.312f, z = 42.9048f, radius = 5.1712f });
            m.bushes.Add(new BushZone { id = "bush-forest-sw-forest-b", zone = "forest", x = -27.3104f, z = 51.7928f, radius = 4.848f });
            m.bushes.Add(new BushZone { id = "bush-forest-se-forest-a", zone = "forest", x = 55.348f, z = 16.6448f, radius = 5.1712f });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-outer", team = Team.Blue, lane = "top", tier = "outer", position = V(-78.34f, -29.5292f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-outer", team = Team.Red, lane = "top", tier = "outer", position = V(-30.1965f, -78.3173f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-inner", team = Team.Blue, lane = "top", tier = "inner", position = V(-78.34f, 9.375f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-inner", team = Team.Red, lane = "top", tier = "inner", position = V(8.3815f, -75.4022f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-citadel", team = Team.Blue, lane = "top", tier = "citadel", position = V(-75.911f, 43.7055f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-citadel", team = Team.Red, lane = "top", tier = "citadel", position = V(43.9426f, -72.7183f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-mid-outer", team = Team.Blue, lane = "mid", tier = "outer", position = V(-21.5022f, 30.6946f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-mid-outer", team = Team.Red, lane = "mid", tier = "outer", position = V(30.6946f, -21.5022f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-mid-inner", team = Team.Blue, lane = "mid", tier = "inner", position = V(-39.9246f, 49.117f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-mid-inner", team = Team.Red, lane = "mid", tier = "inner", position = V(49.117f, -39.9246f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-mid-citadel", team = Team.Blue, lane = "mid", tier = "citadel", position = V(-56.8118f, 66.0042f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-mid-citadel", team = Team.Red, lane = "mid", tier = "citadel", position = V(66.0042f, -56.8118f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-outer", team = Team.Blue, lane = "bot", tier = "outer", position = V(29.6589f, 91.34f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-outer", team = Team.Red, lane = "bot", tier = "outer", position = V(91.34f, 29.6589f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-inner", team = Team.Blue, lane = "bot", tier = "inner", position = V(-9.2925f, 91.34f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-inner", team = Team.Red, lane = "bot", tier = "inner", position = V(91.34f, -9.2925f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-citadel", team = Team.Blue, lane = "bot", tier = "citadel", position = V(-45.8943f, 88.7255f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-citadel", team = Team.Red, lane = "bot", tier = "citadel", position = V(88.7255f, -45.8943f) });
            return m;
        }
        static MapConfig Build5v5()
        {
            var m = new MapConfig { mode = GameMode.FiveVFive, teamSize = 5, mapSize = 270.0f, halfSize = 135.0f, nexusHp = 5000.0f, fountainRadius = 9.0f, laneCorridorHalfWidth = 7.0f };
            m.blueNexus = V(-102.6f, 102.6f); m.redNexus = V(102.6f, -102.6f); m.blueFountain = V(-116.1f, 116.1f); m.redFountain = V(116.1f, -116.1f); m.bossPit = V(-67.5f, -74.25f);
            m.lanes.Add(new LaneConfig { id = "top", name = "Top Lane", isHighway = false, waypoints = new List<Vector2> { V(-102.6f, 102.6f), V(-113.4f, 40.5f), V(-113.4f, -113.4f), V(-40.5f, -113.4f), V(102.6f, -102.6f) } });
            m.lanes.Add(new LaneConfig { id = "upper-mid", name = "Upper-Mid Highway", isHighway = true, waypoints = new List<Vector2> { V(-102.6f, 102.6f), V(-21.6f, -21.6f), V(102.6f, -102.6f) } });
            m.lanes.Add(new LaneConfig { id = "lower-mid", name = "Lower-Mid Highway", isHighway = true, waypoints = new List<Vector2> { V(-102.6f, 102.6f), V(21.6f, 21.6f), V(102.6f, -102.6f) } });
            m.lanes.Add(new LaneConfig { id = "bot", name = "Bot Lane", isHighway = false, waypoints = new List<Vector2> { V(-102.6f, 102.6f), V(-40.5f, 113.4f), V(113.4f, 113.4f), V(113.4f, -40.5f), V(102.6f, -102.6f) } });
            m.middleLanes.AddRange(new[] { "upper-mid", "lower-mid" });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-outer", team = Team.Blue, lane = "top", tier = "outer", position = V(-113.4f, -69.8035f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-outer", team = Team.Red, lane = "top", tier = "outer", position = V(-70.3287f, -113.4f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-inner", team = Team.Blue, lane = "top", tier = "inner", position = V(-113.4f, -4.8026f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-inner", team = Team.Red, lane = "top", tier = "inner", position = V(-5.4276f, -110.753f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-top-nexus", team = Team.Blue, lane = "top", tier = "nexus", position = V(-110.7674f, 55.6376f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-top-nexus", team = Team.Red, lane = "top", tier = "nexus", position = V(55.0679f, -106.1873f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-upper-mid-outer", team = Team.Blue, lane = "upper-mid", tier = "outer", position = V(-37.8f, 3.24f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-upper-mid-outer", team = Team.Red, lane = "upper-mid", tier = "outer", position = V(3.24f, -37.8f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-upper-mid-inner", team = Team.Blue, lane = "upper-mid", tier = "inner", position = V(-62.1f, 40.5f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-upper-mid-inner", team = Team.Red, lane = "upper-mid", tier = "inner", position = V(40.5f, -62.1f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-upper-mid-nexus", team = Team.Blue, lane = "upper-mid", tier = "nexus", position = V(-84.78f, 75.276f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-upper-mid-nexus", team = Team.Red, lane = "upper-mid", tier = "nexus", position = V(75.276f, -84.78f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-lower-mid-outer", team = Team.Blue, lane = "lower-mid", tier = "outer", position = V(-3.24f, 37.8f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-lower-mid-outer", team = Team.Red, lane = "lower-mid", tier = "outer", position = V(37.8f, -3.24f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-lower-mid-inner", team = Team.Blue, lane = "lower-mid", tier = "inner", position = V(-40.5f, 62.1f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-lower-mid-inner", team = Team.Red, lane = "lower-mid", tier = "inner", position = V(62.1f, -40.5f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-lower-mid-nexus", team = Team.Blue, lane = "lower-mid", tier = "nexus", position = V(-75.276f, 84.78f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-lower-mid-nexus", team = Team.Red, lane = "lower-mid", tier = "nexus", position = V(84.78f, -75.276f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-outer", team = Team.Blue, lane = "bot", tier = "outer", position = V(70.0136f, 113.4f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-outer", team = Team.Red, lane = "bot", tier = "outer", position = V(113.4f, 70.0136f), hp = 1500.0f, ad = 110.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-inner", team = Team.Blue, lane = "bot", tier = "inner", position = V(4.9339f, 113.4f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-inner", team = Team.Red, lane = "bot", tier = "inner", position = V(113.4f, 4.9339f), hp = 1900.0f, ad = 130.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-blue-bot-nexus", team = Team.Blue, lane = "bot", tier = "nexus", position = V(-55.5807f, 110.7773f), hp = 2300.0f, ad = 150.0f });
            m.turrets.Add(new TurretSpawn { id = "turret-red-bot-nexus", team = Team.Red, lane = "bot", tier = "nexus", position = V(110.7773f, -55.5807f), hp = 2300.0f, ad = 150.0f });
            m.forestDens.Add(new ForestDen { id = "deep-north", name = "Deep North", position = V(-67.5f, -74.25f), radius = 21.6f, leashRadius = 17.28f, campRadius = 6.048f, laneDistance = 39.15f });
            m.forestDens.Add(new ForestDen { id = "center-grove", name = "Center Grove", position = V(0.0f, 0.0f), radius = 21.6f, leashRadius = 17.28f, campRadius = 6.048f, laneDistance = 29.8918f });
            m.forestDens.Add(new ForestDen { id = "deep-south", name = "Deep South", position = V(67.5f, 74.25f), radius = 21.6f, leashRadius = 17.28f, campRadius = 6.048f, laneDistance = 39.15f });
            m.forestDens.Add(new ForestDen { id = "west-river", name = "West River Crossing", position = V(-67.5f, 16.2f), radius = 21.6f, leashRadius = 9.2974f, campRadius = 3.2541f, laneDistance = 17.7974f });
            m.forestDens.Add(new ForestDen { id = "east-river", name = "East River Crossing", position = V(16.2f, -67.5f), radius = 21.6f, leashRadius = 9.2974f, campRadius = 3.2541f, laneDistance = 17.7974f });
            m.forestDens.Add(new ForestDen { id = "south-grove", name = "South Grove", position = V(6.75f, 56.7f), radius = 21.6f, leashRadius = 12.7881f, campRadius = 4.4758f, laneDistance = 21.2881f });
            m.bushes.Add(new BushZone { id = "bush-lane-top-30", zone = "lane", x = -107.9f, z = -26.4696f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-top-70", zone = "lane", x = -26.6191f, z = -117.868f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-upper-mid-30", zone = "lane", x = -49.3931f, z = 31.0845f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-upper-mid-70", zone = "lane", x = 25.0755f, z = -58.6069f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-lower-mid-30", zone = "lane", x = -25.0755f, z = 58.6069f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-lower-mid-70", zone = "lane", x = 49.3931f, z = -31.0845f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-bot-30", zone = "lane", x = 26.6271f, z = 118.9f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-lane-bot-70", zone = "lane", x = 107.9f, z = 26.6271f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-river-nw", zone = "river", x = -27.0f, z = -27.0f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-river-se", zone = "river", x = 27.0f, z = 27.0f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-river-n", zone = "river", x = 6.75f, z = -48.6f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-river-s", zone = "river", x = -6.75f, z = 48.6f, radius = 7.425f });
            m.bushes.Add(new BushZone { id = "bush-forest-deep-north-a", zone = "forest", x = -55.62f, z = -79.002f, radius = 6.912f });
            m.bushes.Add(new BushZone { id = "bush-forest-deep-north-b", zone = "forest", x = -77.004f, z = -67.122f, radius = 6.48f });
            m.bushes.Add(new BushZone { id = "bush-forest-center-grove-a", zone = "forest", x = 11.88f, z = -4.752f, radius = 6.912f });
            m.bushes.Add(new BushZone { id = "bush-forest-center-grove-b", zone = "forest", x = -9.504f, z = 7.128f, radius = 6.48f });
            m.bushes.Add(new BushZone { id = "bush-forest-deep-south-a", zone = "forest", x = 79.38f, z = 69.498f, radius = 6.912f });
            m.bushes.Add(new BushZone { id = "bush-forest-deep-south-b", zone = "forest", x = 57.996f, z = 81.378f, radius = 6.48f });
            m.bushes.Add(new BushZone { id = "bush-forest-west-river-a", zone = "forest", x = -55.62f, z = 11.448f, radius = 6.912f });
            m.bushes.Add(new BushZone { id = "bush-forest-west-river-b", zone = "forest", x = -77.004f, z = 23.328f, radius = 6.48f });
            m.bushes.Add(new BushZone { id = "bush-forest-east-river-a", zone = "forest", x = 28.08f, z = -72.252f, radius = 6.912f });
            m.bushes.Add(new BushZone { id = "bush-forest-east-river-b", zone = "forest", x = 6.696f, z = -60.372f, radius = 6.48f });
            m.bushes.Add(new BushZone { id = "bush-forest-south-grove-a", zone = "forest", x = 18.63f, z = 51.948f, radius = 6.912f });
            m.bushes.Add(new BushZone { id = "bush-forest-south-grove-b", zone = "forest", x = -2.754f, z = 63.828f, radius = 6.48f });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-outer", team = Team.Blue, lane = "top", tier = "outer", position = V(-106.9f, -39.4698f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-outer", team = Team.Red, lane = "top", tier = "outer", position = V(-40.2697f, -106.8677f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-inner", team = Team.Blue, lane = "top", tier = "inner", position = V(-106.9f, 12.5309f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-inner", team = Team.Red, lane = "top", tier = "inner", position = V(11.3677f, -102.967f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-top-citadel", team = Team.Blue, lane = "top", tier = "citadel", position = V(-103.621f, 58.7932f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-top-citadel", team = Team.Red, lane = "top", tier = "citadel", position = V(58.8998f, -99.3796f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-upper-mid-outer", team = Team.Blue, lane = "upper-mid", tier = "outer", position = V(-43.6955f, 24.1787f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-upper-mid-outer", team = Team.Red, lane = "upper-mid", tier = "outer", position = V(24.1787f, -43.6955f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-upper-mid-inner", team = Team.Blue, lane = "upper-mid", tier = "inner", position = V(-63.1355f, 53.9867f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-upper-mid-inner", team = Team.Red, lane = "upper-mid", tier = "inner", position = V(53.9867f, -63.1355f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-upper-mid-citadel", team = Team.Blue, lane = "upper-mid", tier = "citadel", position = V(-80.9555f, 81.3107f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-upper-mid-citadel", team = Team.Red, lane = "upper-mid", tier = "citadel", position = V(81.3107f, -80.9555f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-lower-mid-outer", team = Team.Blue, lane = "lower-mid", tier = "outer", position = V(-17.0773f, 54.5845f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-lower-mid-outer", team = Team.Red, lane = "lower-mid", tier = "outer", position = V(54.5845f, -17.0773f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-lower-mid-inner", team = Team.Blue, lane = "lower-mid", tier = "inner", position = V(-46.8853f, 74.0245f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-lower-mid-inner", team = Team.Red, lane = "lower-mid", tier = "inner", position = V(74.0245f, -46.8853f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-lower-mid-citadel", team = Team.Blue, lane = "lower-mid", tier = "citadel", position = V(-74.2093f, 91.8445f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-lower-mid-citadel", team = Team.Red, lane = "lower-mid", tier = "citadel", position = V(91.8445f, -74.2093f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-outer", team = Team.Blue, lane = "bot", tier = "outer", position = V(39.6431f, 119.9f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-outer", team = Team.Red, lane = "bot", tier = "outer", position = V(119.9f, 39.6431f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-inner", team = Team.Blue, lane = "bot", tier = "inner", position = V(-12.4206f, 119.9f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-inner", team = Team.Red, lane = "bot", tier = "inner", position = V(119.9f, -12.4206f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-blue-bot-citadel", team = Team.Blue, lane = "bot", tier = "citadel", position = V(-60.9689f, 116.4378f) });
            m.laneGuardians.Add(new LaneGuardianSpawn { id = "guardian-red-bot-citadel", team = Team.Red, lane = "bot", tier = "citadel", position = V(116.4378f, -60.9689f) });
            return m;
        }
    }
}
