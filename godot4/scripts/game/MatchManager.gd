class_name MatchManager
extends Node3D
## Runs a Convoy Rift match: builds the arena, spawns champions ON TOP of their
## start (spawn fountain), drives structures / mobs / convoys / stealth bushes,
## resolves combat, abilities, bots, camera and player input
## (mouse + keyboard, touch, and standard gamepad).

signal match_over(winner: String)

const ARENA_SCENE := "res://scenes/Arena.tscn"
const CAMERA_HEIGHT := 30.0
const CAMERA_BACK := 22.0
const TAP_DRAG_THRESHOLD := 14.0

@export var mode: String = "3v3"
@export var player_champion: String = "kaelen"

var player_team: String = "blue"
var match_time: float = 0.0
var running: bool = false
var winner: String = ""

var map_builder: MapBuilder
var collision: CollisionSystem
var mobs: MobAndBossSystem
var convoy_sys: ConvoyDefenseSystem
var hud: CanvasLayer

var champions: Array = []
var player: ChampionController = null
var structures: Array = []   # turrets + nexuses: {"id","kind","team","node","pos","hp","max_hp","alive","radius","ad","range","cooldown","lane","tier"}
var projectiles: Array = []
var indicators: Array = []

var camera: Camera3D
var sfx_players: Array = []
var music: AudioStreamPlayer
var announce_text: String = ""
var announce_timer: float = 0.0

# pointer state
var _press_pos := Vector2.ZERO
var _press_active := false
var _press_dragged := false
var _press_touch := false
var _rmb_held := false
var shop_open: bool = false


func _ready() -> void:
	var gs := get_node_or_null("/root/GameState")
	if gs:
		mode = gs.get("mode")
		player_champion = gs.get("champion")
	_setup_environment()
	map_builder = MapBuilder.new()
	map_builder.name = "Map"
	add_child(map_builder)
	var cfg := map_builder.build(mode)

	collision = CollisionSystem.new()
	collision.name = "Collision"
	add_child(collision)

	mobs = MobAndBossSystem.new()
	mobs.name = "Mobs"
	add_child(mobs)

	convoy_sys = ConvoyDefenseSystem.new()
	convoy_sys.name = "Convoys"
	add_child(convoy_sys)

	_spawn_structures(cfg)
	mobs.setup(self, collision, cfg)
	convoy_sys.setup(self, collision, map_builder)
	convoy_sys.station_all(cfg)
	_spawn_champions(cfg)

	var hud_scene: PackedScene = load("res://scenes/Hud.tscn")
	hud = hud_scene.instantiate()
	add_child(hud)
	if hud.has_method("bind"):
		hud.bind(self)

	_start_music()
	running = true
	announce("Match started: %s. Destroy the enemy Nexus!" % mode)


func _setup_environment() -> void:
	camera = Camera3D.new()
	camera.name = "Camera"
	camera.fov = 45.0
	camera.far = 600.0
	add_child(camera)
	camera.current = true

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-55, -35, 0)
	sun.light_energy = 1.25
	sun.shadow_enabled = true
	add_child(sun)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.36, 0.55, 0.78)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.62, 0.66, 0.72)
	e.ambient_light_energy = 0.7
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.environment = e
	add_child(env)

# ---------------------------------------------------------------- spawning

func _spawn_structures(cfg: Dictionary) -> void:
	for t in cfg["turrets"]:
		var node := map_builder.get_node_or_null(String(t["id"]).replace("-", "_"))
		var s := {"id": t["id"], "kind": "turret", "team": t["team"], "lane": t["lane"], "tier": t["tier"],
			"node": node, "pos": t["position"], "hp": float(t["hp"]), "max_hp": float(t["hp"]), "alive": true,
			"radius": 1.7, "ad": float(t["ad"]), "range": 9.5, "cooldown": 0.0, "target": null}
		structures.append(s)
		collision.add_obstacle(t["id"], t["position"], 1.7, "crystal")
	for team in ["blue", "red"]:
		var p: Vector2 = cfg["blueNexus"] if team == "blue" else cfg["redNexus"]
		var node := map_builder.get_node_or_null("Nexus_" + team)
		structures.append({"id": "nexus-" + team, "kind": "nexus", "team": team, "node": node, "pos": p,
			"hp": float(cfg["nexusHp"]), "max_hp": float(cfg["nexusHp"]), "alive": true, "radius": 3.2,
			"vulnerable": false})
		collision.add_obstacle("nexus-" + team, p, 3.2, "crystal")


func _lane_assignment(size: int, lanes: Array) -> Array:
	var ids: Array = []
	for l in lanes:
		ids.append(l["id"])
	var out: Array = []
	for i in range(size):
		out.append(ids[i % ids.size()])
	return out


