using System.Collections.Generic;
using ConvoyRift.Data;
using UnityEngine;

namespace ConvoyRift.Gameplay
{
    public class InventorySlot
    {
        public ShopItem item;
        public int count;
        public bool Empty { get { return item == null || count <= 0; } }
    }

    class PotionTick
    {
        public float hpPerSec, manaPerSec, remaining;
    }

    /// <summary>
    /// 6 item slots + 2 smaller dedicated potion slots (Health, Mana).
    /// Supports flat and percentage items, the Overdrive Capacitor ramp passive,
    /// and modest clutch potions (20% max HP / 22% max Mana over 6 seconds).
    /// </summary>
    public class ItemInventory : MonoBehaviour
    {
        public ChampionController owner;
        public readonly InventorySlot[] slots = new InventorySlot[ItemDatabase.InventorySize];
        public readonly InventorySlot[] potions = new InventorySlot[ItemDatabase.PotionSlotCount];
        readonly List<PotionTick> active = new List<PotionTick>();

        public int gold = ItemDatabase.StartingGold;
        public int rampStacks;
        public float timeSinceAttack = 99f;

        // Aggregated bonuses
        public float bonusAd, bonusAp, bonusHp, bonusMana, bonusArmor, bonusMr;
        public float attackSpeedPct, moveSpeedFlat, moveSpeedPct;
        public float armorPenPct, magicPenPct, lifestealPct, omnivampPct;
        public float hpRegen, manaRegen;
        public float adPct, apPct, armorPct, mrPct, maxHpPct;
        public bool hasRamp;

        void Awake()
        {
            for (int i = 0; i < slots.Length; i++) slots[i] = new InventorySlot();
            for (int i = 0; i < potions.Length; i++) potions[i] = new InventorySlot();
        }

        public bool Buy(string itemId)
        {
            var item = ItemDatabase.Get(itemId);
            if (item == null || gold < item.cost) return false;
            if (item.consumable)
            {
                int idx = item.id == ItemDatabase.HealthPotionId ? 0 : 1;
                var s = potions[idx];
                if (!s.Empty && s.count >= item.maxStack) return false;
                s.item = item;
                s.count++;
                gold -= item.cost;
                return true;
            }
            for (int i = 0; i < slots.Length; i++)
            {
                if (slots[i].Empty)
                {
                    slots[i].item = item;
                    slots[i].count = 1;
                    gold -= item.cost;
                    Recompute();
                    return true;
                }
            }
            return false;
        }

        public bool Sell(int index)
        {
            if (index < 0 || index >= slots.Length || slots[index].Empty) return false;
            gold += Mathf.RoundToInt(slots[index].item.cost * 0.7f);
            slots[index].item = null;
            slots[index].count = 0;
            Recompute();
            return true;
        }

        public bool UsePotion(int index)
        {
            if (owner == null || index < 0 || index >= potions.Length || potions[index].Empty || !owner.alive) return false;
            var item = potions[index].item;
            var u = item.use;
            if (u == null) return false;
            float dur = Mathf.Max(0.1f, u.duration);
            active.Add(new PotionTick
            {
                hpPerSec = (u.healOverTime + u.healOverTimePct * owner.maxHp + u.healInstant) / dur,
                manaPerSec = (u.manaOverTime + u.manaOverTimePct * owner.maxMana) / dur,
                remaining = dur
            });
            potions[index].count--;
            if (potions[index].count <= 0) { potions[index].item = null; potions[index].count = 0; }
            return true;
        }

        public void OnAutoAttack()
        {
            timeSinceAttack = 0f;
            if (hasRamp) rampStacks = Mathf.Min(8, rampStacks + 1);
        }

        void Update()
        {
            float dt = Time.deltaTime;
            timeSinceAttack += dt;
            if (hasRamp && rampStacks > 0 && timeSinceAttack > 4f) rampStacks = 0;
            for (int i = active.Count - 1; i >= 0; i--)
            {
                var p = active[i];
                float step = Mathf.Min(dt, p.remaining);
                if (owner != null && owner.alive)
                {
                    owner.hp = Mathf.Min(owner.maxHp, owner.hp + p.hpPerSec * step);
                    owner.mana = Mathf.Min(owner.maxMana, owner.mana + p.manaPerSec * step);
                }
                p.remaining -= step;
                if (p.remaining <= 0f) active.RemoveAt(i);
            }
        }

        public float AttackSpeedMultiplier
        {
            get
            {
                float m = 1f + attackSpeedPct;
                if (hasRamp && rampStacks > 0) m *= 1f + 0.08f * rampStacks;
                return m;
            }
        }

        public void Recompute()
        {
            bonusAd = bonusAp = bonusHp = bonusMana = bonusArmor = bonusMr = 0f;
            attackSpeedPct = moveSpeedFlat = moveSpeedPct = 0f;
            armorPenPct = magicPenPct = lifestealPct = omnivampPct = 0f;
            hpRegen = manaRegen = 0f;
            adPct = apPct = armorPct = mrPct = maxHpPct = 0f;
            hasRamp = false;
            foreach (var s in slots)
            {
                if (s.Empty) continue;
                var st = s.item.stats;
                bonusAd += st.ad; bonusAp += st.ap; bonusHp += st.maxHp; bonusMana += st.maxMana;
                bonusArmor += st.armor; bonusMr += st.mr;
                attackSpeedPct += st.attackSpeedPct;
                moveSpeedFlat += st.moveSpeed; moveSpeedPct += st.moveSpeedPct;
                // Penetration stacks multiplicatively, capped at 60%.
                armorPenPct = 1f - (1f - armorPenPct) * (1f - st.armorPenPct);
                magicPenPct = 1f - (1f - magicPenPct) * (1f - st.magicPenPct);
                lifestealPct += st.lifestealPct; omnivampPct += st.omnivampPct;
                hpRegen += st.hpRegen; manaRegen += st.manaRegen;
                adPct += st.adPct; apPct += st.apPct; armorPct += st.armorPct; mrPct += st.mrPct; maxHpPct += st.maxHpPct;
                if (s.item.rampPassive) hasRamp = true;
            }
            armorPenPct = Mathf.Min(0.6f, armorPenPct);
            magicPenPct = Mathf.Min(0.6f, magicPenPct);
            if (owner != null) owner.RefreshStats();
        }
    }
}
