class_name ItemData
extends RefCounted
## Convoy Rift item shop catalog, ported 1:1 from src/data/items.ts.
## Includes flat and percentage-based items plus the modest clutch potions.
## Inventory: 6 equipment slots + 2 dedicated potion slots (Health, Mana).

const INVENTORY_SIZE := 6
const POTION_SLOT_COUNT := 2
const HEALTH_POTION_ID := "health_potion"
const MANA_POTION_ID := "mana_potion"

const ITEMS := [
	{"id": "zeal_blades", "name": "Zeal Blades", "category": "attack_speed", "cost": 900, "description": "+30% Attack Speed, +15 Attack Damage.", "stats": {"attackSpeedPct": 0.30, "ad": 15}, "consumable": false, "maxStack": 1, "color": "#facc15"},
	{"id": "titan_plate", "name": "Titan Plate", "category": "health", "cost": 1000, "description": "+450 Max HP, +4 HP regen per second.", "stats": {"maxHp": 450, "hpRegen": 4}, "consumable": false, "maxStack": 1, "color": "#4ade80"},
	{"id": "aether_codex", "name": "Aether Codex", "category": "ability_power", "cost": 1050, "description": "+75 Ability Power, +150 Max Mana.", "stats": {"ap": 75, "maxMana": 150}, "consumable": false, "maxStack": 1, "color": "#60a5fa"},
	{"id": "aegis_bastion", "name": "Aegis Bastion", "category": "defense", "cost": 1100, "description": "+40 Armor, +40 Magic Resist, +150 Max HP.", "stats": {"armor": 40, "mr": 40, "maxHp": 150}, "consumable": false, "maxStack": 1, "color": "#94a3b8"},
	{"id": "rift_piercer", "name": "Rift Piercer", "category": "penetration", "cost": 1200, "description": "+35 Attack Damage, +25% Armor Penetration, +25% Magic Penetration.", "stats": {"ad": 35, "armorPenPct": 0.25, "magicPenPct": 0.25}, "consumable": false, "maxStack": 1, "color": "#f97316"},
	{"id": "windstrider_boots", "name": "Windstrider Boots", "category": "movement", "cost": 700, "description": "+3.2 Move Speed, +10% Attack Speed.", "stats": {"moveSpeed": 3.2, "attackSpeedPct": 0.10}, "consumable": false, "maxStack": 1, "color": "#2dd4bf"},
	{"id": "crimson_siphon", "name": "Crimson Siphon", "category": "sustain", "cost": 1250, "description": "+30 Attack Damage, +18% Lifesteal, +15% Omnivamp.", "stats": {"ad": 30, "lifestealPct": 0.18, "omnivampPct": 0.15}, "consumable": false, "maxStack": 1, "color": "#ef4444"},
	{"id": "overdrive_capacitor", "name": "Overdrive Capacitor", "category": "ramp_attack_speed", "cost": 1150, "description": "+20% Attack Speed, +10 Attack Damage. Passive: each auto-attack grants +8% Attack Speed (max 8 stacks = +64%), decaying after 4s without attacking.", "stats": {"attackSpeedPct": 0.20, "ad": 10}, "consumable": false, "maxStack": 1, "passive": {"id": "ramp_attack_speed", "perStackPct": 0.08, "maxStacks": 8, "decayAfterSec": 4}, "color": "#a78bfa"},
	{"id": "bulwark_weave", "name": "Bulwark Weave", "category": "defense", "cost": 1050, "description": "+18% Armor, +12% Magic Resist. Percentage defense scales with your own armor, so tanks and fighters gain the most.", "stats": {"armorPct": 0.18, "mrPct": 0.12}, "consumable": false, "maxStack": 1, "color": "#cbd5e1"},
	{"id": "colossus_heart", "name": "Colossus Heart", "category": "health", "cost": 1100, "description": "+15% Max HP, +3 HP regen per second. Percentage health scales with your own max HP.", "stats": {"maxHpPct": 0.15, "hpRegen": 3}, "consumable": false, "maxStack": 1, "color": "#86efac"},
	{"id": "bloodletter_edge", "name": "Bloodletter Edge", "category": "attack_speed", "cost": 1150, "description": "+16% Attack Damage, +8% Attack Speed. Percentage attack scales with your own AD.", "stats": {"adPct": 0.16, "attackSpeedPct": 0.08}, "consumable": false, "maxStack": 1, "color": "#fb7185"},
	{"id": "arcane_amplifier", "name": "Arcane Amplifier", "category": "ability_power", "cost": 1150, "description": "+20% Ability Power. Percentage AP scales with your own ability power, so mages and supports gain the most.", "stats": {"apPct": 0.20}, "consumable": false, "maxStack": 1, "color": "#818cf8"},
	{"id": "phase_needle", "name": "Phase Needle", "category": "penetration", "cost": 1000, "description": "+18% Piercing Damage (armor & magic penetration), +12 Attack Damage.", "stats": {"armorPenPct": 0.18, "magicPenPct": 0.18, "ad": 12}, "consumable": false, "maxStack": 1, "color": "#fdba74"},
	{"id": "gale_treads", "name": "Gale Treads", "category": "movement", "cost": 750, "description": "+12% Move Speed, +1.0 Move Speed.", "stats": {"moveSpeedPct": 0.12, "moveSpeed": 1.0}, "consumable": false, "maxStack": 1, "color": "#5eead4"},
	{"id": "tempest_coil", "name": "Tempest Coil", "category": "attack_speed", "cost": 950, "description": "+24% Attack Speed.", "stats": {"attackSpeedPct": 0.24}, "consumable": false, "maxStack": 1, "color": "#fde047"},
	{"id": "health_potion", "name": "Healing Potion", "category": "consumable", "cost": 50, "description": "Restores 20% of Max HP over 6 seconds - a modest clutch heal to disengage or turn a close fight. Stacks up to 5 in the Health Potion slot (7).", "stats": {}, "consumable": true, "maxStack": 5, "use": {"healOverTimePct": 0.20, "duration": 6}, "color": "#22c55e"},
	{"id": "mana_potion", "name": "Mana Potion", "category": "consumable", "cost": 50, "description": "Restores 22% of Max Mana over 6 seconds. Stacks up to 5 in the Mana Potion slot (8).", "stats": {}, "consumable": true, "maxStack": 5, "use": {"manaOverTimePct": 0.22, "duration": 6}, "color": "#3b82f6"},
]


static func get_item(id: String) -> Dictionary:
	for it in ITEMS:
		if it["id"] == id:
			return it
	return {}


static func equipment() -> Array:
	var out: Array = []
	for it in ITEMS:
		if not it["consumable"]:
			out.append(it)
	return out


static func icon_path(id: String) -> String:
	if id == HEALTH_POTION_ID:
		return "res://assets/icons/abilities/item_health_potion.png"
	if id == MANA_POTION_ID:
		return "res://assets/icons/abilities/item_mana_potion.png"
	return ""