func _spawn_champions(cfg: Dictionary) -> void:
	var size: int = cfg["teamSize"]
	var lanes := _lane_assignment(size, cfg["lanes"])
	var roster := ChampionData.ids()
	var pick := 0
	for team in ["blue", "red"]:
		var f := MapBuilder.fountain_of(cfg, team)
		for i in range(size):
			var is_player: bool = team == "blue" and i == 0
			var id: String
			if is_player:
				id = player_champion
			else:
				id = roster[pick % roster.size()]
				pick += 1
				if id == player_champion:
					id = roster[pick % roster.size()]
					pick += 1
			# Spawn ON TOP of the start: centred on the spawn fountain, small ring offsets
			# only for extra team-mates so nobody stacks inside each other.
			var spawn: Vector2 = f
			if i > 0:
				var ang := TAU * float(i) / float(size) + (0.0 if team == "blue" else PI)
				spawn = f + Vector2(cos(ang), sin(ang)) * 2.2
			spawn = collision.resolve(spawn, ChampionController.RADIUS)
			var c := ChampionController.new()
			add_child(c)
			c.setup(self, collision, id, team, is_player, lanes[i], spawn)
			c.died.connect(_on_champ_died)
			champions.append(c)
			if is_player:
				player = c
	if player:
		camera.global_position = Vector3(player.position.x, CAMERA_HEIGHT, player.position.z + CAMERA_BACK)
		camera.look_at(player.global_position, Vector3.UP)


func _on_champ_died(_c: ChampionController) -> void:
	pass


func champions_list() -> Array:
	return champions

# ---------------------------------------------------------------- audio

func _start_music() -> void:
	music = AudioStreamPlayer.new()
	var stream = load("res://assets/audio/battle_music_loop.ogg")
	if stream is AudioStreamOggVorbis:
		(stream as AudioStreamOggVorbis).loop = true
	music.stream = stream
	music.volume_db = -12.0
	add_child(music)
	if stream:
		music.play()
	for i in range(6):
		var p := AudioStreamPlayer.new()
		add_child(p)
		sfx_players.append(p)


func play_sfx(sfx: String) -> void:
	var stream = load("res://assets/audio/%s.ogg" % sfx)
	if stream == null:
		return
	for p in sfx_players:
		var ap := p as AudioStreamPlayer
		if not ap.playing:
			ap.stream = stream
			ap.play()
			return
	(sfx_players[0] as AudioStreamPlayer).stream = stream
	(sfx_players[0] as AudioStreamPlayer).play()


func announce(text: String) -> void:
	announce_text = text
	announce_timer = 3.5

# ---------------------------------------------------------------- damage routing

func _structure_for_node(n: Node) -> Dictionary:
	for s in structures:
		if s["node"] == n:
			return s
	return {}


func deal_damage(source: Node, target: Node, amount: float, dtype: String) -> float:
	if target == null or not is_instance_valid(target):
		return 0.0
	if target is ChampionController:
		var c := target as ChampionController
		var pen := 0.0
		if source is ChampionController:
			var sc := source as ChampionController
			pen = float(sc.item_bonus["armorPenPct"]) if dtype == "physical" else float(sc.item_bonus["magicPenPct"])
		var dealt := c.take_damage(amount, dtype, source, pen)
		_lifesteal(source, dealt)
		if source is ChampionController and (source as ChampionController).team != c.team:
			_reveal_bush_attack(c.pos2(), 1.0, (source as ChampionController).team)
		return dealt
	var conv := convoy_sys.convoy_for_node(target)
	if not conv.is_empty():
		return convoy_sys.damage_convoy(conv, amount, dtype, source)
	var u := mobs.unit_for_node(target)
	if not u.is_empty():
		return mobs.damage_unit(u, amount, dtype, source)
	var s := _structure_for_node(target)
	if not s.is_empty():
		return _damage_structure(s, amount, source)
	return 0.0


func _lifesteal(source: Node, dealt: float) -> void:
	if source is ChampionController and dealt > 0.0:
		var sc := source as ChampionController
		var ls := float(sc.item_bonus["omnivampPct"])
		if ls > 0.0:
			sc.heal(dealt * ls)


func _damage_structure(s: Dictionary, amount: float, source: Node) -> float:
	if not s["alive"]:
		return 0.0
	if s["kind"] == "nexus" and not s.get("vulnerable", false):
		return 0.0
	if s["kind"] == "turret" and _turret_protected(s):
		amount *= 0.5
	var dmg := amount * 100.0 / 140.0
	s["hp"] = float(s["hp"]) - dmg
	if float(s["hp"]) <= 0.0:
		s["hp"] = 0.0
		s["alive"] = false
		if s["node"] and is_instance_valid(s["node"]):
			(s["node"] as Node3D).visible = false
		collision.set_active(s["id"], false)
		play_sfx("truck_explosion")
		if source is ChampionController:
			(source as ChampionController).gold += 150 if s["kind"] == "turret" else 0
		if s["kind"] == "nexus":
			winner = "red" if s["team"] == "blue" else "blue"
			running = false
			play_sfx("announcer_victory" if winner == player_team else "announcer_defeat")
			announce("%s team wins!" % winner.capitalize())
			match_over.emit(winner)
		else:
			announce("%s %s crystal destroyed!" % [String(s["team"]).capitalize(), s["kind"]])
		_update_nexus_vulnerability()
	return dmg


