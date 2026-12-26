using System;
using System.Collections.Generic;

namespace ConvoyRift.Data
{
    public enum ItemCategory { AttackSpeed, Health, AbilityPower, Defense, Penetration, Movement, Sustain, RampAttackSpeed, Consumable }

    [Serializable]
    public class ItemStats
    {
        public float ad, ap, maxHp, maxMana, armor, mr;
        public float attackSpeedPct, moveSpeed;
        public float armorPenPct, magicPenPct, lifestealPct, omnivampPct;
        public float hpRegen, manaRegen;
        /// <summary>Percentage bonuses (0.15 = +15%) applied to the champion's base + level-scaled stat.</summary>
        public float adPct, apPct, armorPct, mrPct, maxHpPct, moveSpeedPct;
    }

    [Serializable]
    public class ConsumableEffect
    {
        public float healInstant, healOverTime, manaOverTime;
        public float healOverTimePct, manaOverTimePct;
        public float duration;
    }

    [Serializable]
    public class ShopItem
    {
        public string id, name, description, color;
        public ItemCategory category;
        public int cost;
        public ItemStats stats = new ItemStats();
        public bool consumable;
        public int maxStack = 1;
        public bool rampPassive;
        public float rampPerStackPct, rampDecayAfterSec;
        public int rampMaxStacks;
        public ConsumableEffect use;
    }

    /// <summary>Shop catalog ported 1:1 from src/data/items.ts, including percentage items and 6 + 2 inventory layout.</summary>
    public static class ItemDatabase
    {
        public const int InventorySize = 6;
        /// <summary>Dedicated potion slots: 0 = Health Potion (key 7), 1 = Mana Potion (key 8).</summary>
        public const int PotionSlotCount = 2;
        public const string HealthPotionId = "health_potion";
        public const string ManaPotionId = "mana_potion";
        public const int StartingGold = 500;

        static readonly List<ShopItem> items = Build();
        public static IReadOnlyList<ShopItem> All { get { return items; } }

        public static ShopItem Get(string id)
        {
            for (int i = 0; i < items.Count; i++) if (items[i].id == id) return items[i];
            return null;
        }

