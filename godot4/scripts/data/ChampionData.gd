class_name ChampionData
extends RefCounted
## Convoy Rift champion roster, ported 1:1 from the web build
## (src/data/champions.ts base stats and kits, src/game/ChampionCatalog.ts class growth).
## Growth is class-based and applies for levels 2..MAX_LEVEL (level 15 cap).

const MAX_LEVEL := 15

const CLASS_GROWTH := {
	"Fighter": {"hp": 98, "mana": 40, "ad": 3.8, "ap": 0.4, "armor": 4.0, "mr": 1.9},
	"Assassin": {"hp": 88, "mana": 38, "ad": 4.2, "ap": 0.9, "armor": 3.4, "mr": 1.6},
	"Tank": {"hp": 108, "mana": 40, "ad": 3.0, "ap": 0.4, "armor": 4.6, "mr": 2.2},
	"Mage": {"hp": 84, "mana": 58, "ad": 2.4, "ap": 3.2, "armor": 3.2, "mr": 1.7},
	"Marksman": {"hp": 86, "mana": 36, "ad": 4.0, "ap": 0.3, "armor": 3.3, "mr": 1.5},
	"Support": {"hp": 90, "mana": 54, "ad": 2.6, "ap": 2.2, "armor": 3.6, "mr": 1.8},
}