func _turret_protected(s: Dictionary) -> bool:
	var order := ["outer", "inner", "base", "nexus"]
	var idx := order.find(s["tier"])
	for o in structures:
		if o["kind"] == "turret" and o["alive"] and o["team"] == s["team"] and o["lane"] == s["lane"]:
			if order.find(o["tier"]) < idx:
				return true
	return false


func _update_nexus_vulnerability() -> void:
	for team in ["blue", "red"]:
		var own: Array = structures.filter(func(s): return s["kind"] == "turret" and s["team"] == team)
		var inner_down := false
		var all_down := own.size() > 0
		for o in own:
			if not o["alive"] and o["tier"] in ["inner", "base", "nexus"]:
				inner_down = true
			if o["alive"]:
				all_down = false
		for n in structures:
			if n["kind"] == "nexus" and n["team"] == team and not n["vulnerable"] and (inner_down or all_down):
				n["vulnerable"] = true
				announce("%s Nexus is now vulnerable!" % String(team).capitalize())


func heal(target: Node, amount: float) -> void:
	if target is ChampionController:
		(target as ChampionController).heal(amount)

# ---------------------------------------------------------------- champion hooks

func champion_auto_attack(c: ChampionController, target: Node, dmg: float, bonus_magic: float, _crit: bool) -> void:
	play_sfx("weapon_swing")
	if c.attack_type == "ranged":
		_spawn_champion_projectile(c, target, dmg, bonus_magic)
	else:
		deal_damage(c, target, dmg, "physical")
		if bonus_magic > 0.0:
			deal_damage(c, target, bonus_magic, "magic")
		play_sfx("auto_attack_hit")
		_apply_lifesteal_auto(c, dmg)


func _apply_lifesteal_auto(c: ChampionController, dmg: float) -> void:
	var ls := float(c.item_bonus["lifestealPct"]) + float(c.item_bonus["omnivampPct"])
	if ls > 0.0:
		c.heal(dmg * ls)


func _spawn_champion_projectile(c: ChampionController, target: Node, dmg: float, bonus: float) -> void:
	var node := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.18
	sm.height = 0.36
	node.mesh = sm
	var mat := StandardMaterial3D.new()
	var col := Color(c.spec["palette"]["accent"])
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 2.0
	node.material_override = mat
	var p := c.pos2()
	node.position = Vector3(p.x, 1.2, p.y)
	add_child(node)
	projectiles.append({"node": node, "owner": c, "target": target, "damage": dmg, "bonus": bonus, "pos": p, "life": 3.0})


func _update_projectiles(delta: float) -> void:
	var keep: Array = []
	for pr in projectiles:
		pr["life"] = float(pr["life"]) - delta
		var target = pr["target"]
		if target == null or not is_instance_valid(target) or float(pr["life"]) <= 0.0 or not _alive(target):
			(pr["node"] as Node).queue_free()
			continue
		var tp := Vector2((target as Node3D).global_position.x, (target as Node3D).global_position.z)
		var pos: Vector2 = pr["pos"]
		var step := 28.0 * delta
		if pos.distance_to(tp) <= step + 0.5:
			var owner = pr["owner"]
			deal_damage(owner, target, float(pr["damage"]), "physical")
			if float(pr["bonus"]) > 0.0:
				deal_damage(owner, target, float(pr["bonus"]), "magic")
			if owner is ChampionController:
				_apply_lifesteal_auto(owner, float(pr["damage"]))
			play_sfx("auto_attack_hit")
			(pr["node"] as Node).queue_free()
			continue
		pos += (tp - pos).normalized() * step
		pr["pos"] = pos
		(pr["node"] as Node3D).position = Vector3(pos.x, 1.2, pos.y)
		keep.append(pr)
	projectiles = keep


func _alive(n: Node) -> bool:
	if n == null or not is_instance_valid(n):
		return false
	if n is ChampionController:
		return (n as ChampionController).alive
	var conv := convoy_sys.convoy_for_node(n)
	if not conv.is_empty():
		return conv["alive"]
	var u := mobs.unit_for_node(n)
	if not u.is_empty():
		return u["alive"]
	var s := _structure_for_node(n)
	if not s.is_empty():
		return s["alive"]
	return true


func _team_of(n: Node) -> String:
	if n is ChampionController:
		return (n as ChampionController).team
	var conv := convoy_sys.convoy_for_node(n)
	if not conv.is_empty():
		return conv["team"]
	var u := mobs.unit_for_node(n)
	if not u.is_empty():
		return u["team"]
	var s := _structure_for_node(n)
	if not s.is_empty():
		return s["team"]
	return "neutral"


