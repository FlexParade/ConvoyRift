using System;
using System.Collections.Generic;
using UnityEngine;

namespace ConvoyRift.Data
{
    public enum ChampionRole { Fighter, Assassin, Tank, Mage, Marksman, Support }
    public enum AttackType { Melee, Ranged }
    public enum AbilityKey { Passive, Q, W, E, R }
    public enum AbilityKind { Skillshot, Dash, Aoe, Buff, Shield, Cone, Orbit, Beam, Trap, Blink }
    public enum DamageType { Physical, Magic, True, Utility }
    public enum CrowdControlType { None, Stun, Slow, Knockup, Root, Silence }

    [Serializable]
    public class CrowdControlSpec
    {
        public CrowdControlType type = CrowdControlType.None;
        public float duration;
        public float strength;
    }

    [Serializable]
    public class AbilitySpec
    {
        public AbilityKey key;
        public string name;
        public string description;
        public AbilityKind kind;
        public DamageType damageType;
        public float baseDamage;
        public string scalingStat;
        public float scalingRatio;
        public float cooldown;
        public float manaCost;
        public float range;
        public float radius;
        public float duration;
        public float projectileSpeed;
        public CrowdControlSpec cc = new CrowdControlSpec();
        public Color vfxColor = Color.white;
        /// <summary>StreamingAssets-relative icon path, e.g. icons/abilities/kaelen_Q.png</summary>
        public string iconPath;
    }

    [Serializable]
    public class PassiveSpec
    {
        public string name;
        public string description;
        public string effectType;
        public float value;
        public string iconPath;
    }

    [Serializable]
    public class ChampionStats
    {
        public float maxHp, hpRegen, maxMana, manaRegen;
        public float attackDamage, abilityPower, armor, magicResist;
        public float attackSpeed, attackRange, moveSpeed, critChance;
        // Class-based growth per level (levels 1..15).
        public float hpPerLevel, manaPerLevel, adPerLevel, apPerLevel, armorPerLevel, mrPerLevel;
    }

    [Serializable]
    public class ChampionSpec
    {
        public string id, name, title, weaponName, modelPath;
        public ChampionRole role;
        public AttackType attackType;
        public int difficulty;
        public Color primary, secondary, accent, emissive;
        public ChampionStats stats;
        public PassiveSpec passive;
        public AbilitySpec q, w, e, r;

        public AbilitySpec Ability(AbilityKey key)
        {
            switch (key)
            {
                case AbilityKey.Q: return q;
                case AbilityKey.W: return w;
                case AbilityKey.E: return e;
                case AbilityKey.R: return r;
                default: return null;
            }
        }
    }

    /// <summary>
    /// Canonical champion roster, ported 1:1 from src/data/champions.ts (stats, passives, Q/W/E/R),
    /// with class-based per-level growth from src/game/ChampionCatalog.ts. Level cap is 15.
    /// </summary>
    public static class ChampionDatabase
    {
        public const int MaxLevel = 15;
        public const float ChampionHeight = 1.9f;

        public static float XpForLevel(int level) { return 180f + (level - 1) * 100f; }
        public static float RespawnDelay(int level) { return 5f + level * 1.5f; }

        static Color Hex(string h)
        {
            Color c;
            return ColorUtility.TryParseHtmlString(h, out c) ? c : Color.magenta;
        }

        static readonly List<ChampionSpec> all = Build();
        public static IReadOnlyList<ChampionSpec> All { get { return all; } }

        public static ChampionSpec Get(string id)
        {
            for (int i = 0; i < all.Count; i++) if (all[i].id == id) return all[i];
            return all[0];
        }