const CHAMPIONS := [
	{
		"id": "kaelen", "name": "Kaelen", "title": "The Sunblade Vanguard", "role": "Fighter", "difficulty": 1,
		"model": "res://assets/models/champions/kaelen.glb",
		"attack_type": "melee", "weapon": "Twin Solar Greatswords",
		"palette": {"primary": "#d97706", "secondary": "#991b1b", "accent": "#fde047", "emissive": "#f59e0b"},
		"stats": {"maxHp": 680, "hpRegen": 8, "maxMana": 320, "manaRegen": 6, "attackDamage": 68, "abilityPower": 0, "armor": 36, "magicResist": 32, "attackSpeed": 0.72, "attackRange": 2.8, "moveSpeed": 5.6, "critChance": 0.05},
		"passive": {"name": "Solar Flare Edge", "description": "Every 3rd attack ignites the target for bonus magic damage.", "effect": "on_hit_burn", "value": 35},
		"abilities": {
			"Q": {"name": "Sunfire Cleave", "description": "Sweep both greatswords in a blazing arc, dealing heavy physical damage.", "kind": "cone", "damage_type": "physical", "damage": 90, "scaling_stat": "ad", "ratio": 0.85, "cooldown": 5.5, "mana": 40, "range": 4.5, "radius": 3.5, "duration": 0.3, "speed": 0, "color": "#f59e0b"},
			"W": {"name": "Radiant Aegis", "description": "Channel solar armor, gaining a shield and brief movement speed.", "kind": "shield", "damage_type": "utility", "damage": 120, "scaling_stat": "hp", "ratio": 0.12, "cooldown": 11, "mana": 50, "range": 0, "radius": 2.2, "duration": 3, "speed": 0, "color": "#fde047"},
			"E": {"name": "Blazing Cyclone", "description": "Dash forward while spinning both blades, damaging all enemies passed.", "kind": "dash", "damage_type": "physical", "damage": 75, "scaling_stat": "ad", "ratio": 0.7, "cooldown": 8.5, "mana": 45, "range": 7.5, "radius": 2.4, "duration": 0.45, "speed": 0, "color": "#fb923c"},
			"R": {"name": "Supernova Descent", "description": "Leap high and slam down with twin sunblades, knocking up and scorching an area.", "kind": "aoe", "damage_type": "physical", "damage": 240, "scaling_stat": "ad", "ratio": 1.15, "cooldown": 55, "mana": 100, "range": 9, "radius": 5, "duration": 0.7, "speed": 0, "color": "#facc15", "cc": {"type": "knockup", "duration": 1, "strength": 0}},
		},
	},
	{
		"id": "vespera", "name": "Vespera", "title": "The Void Reaper", "role": "Assassin", "difficulty": 3,
		"model": "res://assets/models/champions/vespera.glb",
		"attack_type": "melee", "weapon": "Phase-Link Crescent Scythe",
		"palette": {"primary": "#4c1d95", "secondary": "#1e1b4b", "accent": "#e879f9", "emissive": "#c026d3"},
		"stats": {"maxHp": 600, "hpRegen": 6.5, "maxMana": 335, "manaRegen": 7, "attackDamage": 74, "abilityPower": 16, "armor": 32, "magicResist": 31, "attackSpeed": 0.82, "attackRange": 3.1, "moveSpeed": 6.1, "critChance": 0.1},
		"passive": {"name": "Reaper Threshold", "description": "Deals 18% bonus damage to enemies and monsters below 35% HP.", "effect": "execute_bonus", "value": 0.18},
		"abilities": {
			"Q": {"name": "Crescent Rift", "description": "Hurl a spinning void scythe blade that slices through targets.", "kind": "skillshot", "damage_type": "physical", "damage": 95, "scaling_stat": "ad", "ratio": 0.9, "cooldown": 5, "mana": 40, "range": 11, "radius": 1.2, "duration": 0.6, "speed": 22, "color": "#d946ef"},
			"W": {"name": "Phase Blink", "description": "Teleport instantly behind target point, empowering your next slash.", "kind": "blink", "damage_type": "magic", "damage": 65, "scaling_stat": "ad", "ratio": 0.5, "cooldown": 9, "mana": 45, "range": 8.5, "radius": 2, "duration": 0.15, "speed": 0, "color": "#a855f7"},
			"E": {"name": "Soul Tether", "description": "Snap a void chain that slows and pulls energy from nearby foes.", "kind": "aoe", "damage_type": "magic", "damage": 80, "scaling_stat": "ad", "ratio": 0.6, "cooldown": 10, "mana": 50, "range": 5.5, "radius": 3.5, "duration": 0.5, "speed": 0, "color": "#9333ea", "cc": {"type": "slow", "duration": 1.8, "strength": 0.4}},
			"R": {"name": "Eclipse Execution", "description": "Vanish into the rift and carve an X-slash for massive true execute damage.", "kind": "aoe", "damage_type": "true", "damage": 260, "scaling_stat": "ad", "ratio": 1.1, "cooldown": 60, "mana": 100, "range": 7, "radius": 4, "duration": 0.6, "speed": 0, "color": "#f0abfc"},
		},
	},
	{
		"id": "bramwell", "name": "Bramwell", "title": "The Iron Bastion", "role": "Tank", "difficulty": 1,
		"model": "res://assets/models/champions/bramwell.glb",
		"attack_type": "melee", "weapon": "Hydraulic Siege Hammer & Tower Shield",
		"palette": {"primary": "#475569", "secondary": "#1e293b", "accent": "#f59e0b", "emissive": "#fbbf24"},
		"stats": {"maxHp": 770, "hpRegen": 10, "maxMana": 320, "manaRegen": 6, "attackDamage": 60, "abilityPower": 0, "armor": 43, "magicResist": 38, "attackSpeed": 0.64, "attackRange": 2.6, "moveSpeed": 5.3, "critChance": 0},
		"passive": {"name": "Convoy Escort Plating", "description": "Nearby allied champions and transport trucks take 15% reduced damage.", "effect": "convoy_aura", "value": 0.15},
		"abilities": {
			"Q": {"name": "Hydraulic Slam", "description": "Crush the ground with the siege hammer, stunning enemies in front.", "kind": "cone", "damage_type": "physical", "damage": 85, "scaling_stat": "hp", "ratio": 0.08, "cooldown": 7, "mana": 45, "range": 4.5, "radius": 3, "duration": 0.35, "speed": 0, "color": "#f59e0b", "cc": {"type": "stun", "duration": 1.1, "strength": 0}},
			"W": {"name": "Bulwark Wall", "description": "Raise the hydraulic shield, granting a heavy barrier and armor boost.", "kind": "shield", "damage_type": "utility", "damage": 160, "scaling_stat": "hp", "ratio": 0.16, "cooldown": 12, "mana": 50, "range": 0, "radius": 3, "duration": 3.5, "speed": 0, "color": "#38bdf8"},
			"E": {"name": "Ramming Charge", "description": "Surge forward with shield raised, knocking up the first enemy or monster hit.", "kind": "dash", "damage_type": "physical", "damage": 70, "scaling_stat": "hp", "ratio": 0.07, "cooldown": 10, "mana": 55, "range": 8, "radius": 2.2, "duration": 0.45, "speed": 0, "color": "#94a3b8", "cc": {"type": "knockup", "duration": 0.8, "strength": 0}},
			"R": {"name": "Tectonic Overdrive", "description": "Unleash a massive seismic fissure down the lane, stunning and shattering armor.", "kind": "beam", "damage_type": "magic", "damage": 210, "scaling_stat": "hp", "ratio": 0.14, "cooldown": 65, "mana": 100, "range": 13, "radius": 3.2, "duration": 0.8, "speed": 0, "color": "#fbbf24", "cc": {"type": "stun", "duration": 1.5, "strength": 0}},
		},
	},
	{
		"id": "sera", "name": "Sera", "title": "The Astral Weaver", "role": "Mage", "difficulty": 2,
		"model": "res://assets/models/champions/sera.glb",
		"attack_type": "ranged", "weapon": "Orbiting Starlight Grimoire & Prism Staff",
		"palette": {"primary": "#0284c7", "secondary": "#172554", "accent": "#7dd3fc", "emissive": "#38bdf8"},
		"stats": {"maxHp": 590, "hpRegen": 5.5, "maxMana": 480, "manaRegen": 10, "attackDamage": 50, "abilityPower": 66, "armor": 32, "magicResist": 33, "attackSpeed": 0.68, "attackRange": 10.5, "moveSpeed": 5.5, "critChance": 0},
		"passive": {"name": "Astral Echo", "description": "Every 3rd spell casts a bonus star bolt for 40% magic damage.", "effect": "spell_echo", "value": 0.4},
		"abilities": {
			"Q": {"name": "Comet Lance", "description": "Launch a radiant starlight bolt that explodes on first impact.", "kind": "skillshot", "damage_type": "magic", "damage": 100, "scaling_stat": "ap", "ratio": 0.8, "cooldown": 4.5, "mana": 45, "range": 14, "radius": 1.4, "duration": 0.7, "speed": 24, "color": "#38bdf8"},
			"W": {"name": "Constellation Snare", "description": "Weave a star ring on the ground that roots all enemies caught inside.", "kind": "aoe", "damage_type": "magic", "damage": 85, "scaling_stat": "ap", "ratio": 0.65, "cooldown": 10.5, "mana": 60, "range": 12, "radius": 3.4, "duration": 0.5, "speed": 0, "color": "#818cf8", "cc": {"type": "root", "duration": 1.5, "strength": 0}},
			"E": {"name": "Prism Orbit", "description": "Summon 3 starlight orbs that orbit Sera and blast nearby threats.", "kind": "orbit", "damage_type": "magic", "damage": 110, "scaling_stat": "ap", "ratio": 0.7, "cooldown": 9, "mana": 55, "range": 5, "radius": 4.2, "duration": 3.5, "speed": 0, "color": "#7dd3fc"},
			"R": {"name": "Starfall Barrage", "description": "Call down a devastating celestial beam from orbit across a wide zone.", "kind": "aoe", "damage_type": "magic", "damage": 290, "scaling_stat": "ap", "ratio": 1.1, "cooldown": 60, "mana": 110, "range": 16, "radius": 5.5, "duration": 1, "speed": 0, "color": "#bae6fd"},
		},
	},
	{
		"id": "jettrix", "name": "Jettrix", "title": "The Railgun Ace", "role": "Marksman", "difficulty": 2,
		"model": "res://assets/models/champions/jettrix.glb",
		"attack_type": "ranged", "weapon": "Twin-Barrel Rail Carbine",
		"palette": {"primary": "#1f2937", "secondary": "#111827", "accent": "#84cc16", "emissive": "#a3e635"},
		"stats": {"maxHp": 600, "hpRegen": 6, "maxMana": 330, "manaRegen": 7.5, "attackDamage": 68, "abilityPower": 0, "armor": 32, "magicResist": 30, "attackSpeed": 0.88, "attackRange": 11.5, "moveSpeed": 5.7, "critChance": 0.15},
		"passive": {"name": "Hyper-Velocity Slugs", "description": "Critical strikes pierce through the target and deal 20% bonus damage to monsters.", "effect": "pierce_crit", "value": 0.2},
		"abilities": {
			"Q": {"name": "Rail Piercer", "description": "Fire an electromagnetic slug that pierces every unit in a line.", "kind": "skillshot", "damage_type": "physical", "damage": 105, "scaling_stat": "ad", "ratio": 0.95, "cooldown": 5.5, "mana": 45, "range": 15, "radius": 1, "duration": 0.4, "speed": 32, "color": "#a3e635"},
			"W": {"name": "Overclock Thrusters", "description": "Boost attack speed by 45% and movement speed for 4 seconds.", "kind": "buff", "damage_type": "utility", "damage": 0, "scaling_stat": "ad", "ratio": 0, "cooldown": 11, "mana": 40, "range": 0, "radius": 2, "duration": 4, "speed": 0, "color": "#bef264"},
			"E": {"name": "Recoil Vault", "description": "Jet-dash away while firing a concussion blast that slows pursuers.", "kind": "dash", "damage_type": "physical", "damage": 60, "scaling_stat": "ad", "ratio": 0.5, "cooldown": 9.5, "mana": 45, "range": 7, "radius": 2.5, "duration": 0.35, "speed": 0, "color": "#4ade80", "cc": {"type": "slow", "duration": 1.5, "strength": 0.35}},
			"R": {"name": "Ion Cannon Lock", "description": "Charge and blast a gigantic railgun beam down the lane, obliterating lines.", "kind": "beam", "damage_type": "physical", "damage": 280, "scaling_stat": "ad", "ratio": 1.25, "cooldown": 60, "mana": 100, "range": 20, "radius": 2.2, "duration": 0.7, "speed": 0, "color": "#84cc16"},
		},
	},
	{
		"id": "mordekai", "name": "Mordekai", "title": "The Cinder Warden", "role": "Tank", "difficulty": 2,
		"model": "res://assets/models/champions/mordekai.glb",
		"attack_type": "melee", "weapon": "Molten Chain Flail",
		"palette": {"primary": "#ea580c", "secondary": "#1c1917", "accent": "#fb923c", "emissive": "#f97316"},
		"stats": {"maxHp": 755, "hpRegen": 9.5, "maxMana": 310, "manaRegen": 6, "attackDamage": 62, "abilityPower": 12, "armor": 42, "magicResist": 37, "attackSpeed": 0.66, "attackRange": 3.4, "moveSpeed": 5.35, "critChance": 0},
		"passive": {"name": "Slag Carapace", "description": "Attackers take 18 magic burn damage when striking Mordekai.", "effect": "molten_thorns", "value": 18},
		"abilities": {
			"Q": {"name": "Cinder Hook", "description": "Whip the molten flail forward, yanking the first target hit and stunning briefly.", "kind": "skillshot", "damage_type": "magic", "damage": 90, "scaling_stat": "hp", "ratio": 0.08, "cooldown": 9, "mana": 55, "range": 11.5, "radius": 1.3, "duration": 0.5, "speed": 22, "color": "#f97316", "cc": {"type": "stun", "duration": 0.9, "strength": 0}},
			"W": {"name": "Furnace Core", "description": "Ignite an aura of magma around Mordekai, burning nearby monsters and heroes.", "kind": "orbit", "damage_type": "magic", "damage": 115, "scaling_stat": "hp", "ratio": 0.1, "cooldown": 9.5, "mana": 45, "range": 4.5, "radius": 4.5, "duration": 4, "speed": 0, "color": "#ea580c"},
			"E": {"name": "Magma Sweep", "description": "Swing the heavy flail 360 degrees, slowing all surrounding foes.", "kind": "aoe", "damage_type": "physical", "damage": 85, "scaling_stat": "ad", "ratio": 0.7, "cooldown": 7.5, "mana": 40, "range": 0, "radius": 4.2, "duration": 0.4, "speed": 0, "color": "#fb923c", "cc": {"type": "slow", "duration": 1.5, "strength": 0.35}},
			"R": {"name": "Caldera Cage", "description": "Erupt a ring of volcanic pillars that traps enemies and explodes inward.", "kind": "aoe", "damage_type": "magic", "damage": 245, "scaling_stat": "hp", "ratio": 0.15, "cooldown": 65, "mana": 100, "range": 8, "radius": 5.5, "duration": 1.2, "speed": 0, "color": "#dc2626", "cc": {"type": "root", "duration": 1.6, "strength": 0}},
		},
	},
	{
		"id": "nyxia", "name": "Nyxia", "title": "The Mirror Blade", "role": "Assassin", "difficulty": 3,
		"model": "res://assets/models/champions/nyxia.glb",
		"attack_type": "melee", "weapon": "Dual Glass-Edge Katanas",
		"palette": {"primary": "#0f766e", "secondary": "#0f172a", "accent": "#5eead4", "emissive": "#2dd4bf"},
		"stats": {"maxHp": 595, "hpRegen": 6.5, "maxMana": 325, "manaRegen": 7, "attackDamage": 75, "abilityPower": 12, "armor": 32, "magicResist": 30, "attackSpeed": 0.86, "attackRange": 2.7, "moveSpeed": 6.15, "critChance": 0.12},
		"passive": {"name": "Shattered Reflection", "description": "Takedowns reset Dash cooldown and restore 20% max mana.", "effect": "dash_reset", "value": 0.2},
		"abilities": {
			"Q": {"name": "Mirror Cross-Slash", "description": "Deliver a rapid double katana strike in a narrow cone.", "kind": "cone", "damage_type": "physical", "damage": 95, "scaling_stat": "ad", "ratio": 0.9, "cooldown": 4.5, "mana": 35, "range": 4.2, "radius": 3, "duration": 0.25, "speed": 0, "color": "#2dd4bf"},
			"W": {"name": "Phantom Decoy", "description": "Leave a glass mirror clone that explodes after 1s while Nyxia dashes.", "kind": "dash", "damage_type": "magic", "damage": 80, "scaling_stat": "ad", "ratio": 0.65, "cooldown": 8, "mana": 45, "range": 8, "radius": 2.6, "duration": 0.35, "speed": 0, "color": "#5eead4"},
			"E": {"name": "Glass Kunai Fan", "description": "Throw razor mirror shards forward, slowing and marking targets.", "kind": "skillshot", "damage_type": "physical", "damage": 75, "scaling_stat": "ad", "ratio": 0.7, "cooldown": 6.5, "mana": 40, "range": 10.5, "radius": 1.5, "duration": 0.45, "speed": 25, "color": "#99f6e4", "cc": {"type": "slow", "duration": 1.2, "strength": 0.3}},
			"R": {"name": "Thousand Reflections", "description": "Blink rapidly between enemies in a zone, slicing them with mirrored strikes.", "kind": "aoe", "damage_type": "physical", "damage": 275, "scaling_stat": "ad", "ratio": 1.2, "cooldown": 55, "mana": 100, "range": 8.5, "radius": 5, "duration": 0.9, "speed": 0, "color": "#14b8a6"},
		},
	},
	{
		"id": "orin", "name": "Orin", "title": "The Storm Caller", "role": "Mage", "difficulty": 2,
		"model": "res://assets/models/champions/orin.glb",
		"attack_type": "ranged", "weapon": "Tesla Halberd",
		"palette": {"primary": "#2563eb", "secondary": "#1e293b", "accent": "#fde047", "emissive": "#60a5fa"},
		"stats": {"maxHp": 605, "hpRegen": 6, "maxMana": 465, "manaRegen": 9.5, "attackDamage": 52, "abilityPower": 68, "armor": 33, "magicResist": 34, "attackSpeed": 0.7, "attackRange": 9.5, "moveSpeed": 5.6, "critChance": 0},
		"passive": {"name": "Arc Conductor", "description": "Abilities chain lightning to up to 2 nearby enemies for 25% damage.", "effect": "chain_arc", "value": 0.25},
		"abilities": {
			"Q": {"name": "Volt Spear", "description": "Hurl a crackling bolt of lightning from the Tesla Halberd.", "kind": "skillshot", "damage_type": "magic", "damage": 95, "scaling_stat": "ap", "ratio": 0.78, "cooldown": 4.5, "mana": 45, "range": 13.5, "radius": 1.2, "duration": 0.5, "speed": 28, "color": "#60a5fa"},
			"W": {"name": "Static Surge", "description": "Discharge an electric pulse around Orin, silencing and damaging foes.", "kind": "aoe", "damage_type": "magic", "damage": 85, "scaling_stat": "ap", "ratio": 0.65, "cooldown": 10, "mana": 55, "range": 0, "radius": 4.2, "duration": 0.35, "speed": 0, "color": "#93c5fd", "cc": {"type": "silence", "duration": 1.2, "strength": 0}},
			"E": {"name": "Thunder Step", "description": "Transform into pure lightning and dash to target location.", "kind": "dash", "damage_type": "magic", "damage": 70, "scaling_stat": "ap", "ratio": 0.55, "cooldown": 9.5, "mana": 50, "range": 8.5, "radius": 2.2, "duration": 0.3, "speed": 0, "color": "#fde047"},
			"R": {"name": "Eye of the Tempest", "description": "Summon a raging thunderstorm over a target area that repeatedly strikes foes.", "kind": "aoe", "damage_type": "magic", "damage": 285, "scaling_stat": "ap", "ratio": 1.05, "cooldown": 62, "mana": 110, "range": 13, "radius": 5.8, "duration": 2, "speed": 0, "color": "#3b82f6", "cc": {"type": "slow", "duration": 2, "strength": 0.35}},
		},
	},
	{
		"id": "taliah", "name": "Taliah", "title": "The Thorn Empress", "role": "Support", "difficulty": 2,
		"model": "res://assets/models/champions/taliah.glb",
		"attack_type": "ranged", "weapon": "Living Briar Whip-Staff",
		"palette": {"primary": "#15803d", "secondary": "#422006", "accent": "#f43f5e", "emissive": "#4ade80"},
		"stats": {"maxHp": 635, "hpRegen": 7.5, "maxMana": 470, "manaRegen": 10.5, "attackDamage": 52, "abilityPower": 56, "armor": 34, "magicResist": 35, "attackSpeed": 0.68, "attackRange": 10, "moveSpeed": 5.55, "critChance": 0},
		"passive": {"name": "Verdant Pulse", "description": "Casting abilities heals Taliah and the nearest ally (or convoy) for 28 HP.", "effect": "heal_bloom", "value": 28},
		"abilities": {
			"Q": {"name": "Razor Vine", "description": "Lash out with a thorny whip-line that damages and slows targets.", "kind": "skillshot", "damage_type": "magic", "damage": 85, "scaling_stat": "ap", "ratio": 0.7, "cooldown": 5.5, "mana": 45, "range": 12.5, "radius": 1.4, "duration": 0.5, "speed": 22, "color": "#22c55e", "cc": {"type": "slow", "duration": 1.6, "strength": 0.35}},
			"W": {"name": "Blossom Canopy", "description": "Grant a soothing nature shield and heal burst to nearby allies.", "kind": "shield", "damage_type": "utility", "damage": 140, "scaling_stat": "ap", "ratio": 0.6, "cooldown": 10, "mana": 60, "range": 7, "radius": 4.5, "duration": 3, "speed": 0, "color": "#4ade80"},
			"E": {"name": "Briar Snare", "description": "Plant an erupting thorn patch that roots forest monsters and enemies.", "kind": "trap", "damage_type": "magic", "damage": 80, "scaling_stat": "ap", "ratio": 0.6, "cooldown": 11, "mana": 55, "range": 11, "radius": 3.2, "duration": 1, "speed": 0, "color": "#f43f5e", "cc": {"type": "root", "duration": 1.6, "strength": 0}},
			"R": {"name": "Overgrowth Sanctuary", "description": "Unleash a massive jungle bloom that knocks up enemies and heals allies.", "kind": "aoe", "damage_type": "magic", "damage": 200, "scaling_stat": "ap", "ratio": 0.85, "cooldown": 65, "mana": 110, "range": 10, "radius": 6, "duration": 1, "speed": 0, "color": "#10b981", "cc": {"type": "knockup", "duration": 1.2, "strength": 0}},
		},
	},
	{
		"id": "garrick", "name": "Garrick", "title": "The Timber Breaker", "role": "Fighter", "difficulty": 1,
		"model": "res://assets/models/champions/garrick.glb",
		"attack_type": "melee", "weapon": "Rocket-Powered Twin Battleaxes",
		"palette": {"primary": "#b91c1c", "secondary": "#292524", "accent": "#fbbf24", "emissive": "#ef4444"},
		"stats": {"maxHp": 690, "hpRegen": 9, "maxMana": 305, "manaRegen": 6, "attackDamage": 71, "abilityPower": 0, "armor": 35, "magicResist": 31, "attackSpeed": 0.76, "attackRange": 2.7, "moveSpeed": 5.75, "critChance": 0.08},
		"passive": {"name": "Lumberjack Frenzy", "description": "Gains up to 35% bonus attack speed as his HP drops and deals +25% to Forest Monsters.", "effect": "blood_frenzy", "value": 0.35},
		"abilities": {
			"Q": {"name": "Jet-Spin Tomahawk", "description": "Hurl a rocket-boosted battleaxe that cleaves through enemies and slows them.", "kind": "skillshot", "damage_type": "physical", "damage": 95, "scaling_stat": "ad", "ratio": 0.85, "cooldown": 6, "mana": 40, "range": 11, "radius": 1.4, "duration": 0.55, "speed": 21, "color": "#ef4444", "cc": {"type": "slow", "duration": 1.5, "strength": 0.3}},
			"W": {"name": "Turbo Roar", "description": "Ignite axe boosters for 4 seconds, gaining massive attack speed and lifesteal.", "kind": "buff", "damage_type": "utility", "damage": 0, "scaling_stat": "ad", "ratio": 0, "cooldown": 11.5, "mana": 45, "range": 0, "radius": 2.5, "duration": 4, "speed": 0, "color": "#f97316"},
			"E": {"name": "Rocket Leap", "description": "Blast into the air and crash down with both axes, dealing AoE damage.", "kind": "dash", "damage_type": "physical", "damage": 85, "scaling_stat": "ad", "ratio": 0.75, "cooldown": 9, "mana": 45, "range": 8.5, "radius": 3, "duration": 0.45, "speed": 0, "color": "#fbbf24"},
			"R": {"name": "Ragnarok Cleaver", "description": "Deliver a rocket-fueled overhead guillotine smash dealing devastating true damage.", "kind": "cone", "damage_type": "true", "damage": 250, "scaling_stat": "ad", "ratio": 1.15, "cooldown": 55, "mana": 100, "range": 5.5, "radius": 3.6, "duration": 0.5, "speed": 0, "color": "#dc2626", "cc": {"type": "stun", "duration": 0.8, "strength": 0}},
		},
	},
	{
		"id": "lyra", "name": "Lyra", "title": "The Pulse Archer", "role": "Marksman", "difficulty": 2,
		"model": "res://assets/models/champions/lyra.glb",
		"attack_type": "ranged", "weapon": "Hard-Light Compound Longbow",
		"palette": {"primary": "#db2777", "secondary": "#f8fafc", "accent": "#fbcfe8", "emissive": "#f472b6"},
		"stats": {"maxHp": 590, "hpRegen": 5.5, "maxMana": 340, "manaRegen": 8, "attackDamage": 67, "abilityPower": 8, "armor": 32, "magicResist": 30, "attackSpeed": 0.86, "attackRange": 12.2, "moveSpeed": 5.65, "critChance": 0.15},
		"passive": {"name": "Focal Distance", "description": "Basic attacks and arrows deal up to 20% more damage at maximum range.", "effect": "longshot_amp", "value": 0.2},
		"abilities": {
			"Q": {"name": "Prism Volley", "description": "Loose a wide fan of 5 hard-light arrows that slow enemies hit.", "kind": "cone", "damage_type": "physical", "damage": 90, "scaling_stat": "ad", "ratio": 0.85, "cooldown": 5.5, "mana": 45, "range": 12, "radius": 5, "duration": 0.35, "speed": 0, "color": "#f472b6", "cc": {"type": "slow", "duration": 1.4, "strength": 0.3}},
			"W": {"name": "Solar Flare Arrow", "description": "Fire a luminous flare that damages and reveals enemies in forest brush.", "kind": "aoe", "damage_type": "magic", "damage": 80, "scaling_stat": "ad", "ratio": 0.6, "cooldown": 9, "mana": 50, "range": 15, "radius": 3.8, "duration": 0.6, "speed": 0, "color": "#fbcfe8"},
			"E": {"name": "Light-Step Glide", "description": "Vault swiftly to reposition and gain brief bonus movement speed.", "kind": "dash", "damage_type": "utility", "damage": 0, "scaling_stat": "ad", "ratio": 0, "cooldown": 9, "mana": 40, "range": 7.5, "radius": 1.5, "duration": 0.3, "speed": 0, "color": "#ec4899"},
			"R": {"name": "Starlight Snipe", "description": "Fire a colossal hard-light arrow across the battlefield, stunning the first champion or boss hit.", "kind": "skillshot", "damage_type": "physical", "damage": 270, "scaling_stat": "ad", "ratio": 1.2, "cooldown": 58, "mana": 100, "range": 30, "radius": 1.6, "duration": 1.2, "speed": 30, "color": "#f9a8d4", "cc": {"type": "stun", "duration": 1.8, "strength": 0}},
		},
	},
	{
		"id": "zephyr", "name": "Zephyr", "title": "The Chrono Trickster", "role": "Mage", "difficulty": 3,
		"model": "res://assets/models/champions/zephyr.glb",
		"attack_type": "ranged", "weapon": "Floating Pendulum Chakram",
		"palette": {"primary": "#0d9488", "secondary": "#78350f", "accent": "#fef3c7", "emissive": "#2dd4bf"},
		"stats": {"maxHp": 595, "hpRegen": 6, "maxMana": 490, "manaRegen": 10.5, "attackDamage": 50, "abilityPower": 65, "armor": 32, "magicResist": 33, "attackSpeed": 0.72, "attackRange": 10, "moveSpeed": 5.75, "critChance": 0},
		"passive": {"name": "Temporal Momentum", "description": "Landing abilities shaves 1.0s off all other active cooldowns.", "effect": "cooldown_surge", "value": 1},
		"abilities": {
			"Q": {"name": "Pendulum Boomerang", "description": "Hurl the chrono chakram forward, slicing enemies on the way out and back.", "kind": "skillshot", "damage_type": "magic", "damage": 105, "scaling_stat": "ap", "ratio": 0.85, "cooldown": 5, "mana": 45, "range": 13, "radius": 1.5, "duration": 0.7, "speed": 23, "color": "#2dd4bf"},
			"W": {"name": "Time Warp Field", "description": "Drop a glowing clockwork field that heavily slows enemies and monsters.", "kind": "aoe", "damage_type": "magic", "damage": 75, "scaling_stat": "ap", "ratio": 0.6, "cooldown": 11, "mana": 60, "range": 12, "radius": 4.5, "duration": 2.5, "speed": 0, "color": "#fcd34d", "cc": {"type": "slow", "duration": 2.5, "strength": 0.5}},
			"E": {"name": "Rewind Blink", "description": "Blink cleanly across space and leave a ticking chrono spark.", "kind": "blink", "damage_type": "magic", "damage": 65, "scaling_stat": "ap", "ratio": 0.5, "cooldown": 9, "mana": 50, "range": 8, "radius": 2.5, "duration": 0.2, "speed": 0, "color": "#5eead4"},
			"R": {"name": "Grand Stasis Dome", "description": "Freeze time in a massive zone, stunning enemies and detonating for huge magic damage.", "kind": "aoe", "damage_type": "magic", "damage": 265, "scaling_stat": "ap", "ratio": 1, "cooldown": 65, "mana": 110, "range": 12, "radius": 5.5, "duration": 1.5, "speed": 0, "color": "#99f6e4", "cc": {"type": "stun", "duration": 1.6, "strength": 0}},
		},
	},
	{
		"id": "korr", "name": "Korr", "title": "The Frost Juggernaut", "role": "Tank", "difficulty": 1,
		"model": "res://assets/models/champions/korr.glb",
		"attack_type": "melee", "weapon": "Glacial Anchor Greataxe",
		"palette": {"primary": "#0ea5e9", "secondary": "#e2e8f0", "accent": "#bae6fd", "emissive": "#38bdf8"},
		"stats": {"maxHp": 780, "hpRegen": 10.5, "maxMana": 325, "manaRegen": 6.5, "attackDamage": 61, "abilityPower": 8, "armor": 43, "magicResist": 39, "attackSpeed": 0.62, "attackRange": 2.9, "moveSpeed": 5.25, "critChance": 0},
		"passive": {"name": "Permafrost Plating", "description": "Every 10s, Korr gains an ice shield absorbing 10% of max HP.", "effect": "frost_armor", "value": 0.1},
		"abilities": {
			"Q": {"name": "Glacier Cleave", "description": "Smash the frost anchor forward, creating an icy shockwave that slows foes.", "kind": "skillshot", "damage_type": "magic", "damage": 90, "scaling_stat": "hp", "ratio": 0.08, "cooldown": 6, "mana": 45, "range": 9.5, "radius": 1.8, "duration": 0.5, "speed": 20, "color": "#38bdf8", "cc": {"type": "slow", "duration": 1.8, "strength": 0.4}},
			"W": {"name": "Boreal Barrier", "description": "Encase Korr in jagged frost, granting a heavy shield and chilling attackers.", "kind": "shield", "damage_type": "utility", "damage": 165, "scaling_stat": "hp", "ratio": 0.15, "cooldown": 11.5, "mana": 50, "range": 0, "radius": 3.2, "duration": 3.5, "speed": 0, "color": "#bae6fd"},
			"E": {"name": "Avalanche Charge", "description": "Plow forward through snow and ice, knocking up enemies in your path.", "kind": "dash", "damage_type": "physical", "damage": 75, "scaling_stat": "hp", "ratio": 0.07, "cooldown": 10.5, "mana": 55, "range": 7.5, "radius": 2.5, "duration": 0.45, "speed": 0, "color": "#7dd3fc", "cc": {"type": "knockup", "duration": 0.9, "strength": 0}},
			"R": {"name": "Absolute Zero", "description": "Slam the anchor to freeze a vast area solid, stunning and shattering all foes.", "kind": "aoe", "damage_type": "magic", "damage": 240, "scaling_stat": "hp", "ratio": 0.14, "cooldown": 65, "mana": 100, "range": 7, "radius": 6, "duration": 1, "speed": 0, "color": "#0284c7", "cc": {"type": "stun", "duration": 1.7, "strength": 0}},
		},
	},
	{
		"id": "vexel", "name": "Vexel", "title": "The Plague Alchemist", "role": "Assassin", "difficulty": 2,
		"model": "res://assets/models/champions/vexel.glb",
		"attack_type": "ranged", "weapon": "Twin Venom Hand-Crossbows",
		"palette": {"primary": "#16a34a", "secondary": "#3b0764", "accent": "#a3e635", "emissive": "#4ade80"},
		"stats": {"maxHp": 590, "hpRegen": 6, "maxMana": 345, "manaRegen": 8, "attackDamage": 72, "abilityPower": 22, "armor": 31, "magicResist": 30, "attackSpeed": 0.9, "attackRange": 9.8, "moveSpeed": 5.95, "critChance": 0.12},
		"passive": {"name": "Blighted Bolts", "description": "Attacks apply stacking venom dealing 14 bonus magic damage per second.", "effect": "venom_stacks", "value": 14},
		"abilities": {
			"Q": {"name": "Twin Toxic Salvo", "description": "Fire two high-speed poisoned bolts in quick succession.", "kind": "skillshot", "damage_type": "physical", "damage": 100, "scaling_stat": "ad", "ratio": 0.9, "cooldown": 4.5, "mana": 40, "range": 12, "radius": 1.1, "duration": 0.4, "speed": 28, "color": "#4ade80"},
			"W": {"name": "Alchemical Cask", "description": "Lob a glowing acid flask that leaves a corrosive slowing pool.", "kind": "trap", "damage_type": "magic", "damage": 90, "scaling_stat": "ad", "ratio": 0.65, "cooldown": 9.5, "mana": 50, "range": 11.5, "radius": 3.6, "duration": 3, "speed": 0, "color": "#84cc16", "cc": {"type": "slow", "duration": 2, "strength": 0.4}},
			"E": {"name": "Smoke Tumble", "description": "Roll through a cloud of venom mist, gaining brief speed and attack haste.", "kind": "dash", "damage_type": "utility", "damage": 0, "scaling_stat": "ad", "ratio": 0, "cooldown": 8.5, "mana": 40, "range": 7, "radius": 2, "duration": 0.35, "speed": 0, "color": "#a855f7"},
			"R": {"name": "Plague Detonation", "description": "Trigger an explosive venom burst across all nearby enemies and monsters.", "kind": "aoe", "damage_type": "magic", "damage": 270, "scaling_stat": "ad", "ratio": 1.1, "cooldown": 55, "mana": 100, "range": 10, "radius": 5.5, "duration": 0.6, "speed": 0, "color": "#22c55e"},
		},
	},
	{
		"id": "solstice", "name": "Solstice", "title": "The Dawn Cleric", "role": "Support", "difficulty": 1,
		"model": "res://assets/models/champions/solstice.glb",
		"attack_type": "melee", "weapon": "Radiant Banner-Lance",
		"palette": {"primary": "#f8fafc", "secondary": "#0369a1", "accent": "#facc15", "emissive": "#fef08a"},
		"stats": {"maxHp": 660, "hpRegen": 8.5, "maxMana": 430, "manaRegen": 9, "attackDamage": 58, "abilityPower": 42, "armor": 36, "magicResist": 36, "attackSpeed": 0.68, "attackRange": 3.2, "moveSpeed": 5.5, "critChance": 0},
		"passive": {"name": "Dawnlight Aura", "description": "Striking an enemy grants Solstice and the nearest ally a 40 HP light barrier.", "effect": "dawn_barrier", "value": 40},
		"abilities": {
			"Q": {"name": "Dawn Piercer", "description": "Thrust the Radiant Banner-Lance in a beam of light, stunning the first foe.", "kind": "skillshot", "damage_type": "magic", "damage": 85, "scaling_stat": "ap", "ratio": 0.7, "cooldown": 6.5, "mana": 45, "range": 9.5, "radius": 1.4, "duration": 0.4, "speed": 24, "color": "#facc15", "cc": {"type": "stun", "duration": 1.1, "strength": 0}},
			"W": {"name": "Aegis Banner", "description": "Plant a golden banner that shields nearby allies and boosts attack speed.", "kind": "shield", "damage_type": "utility", "damage": 155, "scaling_stat": "hp", "ratio": 0.12, "cooldown": 11, "mana": 55, "range": 6, "radius": 5, "duration": 3.5, "speed": 0, "color": "#fef08a"},
			"E": {"name": "Vanguard Charge", "description": "Dash forward with lance lowered, damaging enemies and rallying allies.", "kind": "dash", "damage_type": "physical", "damage": 75, "scaling_stat": "ad", "ratio": 0.65, "cooldown": 9.5, "mana": 50, "range": 8, "radius": 2.4, "duration": 0.4, "speed": 0, "color": "#38bdf8"},
			"R": {"name": "Solar Sanctuary", "description": "Call down a blinding dome of dawnlight that heals allies and knocks up enemies.", "kind": "aoe", "damage_type": "magic", "damage": 220, "scaling_stat": "ap", "ratio": 0.9, "cooldown": 65, "mana": 110, "range": 9, "radius": 6, "duration": 1.2, "speed": 0, "color": "#fde047", "cc": {"type": "knockup", "duration": 1.1, "strength": 0}},
		},
	},
]