func _pos_of(n: Node) -> Vector2:
	var conv := convoy_sys.convoy_for_node(n)
	if not conv.is_empty():
		return conv["pos"]
	var s := _structure_for_node(n)
	if not s.is_empty():
		return s["pos"]
	return Vector2((n as Node3D).global_position.x, (n as Node3D).global_position.z)


## Nearest enemy for auto attacks. Stealthed enemies and neutral forest mobs are skipped
## unless the forest mob is already fighting.
func find_auto_target(c: ChampionController) -> Node:
	var p := c.pos2()
	var best: Node = null
	var bd := c.attack_range + 1.5
	for o in champions:
		var oc := o as ChampionController
		if oc == c or not oc.alive or oc.team == c.team or oc.stealthed:
			continue
		var d := p.distance_to(oc.pos2())
		if d < bd:
			bd = d
			best = oc
	if best:
		return best
	for m in mobs.minions:
		if m["alive"] and m["team"] != c.team and p.distance_to(mobs.pos_of(m)) < bd + 1.0:
			return m["node"]
	for m in mobs.monsters:
		if m["alive"] and m["team"] != c.team and p.distance_to(mobs.pos_of(m)) < bd + float(m["radius"]):
			return m["node"]
	for cv in convoy_sys.convoys:
		if cv["alive"] and cv["team"] != c.team and p.distance_to(cv["pos"]) < bd + float(cv["radius"]):
			return cv["node"]
	for s in structures:
		if s["alive"] and s["team"] != c.team and p.distance_to(s["pos"]) < bd + float(s["radius"]):
			if s["kind"] == "nexus" and not s["vulnerable"]:
				continue
			return s["node"]
	return null


func on_champion_died(c: ChampionController, source: Node) -> void:
	play_sfx("announcer_kill")
	if source is ChampionController:
		var k := source as ChampionController
		k.kills += 1
		k.gold += 300
		k.add_xp(200.0)
	announce("%s has been slain!" % c.display_name)


func on_unit_died(u: Dictionary, source: Node) -> void:
	var killer: ChampionController = null
	if source is ChampionController:
		killer = source
	elif u.get("last_hit") is ChampionController:
		killer = u["last_hit"]
	var p := mobs.pos_of(u)
	for c in champions:
		var cc := c as ChampionController
		if not cc.alive or cc.team == u["team"]:
			continue
		if cc == killer:
			cc.gold += int(u["gold"])
			cc.add_xp(float(u["xp"]))
			if u["kind"] == "minion":
				cc.cs += 1
		elif cc.pos2().distance_to(p) < 14.0:
			cc.add_xp(float(u["xp"]) * 0.5)
	if u.get("boss", false) and u["kind"] == "monster":
		announce("The Apex Behemoth has been slain!")
		play_sfx("announcer_objective")
		if killer:
			for c in champions:
				if (c as ChampionController).team == killer.team:
					(c as ChampionController).buff_as_timer = 90.0
					(c as ChampionController).buff_as_mult = 1.2


func on_convoy_destroyed(c: Dictionary, source: Node) -> void:
	play_sfx("truck_explosion")
	announce("%s convoy stationed at the %s crystal destroyed!" % [String(c["team"]).capitalize(), String(c["lane"])])
	if source is ChampionController:
		(source as ChampionController).gold += 200

# ---------------------------------------------------------------- abilities