        static List<ShopItem> Build()
        {
            var list = new List<ShopItem>();

            list.Add(new ShopItem { id = "zeal_blades", name = "Zeal Blades", category = ItemCategory.AttackSpeed, cost = 900, description = "+30% Attack Speed, +15 Attack Damage.", stats = new ItemStats { ad = 15.0f, attackSpeedPct = 0.3f }, consumable = false, maxStack = 1, color = "#facc15" });
            list.Add(new ShopItem { id = "titan_plate", name = "Titan Plate", category = ItemCategory.Health, cost = 1000, description = "+450 Max HP, +4 HP regen per second.", stats = new ItemStats { maxHp = 450.0f, hpRegen = 4.0f }, consumable = false, maxStack = 1, color = "#4ade80" });
            list.Add(new ShopItem { id = "aether_codex", name = "Aether Codex", category = ItemCategory.AbilityPower, cost = 1050, description = "+75 Ability Power, +150 Max Mana.", stats = new ItemStats { ap = 75.0f, maxMana = 150.0f }, consumable = false, maxStack = 1, color = "#60a5fa" });
            list.Add(new ShopItem { id = "aegis_bastion", name = "Aegis Bastion", category = ItemCategory.Defense, cost = 1100, description = "+40 Armor, +40 Magic Resist, +150 Max HP.", stats = new ItemStats { maxHp = 150.0f, armor = 40.0f, mr = 40.0f }, consumable = false, maxStack = 1, color = "#94a3b8" });
            list.Add(new ShopItem { id = "rift_piercer", name = "Rift Piercer", category = ItemCategory.Penetration, cost = 1200, description = "+35 Attack Damage, +25% Armor Penetration, +25% Magic Penetration.", stats = new ItemStats { ad = 35.0f, armorPenPct = 0.25f, magicPenPct = 0.25f }, consumable = false, maxStack = 1, color = "#f97316" });
            list.Add(new ShopItem { id = "windstrider_boots", name = "Windstrider Boots", category = ItemCategory.Movement, cost = 700, description = "+3.2 Move Speed, +10% Attack Speed.", stats = new ItemStats { attackSpeedPct = 0.1f, moveSpeed = 3.2f }, consumable = false, maxStack = 1, color = "#2dd4bf" });
            list.Add(new ShopItem { id = "crimson_siphon", name = "Crimson Siphon", category = ItemCategory.Sustain, cost = 1250, description = "+30 Attack Damage, +18% Lifesteal, +15% Omnivamp.", stats = new ItemStats { ad = 30.0f, lifestealPct = 0.18f, omnivampPct = 0.15f }, consumable = false, maxStack = 1, color = "#ef4444" });
            list.Add(new ShopItem { id = "overdrive_capacitor", name = "Overdrive Capacitor", category = ItemCategory.RampAttackSpeed, cost = 1150, description = "+20% Attack Speed, +10 Attack Damage. Passive: each auto-attack grants +8% Attack Speed (max 8 stacks = +64%), decaying after 4s without attacking.", stats = new ItemStats { ad = 10.0f, attackSpeedPct = 0.2f }, consumable = false, maxStack = 1, color = "#a78bfa", rampPassive = true, rampPerStackPct = 0.08f, rampMaxStacks = 8, rampDecayAfterSec = 4.0f });
            list.Add(new ShopItem { id = "bulwark_weave", name = "Bulwark Weave", category = ItemCategory.Defense, cost = 1050, description = "+18% Armor, +12% Magic Resist. Percentage defense scales with your own armor, so tanks and fighters gain the most.", stats = new ItemStats { armorPct = 0.18f, mrPct = 0.12f }, consumable = false, maxStack = 1, color = "#cbd5e1" });
            list.Add(new ShopItem { id = "colossus_heart", name = "Colossus Heart", category = ItemCategory.Health, cost = 1100, description = "+15% Max HP, +3 HP regen per second. Percentage health scales with your own max HP.", stats = new ItemStats { hpRegen = 3.0f, maxHpPct = 0.15f }, consumable = false, maxStack = 1, color = "#86efac" });
            list.Add(new ShopItem { id = "bloodletter_edge", name = "Bloodletter Edge", category = ItemCategory.AttackSpeed, cost = 1150, description = "+16% Attack Damage, +8% Attack Speed. Percentage attack scales with your own AD.", stats = new ItemStats { attackSpeedPct = 0.08f, adPct = 0.16f }, consumable = false, maxStack = 1, color = "#fb7185" });
            list.Add(new ShopItem { id = "arcane_amplifier", name = "Arcane Amplifier", category = ItemCategory.AbilityPower, cost = 1150, description = "+20% Ability Power. Percentage AP scales with your own ability power, so mages and supports gain the most.", stats = new ItemStats { apPct = 0.2f }, consumable = false, maxStack = 1, color = "#818cf8" });
            list.Add(new ShopItem { id = "phase_needle", name = "Phase Needle", category = ItemCategory.Penetration, cost = 1000, description = "+18% Piercing Damage (armor & magic penetration), +12 Attack Damage.", stats = new ItemStats { ad = 12.0f, armorPenPct = 0.18f, magicPenPct = 0.18f }, consumable = false, maxStack = 1, color = "#fdba74" });
            list.Add(new ShopItem { id = "gale_treads", name = "Gale Treads", category = ItemCategory.Movement, cost = 750, description = "+12% Move Speed, +1.0 Move Speed.", stats = new ItemStats { moveSpeed = 1.0f, moveSpeedPct = 0.12f }, consumable = false, maxStack = 1, color = "#5eead4" });
            list.Add(new ShopItem { id = "tempest_coil", name = "Tempest Coil", category = ItemCategory.AttackSpeed, cost = 950, description = "+24% Attack Speed.", stats = new ItemStats { attackSpeedPct = 0.24f }, consumable = false, maxStack = 1, color = "#fde047" });
            list.Add(new ShopItem { id = "health_potion", name = "Healing Potion", category = ItemCategory.Consumable, cost = 50, description = "Restores 20% of Max HP over 6 seconds - a modest clutch heal to disengage or turn a close fight. Stacks up to 5 in the Health Potion slot (7).", stats = new ItemStats {  }, consumable = true, maxStack = 5, color = "#22c55e", use = new ConsumableEffect { healInstant = 0.0f, healOverTime = 0.0f, manaOverTime = 0.0f, healOverTimePct = 0.2f, manaOverTimePct = 0.0f, duration = 6.0f } });
            list.Add(new ShopItem { id = "mana_potion", name = "Mana Potion", category = ItemCategory.Consumable, cost = 50, description = "Restores 22% of Max Mana over 6 seconds. Stacks up to 5 in the Mana Potion slot (8).", stats = new ItemStats {  }, consumable = true, maxStack = 5, color = "#3b82f6", use = new ConsumableEffect { healInstant = 0.0f, healOverTime = 0.0f, manaOverTime = 0.0f, healOverTimePct = 0.0f, manaOverTimePct = 0.22f, duration = 6.0f } });
            return list;
        }
    }
}