static func ids() -> Array:
	var out: Array = []
	for c in CHAMPIONS:
		out.append(c["id"])
	return out


static func get_champion(id: String) -> Dictionary:
	for c in CHAMPIONS:
		if c["id"] == id:
			return c
	return CHAMPIONS[0]


## Stats at a given level (1..15). stat(level) = base + growth * (level - 1).
static func stats_at_level(id: String, level: int) -> Dictionary:
	var c := get_champion(id)
	var base: Dictionary = c["stats"]
	var g: Dictionary = CLASS_GROWTH[c["role"]]
	var n := float(clampi(level, 1, MAX_LEVEL) - 1)
	return {
		"maxHp": base["maxHp"] + g["hp"] * n,
		"hpRegen": base["hpRegen"],
		"maxMana": base["maxMana"] + g["mana"] * n,
		"manaRegen": base["manaRegen"],
		"attackDamage": base["attackDamage"] + g["ad"] * n,
		"abilityPower": base["abilityPower"] + g["ap"] * n,
		"armor": base["armor"] + g["armor"] * n,
		"magicResist": base["magicResist"] + g["mr"] * n,
		"attackSpeed": base["attackSpeed"],
		"attackRange": base["attackRange"],
		"moveSpeed": base["moveSpeed"],
		"critChance": base["critChance"],
	}


## XP needed to advance from level to level + 1 (mirrors the web curve).
static func xp_for_level(level: int) -> float:
	return 180.0 + 100.0 * float(level - 1)


static func icon_path(id: String, slot: String) -> String:
	return "res://assets/icons/abilities/%s_%s.png" % [id, slot]