func cast_ability(c: ChampionController, key: String) -> bool:
	if c == null or not c.alive or c.stun_timer > 0.0 or c.silence_timer > 0.0:
		return false
	if float(c.cooldowns[key]) > 0.0:
		return false
	var a: Dictionary = c.spec["abilities"][key]
	if c.mana < float(a["mana"]):
		announce("Not enough mana")
		return false
	c.mana -= float(a["mana"])
	c.cooldowns[key] = float(a["cooldown"])
	c.reveal()
	c.recalling = 0.0
	play_sfx("spell_cast_" + key.to_lower())
	c.play_action("Cast" if a["kind"] in ["skillshot", "aoe", "buff", "shield", "trap", "orbit", "beam"] else "Attack", 0.45)

	var dmg := float(a["damage"])
	match String(a["scaling_stat"]):
		"ad":
			dmg += c.ad * float(a["ratio"])
		"ap":
			dmg += c.ap * float(a["ratio"])
		"hp":
			dmg += c.max_hp * float(a["ratio"])
	var dtype: String = a["damage_type"]
	var kind: String = a["kind"]
	var origin := c.pos2()
	var aim := _aim_point(c)
	var dir := (aim - origin)
	dir = dir.normalized() if dir.length() > 0.1 else Vector2(sin(c.facing), cos(c.facing))
	var rng := float(a["range"])
	var radius := maxf(float(a["radius"]), 1.0)
	var color := Color(a["color"])

	match kind:
		"shield":
			var amount := float(a["damage"]) + (c.max_hp * float(a["ratio"]) if a["scaling_stat"] == "hp" else c.ap * float(a["ratio"]))
			for o in champions:
				var oc := o as ChampionController
				if oc.alive and oc.team == c.team and oc.pos2().distance_to(origin) <= maxf(rng, 0.0) + radius:
					oc.shield = maxf(oc.shield, amount)
					oc.shield_timer = float(a["duration"])
			_fx_ring(origin, radius, color, 0.5)
		"buff":
			c.buff_speed_timer = float(a["duration"])
			c.buff_speed_mult = 1.3
			c.buff_as_timer = float(a["duration"])
			c.buff_as_mult = 1.3
			_fx_ring(origin, 2.0, color, 0.5)
		"dash", "blink":
			var dest := origin + dir * minf(rng, maxf((aim - origin).length(), rng * 0.6))
			var from := origin
			dest = collision.slide(origin, dest - origin, ChampionController.RADIUS)
			c.position.x = dest.x
			c.position.z = dest.y
			for e in _enemies_near_segment(c, from, dest, radius):
				deal_damage(c, e, dmg, dtype if dtype != "utility" else "physical")
				_apply_cc(e, a)
			_fx_ring(dest, radius, color, 0.4)
		"skillshot":
			var end := origin + dir * rng
			_fx_line(origin, end, color)
			var first := true
			for e in _enemies_near_segment(c, origin, end, radius):
				deal_damage(c, e, dmg, dtype)
				_apply_cc(e, a)
				if first and a.has("cc"):
					first = false
		"cone":
			for e in _enemies_in_radius(c, origin, rng + radius * 0.5):
				var to := _pos_of(e) - origin
				if to.length() < 0.01 or absf(dir.angle_to(to)) <= deg_to_rad(50.0):
					deal_damage(c, e, dmg, dtype)
					_apply_cc(e, a)
			_fx_ring(origin + dir * rng * 0.5, radius, color, 0.35)
		_:
			# aoe, orbit, beam, trap: area at the aim point clamped to range (or self if range 0).
			var center := origin
			if rng > 0.0:
				center = origin + (aim - origin).limit_length(rng)
			if kind == "beam":
				var end := origin + dir * rng
				_fx_line(origin, end, color)
				for e in _enemies_near_segment(c, origin, end, radius):
					deal_damage(c, e, dmg, dtype)
					_apply_cc(e, a)
			else:
				for e in _enemies_in_radius(c, center, radius):
					deal_damage(c, e, dmg, dtype)
					_apply_cc(e, a)
				if c.spec["role"] == "Support":
					for o in champions:
						var oc := o as ChampionController
						if oc.alive and oc.team == c.team and oc.pos2().distance_to(center) <= radius:
							oc.heal(dmg * 0.5)
				_fx_ring(center, radius, color, 0.6)
	_reveal_bush_attack(origin, rng + radius, c.team)
	return true


func _aim_point(c: ChampionController) -> Vector2:
	if c.is_player:
		if c.attack_target and is_instance_valid(c.attack_target):
			return _pos_of(c.attack_target)
		var gp := _ground_point(get_viewport().get_mouse_position())
		if DisplayServer.is_touchscreen_available() and c.has_move_order:
			return c.move_target
		return gp
	if c.attack_target and is_instance_valid(c.attack_target):
		return _pos_of(c.attack_target)
	return c.pos2() + Vector2(sin(c.facing), cos(c.facing)) * 5.0


func _apply_cc(e: Node, a: Dictionary) -> void:
	if a.has("cc") and e is ChampionController:
		(e as ChampionController).apply_cc(a["cc"])


func _enemy_nodes(c: ChampionController) -> Array:
	var out: Array = []
	for o in champions:
		var oc := o as ChampionController
		if oc != c and oc.alive and oc.team != c.team and not oc.stealthed:
			out.append(oc)
	for m in mobs.minions:
		if m["alive"] and m["team"] != c.team:
			out.append(m["node"])
	for m in mobs.monsters:
		if m["alive"] and m["team"] != c.team:
			out.append(m["node"])
	for cv in convoy_sys.convoys:
		if cv["alive"] and cv["team"] != c.team:
			out.append(cv["node"])
	for s in structures:
		if s["alive"] and s["team"] != c.team and s["node"]:
			if s["kind"] == "nexus" and not s["vulnerable"]:
				continue
			out.append(s["node"])
	return out


func _enemies_in_radius(c: ChampionController, center: Vector2, radius: float) -> Array:
	var out: Array = []
	for e in _enemy_nodes(c):
		if _pos_of(e).distance_to(center) <= radius + 0.6:
			out.append(e)
	return out