        static List<ChampionSpec> Build()
        {
            var list = new List<ChampionSpec>();

            list.Add(new ChampionSpec {
                id = "kaelen", name = "Kaelen", title = "The Sunblade Vanguard", role = ChampionRole.Fighter, difficulty = 1,
                weaponName = "Twin Solar Greatswords", attackType = AttackType.Melee, modelPath = "models/champions/kaelen.glb",
                primary = Hex("#d97706"), secondary = Hex("#991b1b"), accent = Hex("#fde047"), emissive = Hex("#f59e0b"),
                stats = new ChampionStats { maxHp = 680.0f, hpRegen = 8.0f, maxMana = 320.0f, manaRegen = 6.0f, attackDamage = 68.0f, abilityPower = 0.0f, armor = 36.0f, magicResist = 32.0f, attackSpeed = 0.72f, attackRange = 2.8f, moveSpeed = 5.6f, critChance = 0.05f, hpPerLevel = 98.0f, manaPerLevel = 40.0f, adPerLevel = 3.8f, apPerLevel = 0.4f, armorPerLevel = 4.0f, mrPerLevel = 1.9f },
                passive = new PassiveSpec { name = "Solar Flare Edge", description = "Every 3rd attack ignites the target for bonus magic damage.", effectType = "on_hit_burn", value = 35.0f, iconPath = "icons/abilities/kaelen_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Sunfire Cleave", description = "Sweep both greatswords in a blazing arc, dealing heavy physical damage.", kind = AbilityKind.Cone, damageType = DamageType.Physical, baseDamage = 90.0f, scalingStat = "ad", scalingRatio = 0.85f, cooldown = 5.5f, manaCost = 40.0f, range = 4.5f, radius = 3.5f, duration = 0.3f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#f59e0b"), iconPath = "icons/abilities/kaelen_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Radiant Aegis", description = "Channel solar armor, gaining a shield and brief movement speed.", kind = AbilityKind.Shield, damageType = DamageType.Utility, baseDamage = 120.0f, scalingStat = "hp", scalingRatio = 0.12f, cooldown = 11.0f, manaCost = 50.0f, range = 0.0f, radius = 2.2f, duration = 3.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#fde047"), iconPath = "icons/abilities/kaelen_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Blazing Cyclone", description = "Dash forward while spinning both blades, damaging all enemies passed.", kind = AbilityKind.Dash, damageType = DamageType.Physical, baseDamage = 75.0f, scalingStat = "ad", scalingRatio = 0.7f, cooldown = 8.5f, manaCost = 45.0f, range = 7.5f, radius = 2.4f, duration = 0.45f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#fb923c"), iconPath = "icons/abilities/kaelen_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Supernova Descent", description = "Leap high and slam down with twin sunblades, knocking up and scorching an area.", kind = AbilityKind.Aoe, damageType = DamageType.Physical, baseDamage = 240.0f, scalingStat = "ad", scalingRatio = 1.15f, cooldown = 55.0f, manaCost = 100.0f, range = 9.0f, radius = 5.0f, duration = 0.7f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Knockup, duration = 1.0f, strength = 0.0f }, vfxColor = Hex("#facc15"), iconPath = "icons/abilities/kaelen_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "vespera", name = "Vespera", title = "The Void Reaper", role = ChampionRole.Assassin, difficulty = 3,
                weaponName = "Phase-Link Crescent Scythe", attackType = AttackType.Melee, modelPath = "models/champions/vespera.glb",
                primary = Hex("#4c1d95"), secondary = Hex("#1e1b4b"), accent = Hex("#e879f9"), emissive = Hex("#c026d3"),
                stats = new ChampionStats { maxHp = 600.0f, hpRegen = 6.5f, maxMana = 335.0f, manaRegen = 7.0f, attackDamage = 74.0f, abilityPower = 16.0f, armor = 32.0f, magicResist = 31.0f, attackSpeed = 0.82f, attackRange = 3.1f, moveSpeed = 6.1f, critChance = 0.1f, hpPerLevel = 88.0f, manaPerLevel = 38.0f, adPerLevel = 4.2f, apPerLevel = 0.9f, armorPerLevel = 3.4f, mrPerLevel = 1.6f },
                passive = new PassiveSpec { name = "Reaper Threshold", description = "Deals 18% bonus damage to enemies and monsters below 35% HP.", effectType = "execute_bonus", value = 0.18f, iconPath = "icons/abilities/vespera_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Crescent Rift", description = "Hurl a spinning void scythe blade that slices through targets.", kind = AbilityKind.Skillshot, damageType = DamageType.Physical, baseDamage = 95.0f, scalingStat = "ad", scalingRatio = 0.9f, cooldown = 5.0f, manaCost = 40.0f, range = 11.0f, radius = 1.2f, duration = 0.6f, projectileSpeed = 22.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#d946ef"), iconPath = "icons/abilities/vespera_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Phase Blink", description = "Teleport instantly behind target point, empowering your next slash.", kind = AbilityKind.Blink, damageType = DamageType.Magic, baseDamage = 65.0f, scalingStat = "ad", scalingRatio = 0.5f, cooldown = 9.0f, manaCost = 45.0f, range = 8.5f, radius = 2.0f, duration = 0.15f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#a855f7"), iconPath = "icons/abilities/vespera_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Soul Tether", description = "Snap a void chain that slows and pulls energy from nearby foes.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 80.0f, scalingStat = "ad", scalingRatio = 0.6f, cooldown = 10.0f, manaCost = 50.0f, range = 5.5f, radius = 3.5f, duration = 0.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.8f, strength = 0.4f }, vfxColor = Hex("#9333ea"), iconPath = "icons/abilities/vespera_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Eclipse Execution", description = "Vanish into the rift and carve an X-slash for massive true execute damage.", kind = AbilityKind.Aoe, damageType = DamageType.True, baseDamage = 260.0f, scalingStat = "ad", scalingRatio = 1.1f, cooldown = 60.0f, manaCost = 100.0f, range = 7.0f, radius = 4.0f, duration = 0.6f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#f0abfc"), iconPath = "icons/abilities/vespera_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "bramwell", name = "Bramwell", title = "The Iron Bastion", role = ChampionRole.Tank, difficulty = 1,
                weaponName = "Hydraulic Siege Hammer & Tower Shield", attackType = AttackType.Melee, modelPath = "models/champions/bramwell.glb",
                primary = Hex("#475569"), secondary = Hex("#1e293b"), accent = Hex("#f59e0b"), emissive = Hex("#fbbf24"),
                stats = new ChampionStats { maxHp = 770.0f, hpRegen = 10.0f, maxMana = 320.0f, manaRegen = 6.0f, attackDamage = 60.0f, abilityPower = 0.0f, armor = 43.0f, magicResist = 38.0f, attackSpeed = 0.64f, attackRange = 2.6f, moveSpeed = 5.3f, critChance = 0.0f, hpPerLevel = 108.0f, manaPerLevel = 40.0f, adPerLevel = 3.0f, apPerLevel = 0.4f, armorPerLevel = 4.6f, mrPerLevel = 2.2f },
                passive = new PassiveSpec { name = "Convoy Escort Plating", description = "Nearby allied champions and transport trucks take 15% reduced damage.", effectType = "convoy_aura", value = 0.15f, iconPath = "icons/abilities/bramwell_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Hydraulic Slam", description = "Crush the ground with the siege hammer, stunning enemies in front.", kind = AbilityKind.Cone, damageType = DamageType.Physical, baseDamage = 85.0f, scalingStat = "hp", scalingRatio = 0.08f, cooldown = 7.0f, manaCost = 45.0f, range = 4.5f, radius = 3.0f, duration = 0.35f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 1.1f, strength = 0.0f }, vfxColor = Hex("#f59e0b"), iconPath = "icons/abilities/bramwell_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Bulwark Wall", description = "Raise the hydraulic shield, granting a heavy barrier and armor boost.", kind = AbilityKind.Shield, damageType = DamageType.Utility, baseDamage = 160.0f, scalingStat = "hp", scalingRatio = 0.16f, cooldown = 12.0f, manaCost = 50.0f, range = 0.0f, radius = 3.0f, duration = 3.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#38bdf8"), iconPath = "icons/abilities/bramwell_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Ramming Charge", description = "Surge forward with shield raised, knocking up the first enemy or monster hit.", kind = AbilityKind.Dash, damageType = DamageType.Physical, baseDamage = 70.0f, scalingStat = "hp", scalingRatio = 0.07f, cooldown = 10.0f, manaCost = 55.0f, range = 8.0f, radius = 2.2f, duration = 0.45f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Knockup, duration = 0.8f, strength = 0.0f }, vfxColor = Hex("#94a3b8"), iconPath = "icons/abilities/bramwell_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Tectonic Overdrive", description = "Unleash a massive seismic fissure down the lane, stunning and shattering armor.", kind = AbilityKind.Beam, damageType = DamageType.Magic, baseDamage = 210.0f, scalingStat = "hp", scalingRatio = 0.14f, cooldown = 65.0f, manaCost = 100.0f, range = 13.0f, radius = 3.2f, duration = 0.8f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 1.5f, strength = 0.0f }, vfxColor = Hex("#fbbf24"), iconPath = "icons/abilities/bramwell_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "sera", name = "Sera", title = "The Astral Weaver", role = ChampionRole.Mage, difficulty = 2,
                weaponName = "Orbiting Starlight Grimoire & Prism Staff", attackType = AttackType.Ranged, modelPath = "models/champions/sera.glb",
                primary = Hex("#0284c7"), secondary = Hex("#172554"), accent = Hex("#7dd3fc"), emissive = Hex("#38bdf8"),
                stats = new ChampionStats { maxHp = 590.0f, hpRegen = 5.5f, maxMana = 480.0f, manaRegen = 10.0f, attackDamage = 50.0f, abilityPower = 66.0f, armor = 32.0f, magicResist = 33.0f, attackSpeed = 0.68f, attackRange = 10.5f, moveSpeed = 5.5f, critChance = 0.0f, hpPerLevel = 84.0f, manaPerLevel = 58.0f, adPerLevel = 2.4f, apPerLevel = 3.2f, armorPerLevel = 3.2f, mrPerLevel = 1.7f },
                passive = new PassiveSpec { name = "Astral Echo", description = "Every 3rd spell casts a bonus star bolt for 40% magic damage.", effectType = "spell_echo", value = 0.4f, iconPath = "icons/abilities/sera_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Comet Lance", description = "Launch a radiant starlight bolt that explodes on first impact.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 100.0f, scalingStat = "ap", scalingRatio = 0.8f, cooldown = 4.5f, manaCost = 45.0f, range = 14.0f, radius = 1.4f, duration = 0.7f, projectileSpeed = 24.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#38bdf8"), iconPath = "icons/abilities/sera_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Constellation Snare", description = "Weave a star ring on the ground that roots all enemies caught inside.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 85.0f, scalingStat = "ap", scalingRatio = 0.65f, cooldown = 10.5f, manaCost = 60.0f, range = 12.0f, radius = 3.4f, duration = 0.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Root, duration = 1.5f, strength = 0.0f }, vfxColor = Hex("#818cf8"), iconPath = "icons/abilities/sera_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Prism Orbit", description = "Summon 3 starlight orbs that orbit Sera and blast nearby threats.", kind = AbilityKind.Orbit, damageType = DamageType.Magic, baseDamage = 110.0f, scalingStat = "ap", scalingRatio = 0.7f, cooldown = 9.0f, manaCost = 55.0f, range = 5.0f, radius = 4.2f, duration = 3.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#7dd3fc"), iconPath = "icons/abilities/sera_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Starfall Barrage", description = "Call down a devastating celestial beam from orbit across a wide zone.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 290.0f, scalingStat = "ap", scalingRatio = 1.1f, cooldown = 60.0f, manaCost = 110.0f, range = 16.0f, radius = 5.5f, duration = 1.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#bae6fd"), iconPath = "icons/abilities/sera_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "jettrix", name = "Jettrix", title = "The Railgun Ace", role = ChampionRole.Marksman, difficulty = 2,
                weaponName = "Twin-Barrel Rail Carbine", attackType = AttackType.Ranged, modelPath = "models/champions/jettrix.glb",
                primary = Hex("#1f2937"), secondary = Hex("#111827"), accent = Hex("#84cc16"), emissive = Hex("#a3e635"),
                stats = new ChampionStats { maxHp = 600.0f, hpRegen = 6.0f, maxMana = 330.0f, manaRegen = 7.5f, attackDamage = 68.0f, abilityPower = 0.0f, armor = 32.0f, magicResist = 30.0f, attackSpeed = 0.88f, attackRange = 11.5f, moveSpeed = 5.7f, critChance = 0.15f, hpPerLevel = 86.0f, manaPerLevel = 36.0f, adPerLevel = 4.0f, apPerLevel = 0.3f, armorPerLevel = 3.3f, mrPerLevel = 1.5f },
                passive = new PassiveSpec { name = "Hyper-Velocity Slugs", description = "Critical strikes pierce through the target and deal 20% bonus damage to monsters.", effectType = "pierce_crit", value = 0.2f, iconPath = "icons/abilities/jettrix_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Rail Piercer", description = "Fire an electromagnetic slug that pierces every unit in a line.", kind = AbilityKind.Skillshot, damageType = DamageType.Physical, baseDamage = 105.0f, scalingStat = "ad", scalingRatio = 0.95f, cooldown = 5.5f, manaCost = 45.0f, range = 15.0f, radius = 1.0f, duration = 0.4f, projectileSpeed = 32.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#a3e635"), iconPath = "icons/abilities/jettrix_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Overclock Thrusters", description = "Boost attack speed by 45% and movement speed for 4 seconds.", kind = AbilityKind.Buff, damageType = DamageType.Utility, baseDamage = 0.0f, scalingStat = "ad", scalingRatio = 0.0f, cooldown = 11.0f, manaCost = 40.0f, range = 0.0f, radius = 2.0f, duration = 4.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#bef264"), iconPath = "icons/abilities/jettrix_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Recoil Vault", description = "Jet-dash away while firing a concussion blast that slows pursuers.", kind = AbilityKind.Dash, damageType = DamageType.Physical, baseDamage = 60.0f, scalingStat = "ad", scalingRatio = 0.5f, cooldown = 9.5f, manaCost = 45.0f, range = 7.0f, radius = 2.5f, duration = 0.35f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.5f, strength = 0.35f }, vfxColor = Hex("#4ade80"), iconPath = "icons/abilities/jettrix_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Ion Cannon Lock", description = "Charge and blast a gigantic railgun beam down the lane, obliterating lines.", kind = AbilityKind.Beam, damageType = DamageType.Physical, baseDamage = 280.0f, scalingStat = "ad", scalingRatio = 1.25f, cooldown = 60.0f, manaCost = 100.0f, range = 20.0f, radius = 2.2f, duration = 0.7f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#84cc16"), iconPath = "icons/abilities/jettrix_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "mordekai", name = "Mordekai", title = "The Cinder Warden", role = ChampionRole.Tank, difficulty = 2,
                weaponName = "Molten Chain Flail", attackType = AttackType.Melee, modelPath = "models/champions/mordekai.glb",
                primary = Hex("#ea580c"), secondary = Hex("#1c1917"), accent = Hex("#fb923c"), emissive = Hex("#f97316"),
                stats = new ChampionStats { maxHp = 755.0f, hpRegen = 9.5f, maxMana = 310.0f, manaRegen = 6.0f, attackDamage = 62.0f, abilityPower = 12.0f, armor = 42.0f, magicResist = 37.0f, attackSpeed = 0.66f, attackRange = 3.4f, moveSpeed = 5.35f, critChance = 0.0f, hpPerLevel = 108.0f, manaPerLevel = 40.0f, adPerLevel = 3.0f, apPerLevel = 0.4f, armorPerLevel = 4.6f, mrPerLevel = 2.2f },
                passive = new PassiveSpec { name = "Slag Carapace", description = "Attackers take 18 magic burn damage when striking Mordekai.", effectType = "molten_thorns", value = 18.0f, iconPath = "icons/abilities/mordekai_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Cinder Hook", description = "Whip the molten flail forward, yanking the first target hit and stunning briefly.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 90.0f, scalingStat = "hp", scalingRatio = 0.08f, cooldown = 9.0f, manaCost = 55.0f, range = 11.5f, radius = 1.3f, duration = 0.5f, projectileSpeed = 22.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 0.9f, strength = 0.0f }, vfxColor = Hex("#f97316"), iconPath = "icons/abilities/mordekai_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Furnace Core", description = "Ignite an aura of magma around Mordekai, burning nearby monsters and heroes.", kind = AbilityKind.Orbit, damageType = DamageType.Magic, baseDamage = 115.0f, scalingStat = "hp", scalingRatio = 0.1f, cooldown = 9.5f, manaCost = 45.0f, range = 4.5f, radius = 4.5f, duration = 4.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#ea580c"), iconPath = "icons/abilities/mordekai_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Magma Sweep", description = "Swing the heavy flail 360 degrees, slowing all surrounding foes.", kind = AbilityKind.Aoe, damageType = DamageType.Physical, baseDamage = 85.0f, scalingStat = "ad", scalingRatio = 0.7f, cooldown = 7.5f, manaCost = 40.0f, range = 0.0f, radius = 4.2f, duration = 0.4f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.5f, strength = 0.35f }, vfxColor = Hex("#fb923c"), iconPath = "icons/abilities/mordekai_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Caldera Cage", description = "Erupt a ring of volcanic pillars that traps enemies and explodes inward.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 245.0f, scalingStat = "hp", scalingRatio = 0.15f, cooldown = 65.0f, manaCost = 100.0f, range = 8.0f, radius = 5.5f, duration = 1.2f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Root, duration = 1.6f, strength = 0.0f }, vfxColor = Hex("#dc2626"), iconPath = "icons/abilities/mordekai_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "nyxia", name = "Nyxia", title = "The Mirror Blade", role = ChampionRole.Assassin, difficulty = 3,
                weaponName = "Dual Glass-Edge Katanas", attackType = AttackType.Melee, modelPath = "models/champions/nyxia.glb",
                primary = Hex("#0f766e"), secondary = Hex("#0f172a"), accent = Hex("#5eead4"), emissive = Hex("#2dd4bf"),
                stats = new ChampionStats { maxHp = 595.0f, hpRegen = 6.5f, maxMana = 325.0f, manaRegen = 7.0f, attackDamage = 75.0f, abilityPower = 12.0f, armor = 32.0f, magicResist = 30.0f, attackSpeed = 0.86f, attackRange = 2.7f, moveSpeed = 6.15f, critChance = 0.12f, hpPerLevel = 88.0f, manaPerLevel = 38.0f, adPerLevel = 4.2f, apPerLevel = 0.9f, armorPerLevel = 3.4f, mrPerLevel = 1.6f },
                passive = new PassiveSpec { name = "Shattered Reflection", description = "Takedowns reset Dash cooldown and restore 20% max mana.", effectType = "dash_reset", value = 0.2f, iconPath = "icons/abilities/nyxia_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Mirror Cross-Slash", description = "Deliver a rapid double katana strike in a narrow cone.", kind = AbilityKind.Cone, damageType = DamageType.Physical, baseDamage = 95.0f, scalingStat = "ad", scalingRatio = 0.9f, cooldown = 4.5f, manaCost = 35.0f, range = 4.2f, radius = 3.0f, duration = 0.25f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#2dd4bf"), iconPath = "icons/abilities/nyxia_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Phantom Decoy", description = "Leave a glass mirror clone that explodes after 1s while Nyxia dashes.", kind = AbilityKind.Dash, damageType = DamageType.Magic, baseDamage = 80.0f, scalingStat = "ad", scalingRatio = 0.65f, cooldown = 8.0f, manaCost = 45.0f, range = 8.0f, radius = 2.6f, duration = 0.35f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#5eead4"), iconPath = "icons/abilities/nyxia_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Glass Kunai Fan", description = "Throw razor mirror shards forward, slowing and marking targets.", kind = AbilityKind.Skillshot, damageType = DamageType.Physical, baseDamage = 75.0f, scalingStat = "ad", scalingRatio = 0.7f, cooldown = 6.5f, manaCost = 40.0f, range = 10.5f, radius = 1.5f, duration = 0.45f, projectileSpeed = 25.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.2f, strength = 0.3f }, vfxColor = Hex("#99f6e4"), iconPath = "icons/abilities/nyxia_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Thousand Reflections", description = "Blink rapidly between enemies in a zone, slicing them with mirrored strikes.", kind = AbilityKind.Aoe, damageType = DamageType.Physical, baseDamage = 275.0f, scalingStat = "ad", scalingRatio = 1.2f, cooldown = 55.0f, manaCost = 100.0f, range = 8.5f, radius = 5.0f, duration = 0.9f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#14b8a6"), iconPath = "icons/abilities/nyxia_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "orin", name = "Orin", title = "The Storm Caller", role = ChampionRole.Mage, difficulty = 2,
                weaponName = "Tesla Halberd", attackType = AttackType.Ranged, modelPath = "models/champions/orin.glb",
                primary = Hex("#2563eb"), secondary = Hex("#1e293b"), accent = Hex("#fde047"), emissive = Hex("#60a5fa"),
                stats = new ChampionStats { maxHp = 605.0f, hpRegen = 6.0f, maxMana = 465.0f, manaRegen = 9.5f, attackDamage = 52.0f, abilityPower = 68.0f, armor = 33.0f, magicResist = 34.0f, attackSpeed = 0.7f, attackRange = 9.5f, moveSpeed = 5.6f, critChance = 0.0f, hpPerLevel = 84.0f, manaPerLevel = 58.0f, adPerLevel = 2.4f, apPerLevel = 3.2f, armorPerLevel = 3.2f, mrPerLevel = 1.7f },
                passive = new PassiveSpec { name = "Arc Conductor", description = "Abilities chain lightning to up to 2 nearby enemies for 25% damage.", effectType = "chain_arc", value = 0.25f, iconPath = "icons/abilities/orin_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Volt Spear", description = "Hurl a crackling bolt of lightning from the Tesla Halberd.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 95.0f, scalingStat = "ap", scalingRatio = 0.78f, cooldown = 4.5f, manaCost = 45.0f, range = 13.5f, radius = 1.2f, duration = 0.5f, projectileSpeed = 28.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#60a5fa"), iconPath = "icons/abilities/orin_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Static Surge", description = "Discharge an electric pulse around Orin, silencing and damaging foes.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 85.0f, scalingStat = "ap", scalingRatio = 0.65f, cooldown = 10.0f, manaCost = 55.0f, range = 0.0f, radius = 4.2f, duration = 0.35f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Silence, duration = 1.2f, strength = 0.0f }, vfxColor = Hex("#93c5fd"), iconPath = "icons/abilities/orin_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Thunder Step", description = "Transform into pure lightning and dash to target location.", kind = AbilityKind.Dash, damageType = DamageType.Magic, baseDamage = 70.0f, scalingStat = "ap", scalingRatio = 0.55f, cooldown = 9.5f, manaCost = 50.0f, range = 8.5f, radius = 2.2f, duration = 0.3f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#fde047"), iconPath = "icons/abilities/orin_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Eye of the Tempest", description = "Summon a raging thunderstorm over a target area that repeatedly strikes foes.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 285.0f, scalingStat = "ap", scalingRatio = 1.05f, cooldown = 62.0f, manaCost = 110.0f, range = 13.0f, radius = 5.8f, duration = 2.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 2.0f, strength = 0.35f }, vfxColor = Hex("#3b82f6"), iconPath = "icons/abilities/orin_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "taliah", name = "Taliah", title = "The Thorn Empress", role = ChampionRole.Support, difficulty = 2,
                weaponName = "Living Briar Whip-Staff", attackType = AttackType.Ranged, modelPath = "models/champions/taliah.glb",
                primary = Hex("#15803d"), secondary = Hex("#422006"), accent = Hex("#f43f5e"), emissive = Hex("#4ade80"),
                stats = new ChampionStats { maxHp = 635.0f, hpRegen = 7.5f, maxMana = 470.0f, manaRegen = 10.5f, attackDamage = 52.0f, abilityPower = 56.0f, armor = 34.0f, magicResist = 35.0f, attackSpeed = 0.68f, attackRange = 10.0f, moveSpeed = 5.55f, critChance = 0.0f, hpPerLevel = 90.0f, manaPerLevel = 54.0f, adPerLevel = 2.6f, apPerLevel = 2.2f, armorPerLevel = 3.6f, mrPerLevel = 1.8f },
                passive = new PassiveSpec { name = "Verdant Pulse", description = "Casting abilities heals Taliah and the nearest ally (or convoy) for 28 HP.", effectType = "heal_bloom", value = 28.0f, iconPath = "icons/abilities/taliah_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Razor Vine", description = "Lash out with a thorny whip-line that damages and slows targets.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 85.0f, scalingStat = "ap", scalingRatio = 0.7f, cooldown = 5.5f, manaCost = 45.0f, range = 12.5f, radius = 1.4f, duration = 0.5f, projectileSpeed = 22.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.6f, strength = 0.35f }, vfxColor = Hex("#22c55e"), iconPath = "icons/abilities/taliah_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Blossom Canopy", description = "Grant a soothing nature shield and heal burst to nearby allies.", kind = AbilityKind.Shield, damageType = DamageType.Utility, baseDamage = 140.0f, scalingStat = "ap", scalingRatio = 0.6f, cooldown = 10.0f, manaCost = 60.0f, range = 7.0f, radius = 4.5f, duration = 3.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#4ade80"), iconPath = "icons/abilities/taliah_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Briar Snare", description = "Plant an erupting thorn patch that roots forest monsters and enemies.", kind = AbilityKind.Trap, damageType = DamageType.Magic, baseDamage = 80.0f, scalingStat = "ap", scalingRatio = 0.6f, cooldown = 11.0f, manaCost = 55.0f, range = 11.0f, radius = 3.2f, duration = 1.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Root, duration = 1.6f, strength = 0.0f }, vfxColor = Hex("#f43f5e"), iconPath = "icons/abilities/taliah_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Overgrowth Sanctuary", description = "Unleash a massive jungle bloom that knocks up enemies and heals allies.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 200.0f, scalingStat = "ap", scalingRatio = 0.85f, cooldown = 65.0f, manaCost = 110.0f, range = 10.0f, radius = 6.0f, duration = 1.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Knockup, duration = 1.2f, strength = 0.0f }, vfxColor = Hex("#10b981"), iconPath = "icons/abilities/taliah_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "garrick", name = "Garrick", title = "The Timber Breaker", role = ChampionRole.Fighter, difficulty = 1,
                weaponName = "Rocket-Powered Twin Battleaxes", attackType = AttackType.Melee, modelPath = "models/champions/garrick.glb",
                primary = Hex("#b91c1c"), secondary = Hex("#292524"), accent = Hex("#fbbf24"), emissive = Hex("#ef4444"),
                stats = new ChampionStats { maxHp = 690.0f, hpRegen = 9.0f, maxMana = 305.0f, manaRegen = 6.0f, attackDamage = 71.0f, abilityPower = 0.0f, armor = 35.0f, magicResist = 31.0f, attackSpeed = 0.76f, attackRange = 2.7f, moveSpeed = 5.75f, critChance = 0.08f, hpPerLevel = 98.0f, manaPerLevel = 40.0f, adPerLevel = 3.8f, apPerLevel = 0.4f, armorPerLevel = 4.0f, mrPerLevel = 1.9f },
                passive = new PassiveSpec { name = "Lumberjack Frenzy", description = "Gains up to 35% bonus attack speed as his HP drops and deals +25% to Forest Monsters.", effectType = "blood_frenzy", value = 0.35f, iconPath = "icons/abilities/garrick_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Jet-Spin Tomahawk", description = "Hurl a rocket-boosted battleaxe that cleaves through enemies and slows them.", kind = AbilityKind.Skillshot, damageType = DamageType.Physical, baseDamage = 95.0f, scalingStat = "ad", scalingRatio = 0.85f, cooldown = 6.0f, manaCost = 40.0f, range = 11.0f, radius = 1.4f, duration = 0.55f, projectileSpeed = 21.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.5f, strength = 0.3f }, vfxColor = Hex("#ef4444"), iconPath = "icons/abilities/garrick_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Turbo Roar", description = "Ignite axe boosters for 4 seconds, gaining massive attack speed and lifesteal.", kind = AbilityKind.Buff, damageType = DamageType.Utility, baseDamage = 0.0f, scalingStat = "ad", scalingRatio = 0.0f, cooldown = 11.5f, manaCost = 45.0f, range = 0.0f, radius = 2.5f, duration = 4.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#f97316"), iconPath = "icons/abilities/garrick_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Rocket Leap", description = "Blast into the air and crash down with both axes, dealing AoE damage.", kind = AbilityKind.Dash, damageType = DamageType.Physical, baseDamage = 85.0f, scalingStat = "ad", scalingRatio = 0.75f, cooldown = 9.0f, manaCost = 45.0f, range = 8.5f, radius = 3.0f, duration = 0.45f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#fbbf24"), iconPath = "icons/abilities/garrick_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Ragnarok Cleaver", description = "Deliver a rocket-fueled overhead guillotine smash dealing devastating true damage.", kind = AbilityKind.Cone, damageType = DamageType.True, baseDamage = 250.0f, scalingStat = "ad", scalingRatio = 1.15f, cooldown = 55.0f, manaCost = 100.0f, range = 5.5f, radius = 3.6f, duration = 0.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 0.8f, strength = 0.0f }, vfxColor = Hex("#dc2626"), iconPath = "icons/abilities/garrick_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "lyra", name = "Lyra", title = "The Pulse Archer", role = ChampionRole.Marksman, difficulty = 2,
                weaponName = "Hard-Light Compound Longbow", attackType = AttackType.Ranged, modelPath = "models/champions/lyra.glb",
                primary = Hex("#db2777"), secondary = Hex("#f8fafc"), accent = Hex("#fbcfe8"), emissive = Hex("#f472b6"),
                stats = new ChampionStats { maxHp = 590.0f, hpRegen = 5.5f, maxMana = 340.0f, manaRegen = 8.0f, attackDamage = 67.0f, abilityPower = 8.0f, armor = 32.0f, magicResist = 30.0f, attackSpeed = 0.86f, attackRange = 12.2f, moveSpeed = 5.65f, critChance = 0.15f, hpPerLevel = 86.0f, manaPerLevel = 36.0f, adPerLevel = 4.0f, apPerLevel = 0.3f, armorPerLevel = 3.3f, mrPerLevel = 1.5f },
                passive = new PassiveSpec { name = "Focal Distance", description = "Basic attacks and arrows deal up to 20% more damage at maximum range.", effectType = "longshot_amp", value = 0.2f, iconPath = "icons/abilities/lyra_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Prism Volley", description = "Loose a wide fan of 5 hard-light arrows that slow enemies hit.", kind = AbilityKind.Cone, damageType = DamageType.Physical, baseDamage = 90.0f, scalingStat = "ad", scalingRatio = 0.85f, cooldown = 5.5f, manaCost = 45.0f, range = 12.0f, radius = 5.0f, duration = 0.35f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.4f, strength = 0.3f }, vfxColor = Hex("#f472b6"), iconPath = "icons/abilities/lyra_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Solar Flare Arrow", description = "Fire a luminous flare that damages and reveals enemies in forest brush.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 80.0f, scalingStat = "ad", scalingRatio = 0.6f, cooldown = 9.0f, manaCost = 50.0f, range = 15.0f, radius = 3.8f, duration = 0.6f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#fbcfe8"), iconPath = "icons/abilities/lyra_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Light-Step Glide", description = "Vault swiftly to reposition and gain brief bonus movement speed.", kind = AbilityKind.Dash, damageType = DamageType.Utility, baseDamage = 0.0f, scalingStat = "ad", scalingRatio = 0.0f, cooldown = 9.0f, manaCost = 40.0f, range = 7.5f, radius = 1.5f, duration = 0.3f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#ec4899"), iconPath = "icons/abilities/lyra_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Starlight Snipe", description = "Fire a colossal hard-light arrow across the battlefield, stunning the first champion or boss hit.", kind = AbilityKind.Skillshot, damageType = DamageType.Physical, baseDamage = 270.0f, scalingStat = "ad", scalingRatio = 1.2f, cooldown = 58.0f, manaCost = 100.0f, range = 30.0f, radius = 1.6f, duration = 1.2f, projectileSpeed = 30.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 1.8f, strength = 0.0f }, vfxColor = Hex("#f9a8d4"), iconPath = "icons/abilities/lyra_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "zephyr", name = "Zephyr", title = "The Chrono Trickster", role = ChampionRole.Mage, difficulty = 3,
                weaponName = "Floating Pendulum Chakram", attackType = AttackType.Ranged, modelPath = "models/champions/zephyr.glb",
                primary = Hex("#0d9488"), secondary = Hex("#78350f"), accent = Hex("#fef3c7"), emissive = Hex("#2dd4bf"),
                stats = new ChampionStats { maxHp = 595.0f, hpRegen = 6.0f, maxMana = 490.0f, manaRegen = 10.5f, attackDamage = 50.0f, abilityPower = 65.0f, armor = 32.0f, magicResist = 33.0f, attackSpeed = 0.72f, attackRange = 10.0f, moveSpeed = 5.75f, critChance = 0.0f, hpPerLevel = 84.0f, manaPerLevel = 58.0f, adPerLevel = 2.4f, apPerLevel = 3.2f, armorPerLevel = 3.2f, mrPerLevel = 1.7f },
                passive = new PassiveSpec { name = "Temporal Momentum", description = "Landing abilities shaves 1.0s off all other active cooldowns.", effectType = "cooldown_surge", value = 1.0f, iconPath = "icons/abilities/zephyr_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Pendulum Boomerang", description = "Hurl the chrono chakram forward, slicing enemies on the way out and back.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 105.0f, scalingStat = "ap", scalingRatio = 0.85f, cooldown = 5.0f, manaCost = 45.0f, range = 13.0f, radius = 1.5f, duration = 0.7f, projectileSpeed = 23.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#2dd4bf"), iconPath = "icons/abilities/zephyr_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Time Warp Field", description = "Drop a glowing clockwork field that heavily slows enemies and monsters.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 75.0f, scalingStat = "ap", scalingRatio = 0.6f, cooldown = 11.0f, manaCost = 60.0f, range = 12.0f, radius = 4.5f, duration = 2.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 2.5f, strength = 0.5f }, vfxColor = Hex("#fcd34d"), iconPath = "icons/abilities/zephyr_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Rewind Blink", description = "Blink cleanly across space and leave a ticking chrono spark.", kind = AbilityKind.Blink, damageType = DamageType.Magic, baseDamage = 65.0f, scalingStat = "ap", scalingRatio = 0.5f, cooldown = 9.0f, manaCost = 50.0f, range = 8.0f, radius = 2.5f, duration = 0.2f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#5eead4"), iconPath = "icons/abilities/zephyr_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Grand Stasis Dome", description = "Freeze time in a massive zone, stunning enemies and detonating for huge magic damage.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 265.0f, scalingStat = "ap", scalingRatio = 1.0f, cooldown = 65.0f, manaCost = 110.0f, range = 12.0f, radius = 5.5f, duration = 1.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 1.6f, strength = 0.0f }, vfxColor = Hex("#99f6e4"), iconPath = "icons/abilities/zephyr_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "korr", name = "Korr", title = "The Frost Juggernaut", role = ChampionRole.Tank, difficulty = 1,
                weaponName = "Glacial Anchor Greataxe", attackType = AttackType.Melee, modelPath = "models/champions/korr.glb",
                primary = Hex("#0ea5e9"), secondary = Hex("#e2e8f0"), accent = Hex("#bae6fd"), emissive = Hex("#38bdf8"),
                stats = new ChampionStats { maxHp = 780.0f, hpRegen = 10.5f, maxMana = 325.0f, manaRegen = 6.5f, attackDamage = 61.0f, abilityPower = 8.0f, armor = 43.0f, magicResist = 39.0f, attackSpeed = 0.62f, attackRange = 2.9f, moveSpeed = 5.25f, critChance = 0.0f, hpPerLevel = 108.0f, manaPerLevel = 40.0f, adPerLevel = 3.0f, apPerLevel = 0.4f, armorPerLevel = 4.6f, mrPerLevel = 2.2f },
                passive = new PassiveSpec { name = "Permafrost Plating", description = "Every 10s, Korr gains an ice shield absorbing 10% of max HP.", effectType = "frost_armor", value = 0.1f, iconPath = "icons/abilities/korr_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Glacier Cleave", description = "Smash the frost anchor forward, creating an icy shockwave that slows foes.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 90.0f, scalingStat = "hp", scalingRatio = 0.08f, cooldown = 6.0f, manaCost = 45.0f, range = 9.5f, radius = 1.8f, duration = 0.5f, projectileSpeed = 20.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 1.8f, strength = 0.4f }, vfxColor = Hex("#38bdf8"), iconPath = "icons/abilities/korr_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Boreal Barrier", description = "Encase Korr in jagged frost, granting a heavy shield and chilling attackers.", kind = AbilityKind.Shield, damageType = DamageType.Utility, baseDamage = 165.0f, scalingStat = "hp", scalingRatio = 0.15f, cooldown = 11.5f, manaCost = 50.0f, range = 0.0f, radius = 3.2f, duration = 3.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#bae6fd"), iconPath = "icons/abilities/korr_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Avalanche Charge", description = "Plow forward through snow and ice, knocking up enemies in your path.", kind = AbilityKind.Dash, damageType = DamageType.Physical, baseDamage = 75.0f, scalingStat = "hp", scalingRatio = 0.07f, cooldown = 10.5f, manaCost = 55.0f, range = 7.5f, radius = 2.5f, duration = 0.45f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Knockup, duration = 0.9f, strength = 0.0f }, vfxColor = Hex("#7dd3fc"), iconPath = "icons/abilities/korr_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Absolute Zero", description = "Slam the anchor to freeze a vast area solid, stunning and shattering all foes.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 240.0f, scalingStat = "hp", scalingRatio = 0.14f, cooldown = 65.0f, manaCost = 100.0f, range = 7.0f, radius = 6.0f, duration = 1.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 1.7f, strength = 0.0f }, vfxColor = Hex("#0284c7"), iconPath = "icons/abilities/korr_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "vexel", name = "Vexel", title = "The Plague Alchemist", role = ChampionRole.Assassin, difficulty = 2,
                weaponName = "Twin Venom Hand-Crossbows", attackType = AttackType.Ranged, modelPath = "models/champions/vexel.glb",
                primary = Hex("#16a34a"), secondary = Hex("#3b0764"), accent = Hex("#a3e635"), emissive = Hex("#4ade80"),
                stats = new ChampionStats { maxHp = 590.0f, hpRegen = 6.0f, maxMana = 345.0f, manaRegen = 8.0f, attackDamage = 72.0f, abilityPower = 22.0f, armor = 31.0f, magicResist = 30.0f, attackSpeed = 0.9f, attackRange = 9.8f, moveSpeed = 5.95f, critChance = 0.12f, hpPerLevel = 88.0f, manaPerLevel = 38.0f, adPerLevel = 4.2f, apPerLevel = 0.9f, armorPerLevel = 3.4f, mrPerLevel = 1.6f },
                passive = new PassiveSpec { name = "Blighted Bolts", description = "Attacks apply stacking venom dealing 14 bonus magic damage per second.", effectType = "venom_stacks", value = 14.0f, iconPath = "icons/abilities/vexel_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Twin Toxic Salvo", description = "Fire two high-speed poisoned bolts in quick succession.", kind = AbilityKind.Skillshot, damageType = DamageType.Physical, baseDamage = 100.0f, scalingStat = "ad", scalingRatio = 0.9f, cooldown = 4.5f, manaCost = 40.0f, range = 12.0f, radius = 1.1f, duration = 0.4f, projectileSpeed = 28.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#4ade80"), iconPath = "icons/abilities/vexel_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Alchemical Cask", description = "Lob a glowing acid flask that leaves a corrosive slowing pool.", kind = AbilityKind.Trap, damageType = DamageType.Magic, baseDamage = 90.0f, scalingStat = "ad", scalingRatio = 0.65f, cooldown = 9.5f, manaCost = 50.0f, range = 11.5f, radius = 3.6f, duration = 3.0f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Slow, duration = 2.0f, strength = 0.4f }, vfxColor = Hex("#84cc16"), iconPath = "icons/abilities/vexel_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Smoke Tumble", description = "Roll through a cloud of venom mist, gaining brief speed and attack haste.", kind = AbilityKind.Dash, damageType = DamageType.Utility, baseDamage = 0.0f, scalingStat = "ad", scalingRatio = 0.0f, cooldown = 8.5f, manaCost = 40.0f, range = 7.0f, radius = 2.0f, duration = 0.35f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#a855f7"), iconPath = "icons/abilities/vexel_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Plague Detonation", description = "Trigger an explosive venom burst across all nearby enemies and monsters.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 270.0f, scalingStat = "ad", scalingRatio = 1.1f, cooldown = 55.0f, manaCost = 100.0f, range = 10.0f, radius = 5.5f, duration = 0.6f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#22c55e"), iconPath = "icons/abilities/vexel_R.png" },
            });
            list.Add(new ChampionSpec {
                id = "solstice", name = "Solstice", title = "The Dawn Cleric", role = ChampionRole.Support, difficulty = 1,
                weaponName = "Radiant Banner-Lance", attackType = AttackType.Melee, modelPath = "models/champions/solstice.glb",
                primary = Hex("#f8fafc"), secondary = Hex("#0369a1"), accent = Hex("#facc15"), emissive = Hex("#fef08a"),
                stats = new ChampionStats { maxHp = 660.0f, hpRegen = 8.5f, maxMana = 430.0f, manaRegen = 9.0f, attackDamage = 58.0f, abilityPower = 42.0f, armor = 36.0f, magicResist = 36.0f, attackSpeed = 0.68f, attackRange = 3.2f, moveSpeed = 5.5f, critChance = 0.0f, hpPerLevel = 90.0f, manaPerLevel = 54.0f, adPerLevel = 2.6f, apPerLevel = 2.2f, armorPerLevel = 3.6f, mrPerLevel = 1.8f },
                passive = new PassiveSpec { name = "Dawnlight Aura", description = "Striking an enemy grants Solstice and the nearest ally a 40 HP light barrier.", effectType = "dawn_barrier", value = 40.0f, iconPath = "icons/abilities/solstice_P.png" },
                q = new AbilitySpec { key = AbilityKey.Q, name = "Dawn Piercer", description = "Thrust the Radiant Banner-Lance in a beam of light, stunning the first foe.", kind = AbilityKind.Skillshot, damageType = DamageType.Magic, baseDamage = 85.0f, scalingStat = "ap", scalingRatio = 0.7f, cooldown = 6.5f, manaCost = 45.0f, range = 9.5f, radius = 1.4f, duration = 0.4f, projectileSpeed = 24.0f, cc = new CrowdControlSpec { type = CrowdControlType.Stun, duration = 1.1f, strength = 0.0f }, vfxColor = Hex("#facc15"), iconPath = "icons/abilities/solstice_Q.png" },
                w = new AbilitySpec { key = AbilityKey.W, name = "Aegis Banner", description = "Plant a golden banner that shields nearby allies and boosts attack speed.", kind = AbilityKind.Shield, damageType = DamageType.Utility, baseDamage = 155.0f, scalingStat = "hp", scalingRatio = 0.12f, cooldown = 11.0f, manaCost = 55.0f, range = 6.0f, radius = 5.0f, duration = 3.5f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#fef08a"), iconPath = "icons/abilities/solstice_W.png" },
                e = new AbilitySpec { key = AbilityKey.E, name = "Vanguard Charge", description = "Dash forward with lance lowered, damaging enemies and rallying allies.", kind = AbilityKind.Dash, damageType = DamageType.Physical, baseDamage = 75.0f, scalingStat = "ad", scalingRatio = 0.65f, cooldown = 9.5f, manaCost = 50.0f, range = 8.0f, radius = 2.4f, duration = 0.4f, projectileSpeed = 0.0f, cc = new CrowdControlSpec(), vfxColor = Hex("#38bdf8"), iconPath = "icons/abilities/solstice_E.png" },
                r = new AbilitySpec { key = AbilityKey.R, name = "Solar Sanctuary", description = "Call down a blinding dome of dawnlight that heals allies and knocks up enemies.", kind = AbilityKind.Aoe, damageType = DamageType.Magic, baseDamage = 220.0f, scalingStat = "ap", scalingRatio = 0.9f, cooldown = 65.0f, manaCost = 110.0f, range = 9.0f, radius = 6.0f, duration = 1.2f, projectileSpeed = 0.0f, cc = new CrowdControlSpec { type = CrowdControlType.Knockup, duration = 1.1f, strength = 0.0f }, vfxColor = Hex("#fde047"), iconPath = "icons/abilities/solstice_R.png" },
            });
            return list;
        }
    }
}