func _enemies_near_segment(c: ChampionController, a: Vector2, b: Vector2, radius: float) -> Array:
	var out: Array = []
	for e in _enemy_nodes(c):
		if MapBuilder.dist_to_segment(_pos_of(e), a, b) <= radius + 0.5:
			out.append(e)
	return out


func _fx_ring(p: Vector2, radius: float, color: Color, dur: float) -> void:
	var mi := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = radius
	cyl.bottom_radius = radius
	cyl.height = 0.06
	mi.mesh = cyl
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, 0.45)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.emission_enabled = true
	mat.emission = color
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	mi.position = Vector3(p.x, 0.08, p.y)
	add_child(mi)
	var tw := create_tween()
	tw.tween_property(mat, "albedo_color:a", 0.0, dur)
	tw.tween_callback(mi.queue_free)


func _fx_line(a: Vector2, b: Vector2, color: Color) -> void:
	var mi := MeshInstance3D.new()
	var box := BoxMesh.new()
	var l := a.distance_to(b)
	box.size = Vector3(0.35, 0.1, maxf(l, 0.1))
	mi.mesh = box
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, 0.7)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.emission_enabled = true
	mat.emission = color
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	var mid := (a + b) * 0.5
	mi.position = Vector3(mid.x, 0.3, mid.y)
	var d := b - a
	mi.rotation.y = atan2(d.x, d.y)
	add_child(mi)
	var tw := create_tween()
	tw.tween_property(mat, "albedo_color:a", 0.0, 0.35)
	tw.tween_callback(mi.queue_free)


## Live ground indicator for move orders: travels with the champion's path and disappears on arrival.
func show_move_indicator(c: ChampionController, p: Vector2, attack: bool = false) -> void:
	var mi := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.45
	torus.outer_radius = 0.65
	mi.mesh = torus
	var mat := StandardMaterial3D.new()
	var col := Color(0.4, 1.0, 0.5) if not attack else Color(1.0, 0.35, 0.3)
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	mi.position = Vector3(p.x, 0.07, p.y)
	mi.scale = Vector3(1, 0.2, 1)
	add_child(mi)
	indicators.append({"node": mi, "champ": c, "target": p, "t": 0.0})


func _update_indicators(delta: float) -> void:
	var keep: Array = []
	for ind in indicators:
		ind["t"] = float(ind["t"]) + delta
		var c = ind["champ"]
		var node := ind["node"] as Node3D
		var pulse := 1.0 + 0.15 * sin(float(ind["t"]) * 10.0)
		node.scale = Vector3(pulse, 0.2, pulse)
		var done := false
		if c == null or not is_instance_valid(c) or not c.alive:
			done = true
		elif not c.has_move_order and float(ind["t"]) > 0.25:
			done = true
		elif float(ind["t"]) > 12.0:
			done = true
		if done:
			node.queue_free()
			continue
		keep.append(ind)
	indicators = keep

# ---------------------------------------------------------------- stealth bushes

func _update_bushes(delta: float) -> void:
	for c in champions:
		var cc := c as ChampionController
		cc.in_bush_id = map_builder.bush_at(cc.pos2()) if cc.alive else ""
	for c in champions:
		var cc := c as ChampionController
		if not cc.alive:
			cc.set_bush_state("", false)
			continue
		var hidden := false
		if cc.in_bush_id != "" and cc.stealth_reveal_timer <= 0.0:
			var enemy_same := false
			for o in champions:
				var oc := o as ChampionController
				if oc != cc and oc.alive and oc.team != cc.team and oc.in_bush_id == cc.in_bush_id:
					enemy_same = true
			hidden = not enemy_same
		cc.set_bush_state(cc.in_bush_id, hidden)
		if cc.in_bush_id != "" and cc.is_moving:
			map_builder.rustle_at(cc.pos2(), 1.0)
	# rustle decays
	for mat in map_builder.bush_materials:
		var s = mat.get_shader_parameter("rustle_strength")
		if s != null and float(s) > 0.0:
			mat.set_shader_parameter("rustle_strength", maxf(0.0, float(s) - delta * 1.5))


func _reveal_bush_attack(p: Vector2, radius: float, source_team: String) -> void:
	var hit := {}
	for b in map_builder.config["bushes"]:
		if p.distance_to(b["pos"]) <= float(b["radius"]) + radius:
			hit[b["id"]] = true
	for c in champions:
		var cc := c as ChampionController
		if cc.alive and cc.in_bush_id != "" and hit.has(cc.in_bush_id) and cc.team != source_team:
			cc.reveal()

# ---------------------------------------------------------------- structures AI

func _update_structures(delta: float) -> void:
	for s in structures:
		if s["kind"] != "turret" or not s["alive"]:
			continue
		s["cooldown"] = maxf(0.0, float(s["cooldown"]) - delta)
		var p: Vector2 = s["pos"]
		var target: Node = null
		var bd: float = s["range"]
		for m in mobs.minions:
			if m["alive"] and m["team"] != s["team"]:
				var d := p.distance_to(mobs.pos_of(m))
				if d <= bd:
					bd = d
					target = m["node"]
		if target == null:
			bd = s["range"]
			for c in champions:
				var cc := c as ChampionController
				if cc.alive and cc.team != s["team"] and not cc.stealthed:
					var d := p.distance_to(cc.pos2())
					if d <= bd:
						bd = d
						target = cc
		s["target"] = target
		if target and float(s["cooldown"]) <= 0.0:
			s["cooldown"] = 1.0
			play_sfx("turret_shot")
			var dmg: float = s["ad"] * (1.3 if mobs.unit_for_node(target).get("kind", "") == "minion" else 1.0)
			_spawn_turret_shot(s, target, dmg)


func _spawn_turret_shot(s: Dictionary, target: Node, dmg: float) -> void:
	var node := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.3
	sm.height = 0.6
	node.mesh = sm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.8, 0.3)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.75, 0.2)
	mat.emission_energy_multiplier = 3.0
	node.material_override = mat
	var p: Vector2 = s["pos"]
	node.position = Vector3(p.x, 4.5, p.y)
	add_child(node)
	projectiles.append({"node": node, "owner": s["node"], "target": target, "damage": dmg, "bonus": 0.0, "pos": p, "life": 3.0})

# ---------------------------------------------------------------- bots

func _update_bots(delta: float) -> void:
	for c in champions:
		var cc := c as ChampionController
		if cc.is_player or not cc.alive:
			continue
		if cc.hp < cc.max_hp * 0.25:
			var f := MapBuilder.fountain_of(map_builder.config, cc.team)
			if cc.pos2().distance_to(f) > 3.0 and (not cc.has_move_order or cc.move_target.distance_to(f) > 3.0):
				cc.issue_move(f)
			continue
		# Cast abilities opportunistically at nearby enemy champions.
		var enemy: ChampionController = null
		var bd := 9.0
		for o in champions:
			var oc := o as ChampionController
			if oc.alive and oc.team != cc.team and not oc.stealthed:
				var d := cc.pos2().distance_to(oc.pos2())
				if d < bd:
					bd = d
					enemy = oc
		if enemy and randf() < delta * 0.6:
			cc.attack_target = enemy
			var keys := ["Q", "W", "E", "R"]
			cast_ability(cc, keys[randi() % keys.size()])
		if cc.attack_target and is_instance_valid(cc.attack_target) and _alive(cc.attack_target):
			continue
		var t := find_auto_target(cc)
		if t:
			cc.issue_attack(t)
			continue
		if not cc.has_move_order:
			var path := MapBuilder.lane_path(map_builder.config, cc.lane, cc.team)
			# Push toward the enemy base along the lane, stopping short of enemy crystals.
			var goal := MapBuilder.point_along_path(path, 0.85)
			cc.issue_attack_move(goal)

# ---------------------------------------------------------------- main loop

func _process(delta: float) -> void:
	if running:
		match_time += delta
	announce_timer = maxf(0.0, announce_timer - delta)

	_poll_direct_input()

	for c in champions:
		(c as ChampionController).tick(delta)
	_update_bushes(delta)
	if running:
		mobs.tick(delta, champions, convoy_sys.convoys, structures)
		_update_structures(delta)
		_update_bots(delta)
	convoy_sys.tick(delta, champions)
	_update_projectiles(delta)
	_update_indicators(delta)
	_update_fountain(delta)
	_update_camera(delta)
	if hud and hud.has_method("refresh"):
		hud.refresh()


func _update_fountain(delta: float) -> void:
	for c in champions:
		var cc := c as ChampionController
		if not cc.alive:
			continue
		var f := MapBuilder.fountain_of(map_builder.config, cc.team)
		if cc.pos2().distance_to(f) <= float(map_builder.config["fountainRadius"]):
			cc.heal(cc.max_hp * 0.08 * delta)
			cc.mana = minf(cc.max_mana, cc.mana + cc.max_mana * 0.08 * delta)
		# Passive gold income.
		cc.set_meta("gold_acc", float(cc.get_meta("gold_acc", 0.0)) + delta * 2.0)
		if float(cc.get_meta("gold_acc")) >= 1.0:
			cc.gold += int(cc.get_meta("gold_acc"))
			cc.set_meta("gold_acc", fmod(float(cc.get_meta("gold_acc")), 1.0))


func _update_camera(delta: float) -> void:
	if player == null:
		return
	var focus := player.global_position
	var want := Vector3(focus.x, CAMERA_HEIGHT, focus.z + CAMERA_BACK)
	camera.global_position = camera.global_position.lerp(want, clampf(6.0 * delta, 0.0, 1.0))
	camera.look_at(camera.global_position + Vector3(0, -CAMERA_HEIGHT, -CAMERA_BACK), Vector3.UP)

# ---------------------------------------------------------------- input

func _poll_direct_input() -> void:
	if player == null:
		return
	var v := Vector2.ZERO
	if InputMap.has_action("move_left"):
		v = Input.get_vector("move_left", "move_right", "move_up", "move_down")
	if hud and hud.has_method("joystick_vector"):
		var jv: Vector2 = hud.joystick_vector()
		if jv.length() > 0.15:
			v = jv
	player.direct_input = v
	if _rmb_held and player.alive:
		var gp := _ground_point(get_viewport().get_mouse_position())
		player.issue_move(gp)


func _ground_point(screen: Vector2) -> Vector2:
	var from := camera.project_ray_origin(screen)
	var dir := camera.project_ray_normal(screen)
	if absf(dir.y) < 1e-5:
		return Vector2.ZERO
	var t := -from.y / dir.y
	var hit := from + dir * t
	var h: float = map_builder.config["halfSize"]
	return Vector2(clampf(hit.x, -h, h), clampf(hit.z, -h, h))


func _enemy_at(p: Vector2) -> Node:
	if player == null:
		return null
	var best: Node = null
	var bd := 2.2
	for e in _enemy_nodes(player):
		var d := _pos_of(e).distance_to(p)
		var r := 1.2
		if e is ChampionController:
			if (e as ChampionController).stealthed:
				continue
			r = 1.6
		if d < bd + r - 1.2 and d < bd + 1.0:
			bd = d
			best = e
	return best


func _handle_tap(screen: Vector2, attack_move: bool = false) -> void:
	if player == null or not player.alive:
		return
	var gp := _ground_point(screen)
	var enemy := _enemy_at(gp)
	if enemy and not attack_move:
		player.issue_attack(enemy)
		show_move_indicator(player, _pos_of(enemy), true)
		return
	if attack_move:
		player.issue_attack_move(gp)
	else:
		player.issue_move(gp)
	show_move_indicator(player, collision.clamp_destination(gp, ChampionController.RADIUS), attack_move)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_press_active = true
				_press_dragged = false
				_press_pos = mb.position
			elif _press_active:
				_press_active = false
				if _press_dragged:
					show_move_indicator(player, player.move_target)
				else:
					_handle_tap(mb.position)
		elif mb.button_index == MOUSE_BUTTON_RIGHT:
			_rmb_held = mb.pressed
			if mb.pressed:
				_handle_tap(mb.position)
				_rmb_held = true
	elif event is InputEventMouseMotion and _press_active:
		var mm := event as InputEventMouseMotion
		if mm.position.distance_to(_press_pos) > TAP_DRAG_THRESHOLD:
			_press_dragged = true
		if _press_dragged and player and player.alive:
			# Drag-to-move: steer continuously toward the finger / cursor on the ground.
			player.issue_move(_ground_point(mm.position))
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed:
			_press_active = true
			_press_dragged = false
			_press_touch = true
			_press_pos = st.position
		elif _press_active:
			_press_active = false
			if not _press_dragged:
				_handle_tap(st.position)
	elif event is InputEventScreenDrag and _press_active:
		var sd := event as InputEventScreenDrag
		if sd.position.distance_to(_press_pos) > TAP_DRAG_THRESHOLD:
			_press_dragged = true
		if _press_dragged and player and player.alive:
			player.issue_move(_ground_point(sd.position))
	elif event.is_action_pressed("ability_q"):
		cast_ability(player, "Q")
	elif event.is_action_pressed("ability_w"):
		cast_ability(player, "W")
	elif event.is_action_pressed("ability_e"):
		cast_ability(player, "E")
	elif event.is_action_pressed("ability_r"):
		cast_ability(player, "R")
	elif event.is_action_pressed("attack_move"):
		if player:
			var t := find_auto_target(player)
			if t:
				player.issue_attack(t)
	elif event.is_action_pressed("recall"):
		if player:
			player.start_recall()
	elif event.is_action_pressed("toggle_shop"):
		toggle_shop()
	elif event.is_action_pressed("use_health_potion"):
		if player:
			player.use_potion("health")
	elif event.is_action_pressed("use_mana_potion"):
		if player:
			player.use_potion("mana")
	elif event.is_action_pressed("stop"):
		if player:
			player.stop()
	elif event.is_action_pressed("pause_menu"):
		get_tree().change_scene_to_file("res://scenes/Main.tscn")


func toggle_shop() -> void:
	shop_open = not shop_open
	if hud and hud.has_method("set_shop_open"):
		hud.set_shop_open(shop_open)


func near_shop() -> bool:
	if player == null:
		return false
	var f := MapBuilder.fountain_of(map_builder.config, player.team)
	return player.pos2().distance_to(f) <= float(map_builder.config["fountainRadius"]) + 4.0
