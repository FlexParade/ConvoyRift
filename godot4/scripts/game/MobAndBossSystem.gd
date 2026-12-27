class_name MobAndBossSystem
extends Node3D
## Lane mobs, forest camps, the 90-second jungle boss and lane guardian bosses.
##
##  - Lane waves spawn on EVERY lane for BOTH teams on the same tick (synchronized).
##    Only lane mobs (and champions) attack convoys.
##  - Forest mobs (forest_stalker wolf, forest_shaman, forest_golem) are hard-leashed
##    inside their forest and never enter lane corridors. They are scaled to be only
##    slightly bigger than champions (model heights 1.45 / 2.25 / 2.40 m vs 1.9 m).
##    Each has a telegraphed ability: wolf pounce + rending bite, golem AoE ground
##    slam, shaman 3-bolt fan volley + heal/root pulse.
##  - Apex Behemoth jungle boss spawns in the boss pit every 90 seconds.
##  - 3 lane guardian bosses (outer / inner / citadel) per lane on both sides.

signal unit_died(unit: Dictionary, killer: Node)
signal boss_spawned(kind: String)

const WAVE_INTERVAL := 25.0
const FIRST_WAVE_AT := 3.0
const FOREST_RESPAWN := 60.0
const FIRST_FOREST_AT := 15.0
const BEHEMOTH_INTERVAL := 90.0
const GUARDIAN_RESPAWN := 120.0

const MINION_STATS := {
	"melee": {"hp": 450.0, "ad": 14.0, "range": 1.8, "speed": 3.4, "as": 0.8, "radius": 0.6, "gold": 21, "xp": 60.0},
	"caster": {"hp": 290.0, "ad": 24.0, "range": 7.0, "speed": 3.4, "as": 0.67, "radius": 0.55, "gold": 14, "xp": 30.0},
	"siege": {"hp": 1500.0, "ad": 70.0, "range": 8.0, "speed": 2.9, "as": 0.6, "radius": 1.3, "gold": 110, "xp": 190.0},
}

## Forest mobs use their authored model size (scale 1.0): slightly bigger than champions.
const FOREST_SPECS := {
	"forest_stalker": {"hp": 760.0, "ad": 42.0, "speed": 2.8, "range": 2.0, "as": 1.15, "radius": 0.9, "armor": 20.0, "gold": 80, "xp": 105.0, "model": "forest_stalker"},
	"forest_golem": {"hp": 2300.0, "ad": 95.0, "speed": 2.4, "range": 2.8, "as": 0.55, "radius": 1.4, "armor": 60.0, "gold": 190, "xp": 240.0, "model": "forest_golem"},
	"forest_shaman": {"hp": 1150.0, "ad": 78.0, "speed": 2.5, "range": 8.5, "as": 0.7, "radius": 1.0, "armor": 28.0, "gold": 150, "xp": 200.0, "model": "forest_shaman"},
	"apex_behemoth": {"hp": 5200.0, "ad": 165.0, "speed": 2.2, "range": 3.8, "as": 0.5, "radius": 2.2, "armor": 70.0, "gold": 500, "xp": 520.0, "model": "apex_behemoth"},
}

const GUARDIAN_STATS := {
	"outer": {"hp": 2600.0, "ad": 85.0, "armor": 45.0, "range": 7.5, "scale": 1.25, "gold": 160, "xp": 200.0, "model": "lane_elite"},
	"inner": {"hp": 3400.0, "ad": 105.0, "armor": 55.0, "range": 7.5, "scale": 1.15, "gold": 220, "xp": 270.0, "model": "forest_golem"},
	"citadel": {"hp": 4400.0, "ad": 130.0, "armor": 65.0, "range": 8.0, "scale": 1.3, "gold": 300, "xp": 360.0, "model": "forest_golem"},
}

var match_ref: Node = null
var collision: CollisionSystem = null
var cfg: Dictionary = {}

var minions: Array = []
var monsters: Array = []
var projectiles: Array = []
var telegraphs: Array = []

var next_wave_at := FIRST_WAVE_AT
var wave_count := 0
var next_forest_at := FIRST_FOREST_AT
var forest_wave := 0
var next_behemoth_at := BEHEMOTH_INTERVAL
var _uid := 0


func setup(p_match: Node, p_collision: CollisionSystem, p_cfg: Dictionary) -> void:
	match_ref = p_match
	collision = p_collision
	cfg = p_cfg
	for arr in [minions, monsters]:
		for u in arr:
			var n: Node = u["node"]
			if is_instance_valid(n):
				n.queue_free()
	for p in projectiles:
		(p["node"] as Node).queue_free()
	minions.clear()
	monsters.clear()
	projectiles.clear()
	next_wave_at = FIRST_WAVE_AT
	wave_count = 0
	next_forest_at = FIRST_FOREST_AT
	forest_wave = 0
	next_behemoth_at = BEHEMOTH_INTERVAL
	spawn_lane_guardians()
	spawn_forest_camps()


func _new_id(prefix: String) -> String:
	_uid += 1
	return "%s_%d" % [prefix, _uid]


func _make_unit(model_key: String, pos: Vector2, scale: float, team: String) -> Dictionary:
	var node := Node3D.new()
	node.position = Vector3(pos.x, 0.0, pos.y)
	add_child(node)
	var model := MapBuilder.instantiate_model(MapBuilder.model_path(model_key))
	model.scale = Vector3.ONE * scale
	node.add_child(model)
	var anim := MapBuilder.find_animation_player(model)
	if anim:
		for a in anim.get_animation_list():
			if a in ["Idle", "Walk"]:
				anim.get_animation(a).loop_mode = Animation.LOOP_LINEAR
		if anim.has_animation("Idle"):
			anim.play("Idle")
	return {"node": node, "model": model, "anim": anim, "anim_name": "Idle"}


func _add_bar(u: Dictionary, color: Color, width: float, height: float) -> void:
	var holder := Node3D.new()
	holder.position = Vector3(0, height, 0)
	(u["node"] as Node3D).add_child(holder)
	var bg := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(width, 0.14)
	bg.mesh = q
	var bgm := StandardMaterial3D.new()
	bgm.albedo_color = Color(0.05, 0.05, 0.06)
	bgm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bgm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bg.material_override = bgm
	holder.add_child(bg)
	var fill := MeshInstance3D.new()
	var fq := QuadMesh.new()
	fq.size = Vector2(width * 0.95, 0.1)
	fill.mesh = fq
	var fm := StandardMaterial3D.new()
	fm.albedo_color = color
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	fm.render_priority = 1
	fill.material_override = fm
	fill.position = Vector3(0, 0, 0.01)
	holder.add_child(fill)
	u["bar"] = fill
	u["bar_w"] = width * 0.95


func _update_bar(u: Dictionary) -> void:
	var fill = u.get("bar")
	if fill == null or not is_instance_valid(fill):
		return
	var f := clampf(float(u["hp"]) / maxf(float(u["max_hp"]), 1.0), 0.0, 1.0)
	(fill as MeshInstance3D).scale.x = maxf(f, 0.001)
	(fill as MeshInstance3D).position.x = -(1.0 - f) * float(u["bar_w"]) * 0.5


func _team_color(team: String) -> Color:
	if team == "blue":
		return Color(0.35, 0.65, 1.0)
	if team == "red":
		return Color(1.0, 0.4, 0.35)
	return Color(0.75, 0.45, 0.95)


func _play(u: Dictionary, anim_name: String) -> void:
	var anim = u.get("anim")
	if anim == null or u.get("anim_name", "") == anim_name:
		return
	if (anim as AnimationPlayer).has_animation(anim_name):
		u["anim_name"] = anim_name
		(anim as AnimationPlayer).play(anim_name, 0.15)

# ---------------------------------------------------------------- spawning

## Synchronized lane wave: every lane, both teams, on the same tick. The lead mob
## of each wave stands directly ON the lane start point.
func spawn_wave() -> void:
	wave_count += 1
	var siege := wave_count % 3 == 0
	var t := float(match_ref.get("match_time")) if match_ref else 0.0
	var scale := 1.0 + t / 240.0
	for lane in cfg["lanes"]:
		for team in ["blue", "red"]:
			var path := MapBuilder.lane_path(cfg, lane["id"], team)
			var start: Vector2 = path[0]
			var fwd := ((path[1] as Vector2) - start).normalized()
			var side := Vector2(-fwd.y, fwd.x)
			var types: Array = ["melee", "melee", "melee", "caster", "caster", "caster"]
			if siege:
				types.append("siege")
			for i in range(types.size()):
				var type: String = types[i]
				var row := i / 3
				var col := (i % 3) - 1
				# Row 0 is centred on the start point; later rows trail behind it.
				var p := start - fwd * float(row) * 1.8 + side * float(col) * 1.3
				if collision:
					p = collision.resolve(p, float(MINION_STATS[type]["radius"]))
				_spawn_minion(type, team, lane["id"], p, path, scale)
	if match_ref and match_ref.has_method("announce"):
		match_ref.announce("Minion wave %d marches out on all lanes!" % wave_count)


func _spawn_minion(type: String, team: String, lane: String, p: Vector2, path: Array, scale: float) -> void:
	var s: Dictionary = MINION_STATS[type]
	var elite := type == "siege"
	var model_key := "lane_elite" if elite else "lane_minion"
	var u := _make_unit(model_key, p, 1.45 if elite else 1.0, team)
	(u["node"] as Node3D).name = _new_id("minion")
	u.merge({
		"id": (u["node"] as Node3D).name, "kind": "minion", "type": type, "team": team, "lane": lane,
		"hp": float(s["hp"]) * scale, "max_hp": float(s["hp"]) * scale, "ad": float(s["ad"]) * scale,
		"range": s["range"], "speed": s["speed"], "as": s["as"], "radius": s["radius"], "body_radius": s["radius"],
		"armor": 8.0, "gold": s["gold"], "xp": s["xp"], "alive": true, "cooldown": 0.0, "target": null,
		"wp": 1, "path": path, "facing": 0.0, "moving": false, "slow": 0.0,
	})
	(u["node"] as Node3D).set_meta("unit", true)
	_add_bar(u, _team_color(team), 1.1 if not elite else 1.6, 1.7 if not elite else 2.6)
	minions.append(u)


func spawn_forest_camps() -> void:
	forest_wave += 1
	var golem_wave := forest_wave % 2 == 0
	var dens: Array = cfg["forestDens"]
	for i in range(dens.size()):
		var den: Dictionary = dens[i]
		if den["id"] == "center-grove" and cfg["mode"] == "5v5":
			continue
		var alive_here := false
		for m in monsters:
			if m["alive"] and m.get("den", "") == den["id"] and m["kind"] == "monster":
				alive_here = true
		if alive_here:
			continue
		if golem_wave and i % 2 == 0:
			spawn_forest_mob(den, "forest_golem", Vector2.ZERO)
			spawn_forest_mob(den, "forest_shaman", Vector2(2.2, 1.1))
		else:
			var pack := 2 if cfg["mode"] == "2v2" else 3
			for k in range(pack):
				spawn_forest_mob(den, "forest_stalker", Vector2(float(k - 1) * 1.6, float(k - 1) * 0.8))
			if i % 2 == 1:
				spawn_forest_mob(den, "forest_shaman", Vector2(2.4, 1.2))


func spawn_forest_mob(den: Dictionary, archetype: String, offset: Vector2) -> Dictionary:
	var s: Dictionary = FOREST_SPECS[archetype]
	var p: Vector2 = (den["position"] as Vector2) + offset
	p = MapBuilder.clamp_to_forest(cfg, den, p)
	if collision:
		p = collision.resolve(p, float(s["radius"]))
		p = MapBuilder.clamp_to_forest(cfg, den, p)
	var u := _make_unit(s["model"], p, 1.0, "neutral")
	(u["node"] as Node3D).name = _new_id(archetype)
	var t := float(match_ref.get("match_time")) if match_ref else 0.0
	var scale := 1.0 + t / 600.0
	u.merge({
		"id": (u["node"] as Node3D).name, "kind": "monster", "archetype": archetype, "team": "neutral",
		"den": den["id"], "den_ref": den, "home": den["position"], "hp": float(s["hp"]) * scale,
		"max_hp": float(s["hp"]) * scale, "ad": float(s["ad"]) * scale, "range": s["range"], "speed": s["speed"],
		"as": s["as"], "radius": s["radius"], "body_radius": s["radius"], "armor": s["armor"], "gold": s["gold"],
		"xp": s["xp"], "alive": true, "cooldown": 0.0, "target": null, "facing": 0.0, "returning": false,
		"ability_cd": 4.0, "telegraph": 0.0, "telegraph_kind": "", "telegraph_target": Vector2.ZERO,
		"boss": archetype == "apex_behemoth", "respawn": 0.0, "slow": 0.0, "patrol_t": randf() * TAU,
	})
	_add_bar(u, _team_color("neutral"), 1.4, 2.9 if archetype != "forest_stalker" else 2.0)
	monsters.append(u)
	return u


func spawn_behemoth() -> void:
	for m in monsters:
		if m["alive"] and m.get("boss", false):
			return
	var pit: Vector2 = cfg["bossPit"]
	var den: Dictionary = cfg["forestDens"][0]
	for d in cfg["forestDens"]:
		if (d["position"] as Vector2).distance_to(pit) < (den["position"] as Vector2).distance_to(pit):
			den = d
	var boss_den := den.duplicate()
	boss_den["position"] = pit
	var b := spawn_forest_mob(boss_den, "apex_behemoth", Vector2.ZERO)
	b["home"] = pit
	boss_spawned.emit("apex_behemoth")
	if match_ref:
		if match_ref.has_method("announce"):
			match_ref.announce("JUNGLE BOSS: the Apex Behemoth has spawned in the boss pit!")
		if match_ref.has_method("play_sfx"):
			match_ref.play_sfx("jungle_spawn_roar")


func spawn_lane_guardians() -> void:
	for g in cfg["laneGuardians"]:
		var st: Dictionary = GUARDIAN_STATS[g["tier"]]
		var p: Vector2 = g["position"]
		var u := _make_unit(st["model"], p, float(st["scale"]), g["team"])
		(u["node"] as Node3D).name = String(g["id"]).replace("-", "_")
		(u["node"] as Node3D).rotation.y = PI / 4.0 if g["team"] == "blue" else -PI * 0.75
		u.merge({
			"id": g["id"], "kind": "guardian", "team": g["team"], "tier": g["tier"], "lane": g["lane"],
			"home": p, "hp": st["hp"], "max_hp": st["hp"], "ad": st["ad"], "range": st["range"],
			"speed": 0.0, "as": 0.7, "radius": 1.3, "body_radius": 1.3, "armor": st["armor"],
			"gold": st["gold"], "xp": st["xp"], "alive": true, "cooldown": 0.0, "target": null,
			"respawn": 0.0, "boss": true,
		})
		_add_bar(u, _team_color(g["team"]), 2.0, 3.4)
		monsters.append(u)

# ---------------------------------------------------------------- queries

func unit_for_node(n: Node) -> Dictionary:
	for u in minions:
		if u["node"] == n:
			return u
	for u in monsters:
		if u["node"] == n:
			return u
	return {}


func pos_of(u: Dictionary) -> Vector2:
	var n := u["node"] as Node3D
	return Vector2(n.position.x, n.position.z)


func damage_unit(u: Dictionary, amount: float, damage_type: String, source: Node) -> float:
	if not u["alive"]:
		return 0.0
	var resist: float = float(u["armor"]) if damage_type != "true" else 0.0
	var dmg := amount * 100.0 / (100.0 + resist)
	u["hp"] = float(u["hp"]) - dmg
	if source != null and is_instance_valid(source) and source is ChampionController:
		u["last_hit"] = source
		if u["kind"] == "monster" and u["team"] == "neutral" and u["target"] == null:
			u["target"] = source
	if float(u["hp"]) <= 0.0:
		u["hp"] = 0.0
		u["alive"] = false
		var body := u["node"] as Node3D
		var tw := body.create_tween()
		tw.tween_property(body, "rotation:x", -1.15, 0.48).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		tw.tween_interval(0.28)
		tw.tween_callback(func() -> void:
			if is_instance_valid(body) and not u["alive"]:
				body.visible = false
		)
		if u["kind"] == "guardian":
			u["respawn"] = GUARDIAN_RESPAWN
		unit_died.emit(u, source)
		if match_ref and match_ref.has_method("on_unit_died"):
			match_ref.on_unit_died(u, source)
	return dmg


func _champ_pos(c: Node) -> Vector2:
	var n := c as Node3D
	return Vector2(n.global_position.x, n.global_position.z)

# ---------------------------------------------------------------- update

func tick(delta: float, champions: Array, convoys: Array, structures: Array) -> void:
	var t := float(match_ref.get("match_time")) if match_ref else 0.0
	if t >= next_wave_at:
		spawn_wave()
		next_wave_at += WAVE_INTERVAL
	if t >= next_forest_at:
		spawn_forest_camps()
		next_forest_at += FOREST_RESPAWN
	if t >= next_behemoth_at:
		spawn_behemoth()
		next_behemoth_at += BEHEMOTH_INTERVAL

	for m in minions:
		if m["alive"]:
			_update_minion(m, delta, champions, convoys, structures)
	for m in monsters:
		if not m["alive"]:
			if m["kind"] == "guardian":
				m["respawn"] = float(m["respawn"]) - delta
				if float(m["respawn"]) <= 0.0:
					m["alive"] = true
					m["hp"] = m["max_hp"]
					(m["node"] as Node3D).visible = true
			continue
		if m["kind"] == "guardian":
			_update_guardian(m, delta, champions)
		else:
			_update_forest(m, delta, champions)
	_update_projectiles(delta)
	_update_telegraphs(delta)
	_cleanup()


func _cleanup() -> void:
	var keep_m: Array = []
	for m in minions:
		if m["alive"]:
			keep_m.append(m)
		else:
			(m["node"] as Node).queue_free()
			if collision:
				collision.reset_agent(m["id"])
	minions = keep_m
	var keep_f: Array = []
	for m in monsters:
		if m["alive"] or m["kind"] == "guardian":
			keep_f.append(m)
		else:
			(m["node"] as Node).queue_free()
	monsters = keep_f


func _move_unit(u: Dictionary, goal: Vector2, speed: float, delta: float) -> bool:
	var p := pos_of(u)
	var r: float = u["radius"]
	var res: Dictionary
	if collision:
		res = collision.move_toward(u["id"], p, goal, speed, delta, r, 0.15)
	else:
		var to := goal - p
		var np := p + to.normalized() * minf(speed * delta, to.length())
		res = {"pos": np, "dir": to.normalized(), "arrived": to.length() < 0.15}
	var np2: Vector2 = res["pos"]
	var node := u["node"] as Node3D
	node.position.x = np2.x
	node.position.z = np2.y
	var d: Vector2 = res["dir"]
	if d.length() > 0.01:
		var want := atan2(d.x, d.y)
		node.rotation.y = lerp_angle(node.rotation.y, want, clampf(10.0 * delta, 0.0, 1.0))
	return bool(res["arrived"])


func _face_point(u: Dictionary, tp: Vector2, delta: float) -> void:
	var p := pos_of(u)
	var d := tp - p
	if d.length() < 1e-3:
		return
	var node := u["node"] as Node3D
	node.rotation.y = lerp_angle(node.rotation.y, atan2(d.x, d.y), clampf(10.0 * delta, 0.0, 1.0))


func _valid(t) -> bool:
	if t == null:
		return false
	if t is Dictionary:
		return bool(t.get("alive", false))
	if not is_instance_valid(t):
		return false
	var a = t.get("alive")
	return a == null or bool(a)


func _tpos(t) -> Vector2:
	if t is Dictionary:
		if t.has("pos"):
			return t["pos"]
		return pos_of(t)
	return _champ_pos(t)


func _tradius(t) -> float:
	if t is Dictionary:
		return float(t.get("radius", 1.0))
	var r = t.get("body_radius")
	return float(r) if r != null else 0.6


func _thidden(t) -> bool:
	if t is ChampionController:
		return (t as ChampionController).stealthed
	return false


func _deal(u: Dictionary, t, dmg: float, dtype: String) -> void:
	if match_ref and match_ref.has_method("deal_damage"):
		var target_node: Node = t["node"] if t is Dictionary else t
		match_ref.deal_damage(u["node"], target_node, dmg, dtype)

# ---- lane minions

func _acquire_minion_target(m: Dictionary, champions: Array, convoys: Array, structures: Array) -> Variant:
	var p := pos_of(m)
	var best = null
	var best_score := INF
	var aggro := 8.5
	for o in minions:
		if not o["alive"] or o["team"] == m["team"]:
			continue
		var d := p.distance_to(pos_of(o))
		if d <= aggro and d < best_score:
			best_score = d
			best = o
	if best != null:
		return best
	# Enemy convoys stationed at lane crystals are valid lane-mob targets.
	for c in convoys:
		if not c["alive"] or c["team"] == m["team"]:
			continue
		var d := p.distance_to(c["pos"]) + 100.0
		if p.distance_to(c["pos"]) <= aggro + float(c["radius"]) and d < best_score:
			best_score = d
			best = c
	for ch in champions:
		var champ := ch as ChampionController
		if champ == null or not champ.alive or champ.team == m["team"] or champ.stealthed:
			continue
		var d := p.distance_to(champ.pos2()) + 200.0
		if p.distance_to(champ.pos2()) <= aggro and d < best_score:
			best_score = d
			best = champ
	for s in structures:
		if not s["alive"] or s["team"] == m["team"]:
			continue
		if s["kind"] == "nexus" and not s.get("vulnerable", false):
			continue
		var dd := p.distance_to(s["pos"])
		if dd <= aggro + float(s["radius"]) and dd + 300.0 < best_score:
			best_score = dd + 300.0
			best = s
	return best


func _update_minion(m: Dictionary, delta: float, champions: Array, convoys: Array, structures: Array) -> void:
	m["cooldown"] = maxf(0.0, float(m["cooldown"]) - delta)
	var p := pos_of(m)
	var t = m["target"]
	if not _valid(t) or p.distance_to(_tpos(t)) > 11.0 or _thidden(t):
		t = _acquire_minion_target(m, champions, convoys, structures)
		m["target"] = t
	var before := p
	if t != null:
		var tp := _tpos(t)
		var reach: float = float(m["range"]) + float(m["radius"]) + _tradius(t)
		if p.distance_to(tp) <= reach:
			_face_point(m, tp, delta)
			if float(m["cooldown"]) <= 0.0:
				m["cooldown"] = 1.0 / float(m["as"])
				_play(m, "Attack")
				m["anim_name"] = ""
				if m["type"] == "melee":
					_deal(m, t, float(m["ad"]), "physical")
				else:
					_launch(m, t, float(m["ad"]), 24.0, _team_color(m["team"]), true)
		else:
			_move_unit(m, tp, float(m["speed"]), delta)
	else:
		var path: Array = m["path"]
		var idx: int = m["wp"]
		if idx < path.size():
			if _move_unit(m, path[idx], float(m["speed"]), delta):
				m["wp"] = idx + 1
		else:
			for s in structures:
				if s["kind"] == "nexus" and s["team"] != m["team"] and s["alive"] and s.get("vulnerable", false):
					m["target"] = s
	var moved := pos_of(m).distance_to(before) > 0.01
	if moved:
		_play(m, "Walk")
		var anim = m.get("anim")
		if anim:
			(anim as AnimationPlayer).speed_scale = 1.1
	elif t == null or float(m["cooldown"]) > 0.6:
		_play(m, "Idle")
	_separate(m)
	_update_bar(m)


## Soft separation so lane mobs don't stack inside each other.
func _separate(m: Dictionary) -> void:
	var p := pos_of(m)
	var push := Vector2.ZERO
	for o in minions:
		if o == m or not o["alive"]:
			continue
		var d := p - pos_of(o)
		var min_d: float = float(m["radius"]) + float(o["radius"])
		var l := d.length()
		if l < min_d and l > 1e-4 and o["team"] == m["team"]:
			push += d / l * (min_d - l) * 0.5
	if push.length() > 0.0:
		var np := p + push.limit_length(0.2)
		if collision:
			np = collision.resolve(np, float(m["radius"]))
		(m["node"] as Node3D).position.x = np.x
		(m["node"] as Node3D).position.z = np.y

# ---- forest mobs

func _forest_target(m: Dictionary, champions: Array) -> ChampionController:
	var den: Dictionary = m["den_ref"]
	var home: Vector2 = m["home"]
	var leash: float = den["leashRadius"]
	var best: ChampionController = null
	var bd := INF
	for ch in champions:
		var c := ch as ChampionController
		if c == null or not c.alive or c.stealthed:
			continue
		var cp := c.pos2()
		# Only champions that enter the forest aggro the camp.
		if cp.distance_to(home) > leash + 2.0:
			continue
		if MapBuilder.is_in_lane_corridor(cfg, cp):
			continue
		var d := pos_of(m).distance_to(cp)
		if d < bd:
			bd = d
			best = c
	return best


func _update_forest(m: Dictionary, delta: float, champions: Array) -> void:
	var den: Dictionary = m["den_ref"]
	var home: Vector2 = m["home"]
	m["cooldown"] = maxf(0.0, float(m["cooldown"]) - delta)
	m["ability_cd"] = float(m["ability_cd"]) - delta
	var p := pos_of(m)
	var before := p

	# Resolve an in-progress telegraphed ability.
	if float(m["telegraph"]) > 0.0:
		m["telegraph"] = float(m["telegraph"]) - delta
		if float(m["telegraph"]) <= 0.0:
			_resolve_telegraph(m, champions)
		_update_bar(m)
		return

	var target := m["target"] as ChampionController if m["target"] is ChampionController else null
	if target != null and (not is_instance_valid(target) or not target.alive or target.stealthed):
		target = null
	if target != null:
		var leash_home := target.pos2().distance_to(home) > float(den["leashRadius"]) + 3.0
		if leash_home or MapBuilder.is_in_lane_corridor(cfg, target.pos2()):
			target = null
	if target == null:
		target = _forest_target(m, champions)
	m["target"] = target

	if target == null:
		# Return home / idle patrol inside the camp. Regenerate while leashed home.
		if p.distance_to(home) > 1.2:
			_move_unit(m, home, float(m["speed"]), delta)
			m["returning"] = true
		else:
			m["returning"] = false
			m["hp"] = minf(float(m["max_hp"]), float(m["hp"]) + float(m["max_hp"]) * 0.04 * delta)
			m["patrol_t"] = float(m["patrol_t"]) + delta
	else:
		var tp := target.pos2()
		var d := p.distance_to(tp)
		var arch: String = m["archetype"]
		# Telegraphed abilities on their own cooldown.
		if float(m["ability_cd"]) <= 0.0 and d < float(m["range"]) + 4.5:
			_start_telegraph(m, target)
		else:
			var reach: float = float(m["range"]) + float(m["radius"]) + 0.55
			if d <= reach:
				_face_point(m, tp, delta)
				if float(m["cooldown"]) <= 0.0:
					m["cooldown"] = 1.0 / float(m["as"])
					_play(m, "Attack")
					m["anim_name"] = ""
					if arch == "forest_shaman":
						_shaman_volley(m, target)
					elif arch == "forest_stalker":
						_deal(m, target, float(m["ad"]), "physical") # rending bite
					else:
						_slam(m, champions, tp, float(m["ad"]), 3.4)
			else:
				# Chase, but never beyond the forest leash.
				var goal := tp
				var probe := MapBuilder.clamp_to_forest(cfg, den, goal)
				_move_unit(m, probe, float(m["speed"]), delta)

	# HARD LEASH: always pull back inside the forest and out of lane corridors.
	var after := pos_of(m)
	var clamped := MapBuilder.clamp_to_forest(cfg, den, after)
	if m.get("boss", false):
		var dl := after.distance_to(home)
		clamped = after if dl <= float(den["leashRadius"]) else home + (after - home) / dl * float(den["leashRadius"])
	if collision:
		clamped = collision.resolve(clamped, float(m["radius"]))
		clamped = MapBuilder.clamp_to_forest(cfg, den, clamped) if not m.get("boss", false) else clamped
	(m["node"] as Node3D).position.x = clamped.x
	(m["node"] as Node3D).position.z = clamped.y

	var moving := pos_of(m).distance_to(before) > 0.01
	_play(m, "Walk" if moving else "Idle")
	_update_bar(m)


func _start_telegraph(m: Dictionary, target: ChampionController) -> void:
	var arch: String = m["archetype"]
	var kind := "pounce"
	var dur := 0.4
	var radius := 2.0
	if arch == "forest_golem" or arch == "apex_behemoth":
		kind = "slam"
		dur = 0.65
		radius = 4.0 if arch == "forest_golem" else 5.0
	elif arch == "forest_shaman":
		kind = "pulse"
		dur = 0.55
		radius = 4.5
	m["telegraph"] = dur
	m["telegraph_kind"] = kind
	m["telegraph_target"] = target.pos2() if kind != "pulse" else pos_of(m)
	m["telegraph_victim"] = target
	m["ability_cd"] = 9.0 if kind != "pounce" else 7.0
	_add_telegraph(m["telegraph_target"], radius, dur, Color(1.0, 0.45, 0.2) if kind != "pulse" else Color(0.3, 0.95, 0.55))


func _resolve_telegraph(m: Dictionary, champions: Array) -> void:
	var kind: String = m["telegraph_kind"]
	var den: Dictionary = m["den_ref"]
	var victim = m.get("telegraph_victim")
	if kind == "pounce":
		# Wolf pounce: leap toward the marked spot (still inside the forest), then rend.
		var goal: Vector2 = m["telegraph_target"]
		var p := pos_of(m)
		var dest := p + (goal - p).limit_length(5.0)
		dest = MapBuilder.clamp_to_forest(cfg, den, dest)
		if collision:
			dest = collision.slide(p, dest - p, float(m["radius"]))
		(m["node"] as Node3D).position.x = dest.x
		(m["node"] as Node3D).position.z = dest.y
		_play(m, "Attack")
		m["anim_name"] = ""
		for ch in champions:
			var c := ch as ChampionController
			if c and c.alive and c.pos2().distance_to(dest) <= 2.2:
				_deal(m, c, float(m["ad"]) * 1.6, "physical")
				c.apply_cc({"type": "slow", "duration": 1.5, "strength": 0.3})
	elif kind == "slam":
		var tp: Vector2 = m["telegraph_target"]
		_play(m, "Attack")
		m["anim_name"] = ""
		for ch in champions:
			var c := ch as ChampionController
			if c and c.alive and c.pos2().distance_to(tp) <= (4.0 if m["archetype"] == "forest_golem" else 5.0):
				_deal(m, c, float(m["ad"]) * 1.35, "physical")
				c.apply_cc({"type": "slow", "duration": 1.5, "strength": 0.35})
	elif kind == "pulse":
		# Shaman heal/root pulse: heal nearby forest allies, root champions in the ring.
		var p := pos_of(m)
		for o in monsters:
			if o["alive"] and o["kind"] == "monster" and pos_of(o).distance_to(p) <= 6.0:
				o["hp"] = minf(float(o["max_hp"]), float(o["hp"]) + float(o["max_hp"]) * 0.08)
		for ch in champions:
			var c := ch as ChampionController
			if c and c.alive and c.pos2().distance_to(p) <= 4.5:
				_deal(m, c, float(m["ad"]) * 0.6, "magic")
				c.apply_cc({"type": "root", "duration": 1.0})
	m["telegraph_kind"] = ""


func _slam(m: Dictionary, champions: Array, tp: Vector2, dmg: float, radius: float) -> void:
	for ch in champions:
		var c := ch as ChampionController
		if c and c.alive and c.pos2().distance_to(tp) <= radius:
			_deal(m, c, dmg, "physical")


func _shaman_volley(m: Dictionary, target: ChampionController) -> void:
	var p := pos_of(m)
	var tp := target.pos2()
	var base := atan2(tp.x - p.x, tp.y - p.y)
	for spread in [-0.18, 0.0, 0.18]:
		var ang: float = base + spread
		var dir := Vector2(sin(ang), cos(ang))
		_spawn_projectile(p, dir, 19.0, float(m["ad"]) * (0.65 if spread == 0.0 else 0.45), "magic", Color(0.2, 0.85, 0.5),
			target if spread == 0.0 else null, m, "neutral", 24.0)


func _update_guardian(m: Dictionary, delta: float, champions: Array) -> void:
	m["cooldown"] = maxf(0.0, float(m["cooldown"]) - delta)
	var p := pos_of(m)
	var best: Node = null
	var bd := float(m["range"]) + float(m["radius"])
	for ch in champions:
		var c := ch as ChampionController
		if c == null or not c.alive or c.team == m["team"] or c.stealthed:
			continue
		var d := p.distance_to(c.pos2())
		if d <= bd:
			bd = d
			best = c
	if best == null:
		for o in minions:
			if not o["alive"] or o["team"] == m["team"]:
				continue
			var d := p.distance_to(pos_of(o))
			if d <= float(m["range"]) + float(m["radius"]) and (best == null or d < bd):
				bd = d
				best = o["node"]
		m["hp"] = minf(float(m["max_hp"]), float(m["hp"]) + float(m["max_hp"]) * 0.01 * delta)
	if best != null:
		var tp := Vector2((best as Node3D).global_position.x, (best as Node3D).global_position.z)
		_face_point(m, tp, delta)
		if float(m["cooldown"]) <= 0.0:
			m["cooldown"] = 1.0 / float(m["as"])
			_play(m, "Attack")
			m["anim_name"] = ""
			_launch(m, best, float(m["ad"]), 22.0, _team_color(m["team"]), true)
	else:
		_play(m, "Idle")
	_update_bar(m)

# ---- projectiles & telegraphs

func _launch(u: Dictionary, target, dmg: float, speed: float, color: Color, homing: bool) -> void:
	var p := pos_of(u)
	var tp := _tpos(target)
	var dir := (tp - p).normalized()
	var tnode: Node = target["node"] if target is Dictionary else target
	_spawn_projectile(p, dir, speed, dmg, "physical" if u["kind"] == "minion" else "magic", color, tnode if homing else null, u, u["team"], 30.0, target if target is Dictionary else null)


func _spawn_projectile(p: Vector2, dir: Vector2, speed: float, dmg: float, dtype: String, color: Color, homing_target, owner: Dictionary, team: String, max_dist: float, dict_target = null) -> void:
	var node := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.22
	sm.height = 0.44
	node.mesh = sm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.emission_enabled = true
	mat.emission = color
	mat.emission_energy_multiplier = 2.5
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	node.material_override = mat
	node.position = Vector3(p.x, 1.1, p.y)
	add_child(node)
	projectiles.append({"node": node, "pos": p, "dir": dir, "speed": speed, "damage": dmg, "dtype": dtype,
		"target": homing_target, "dict_target": dict_target, "owner": owner, "team": team, "traveled": 0.0, "max": max_dist})


func _update_projectiles(delta: float) -> void:
	var keep: Array = []
	for pr in projectiles:
		var pos: Vector2 = pr["pos"]
		var dir: Vector2 = pr["dir"]
		var target = pr["target"]
		var homing := false
		if target != null and is_instance_valid(target):
			var ta = target.get("alive")
			homing = ta == null or bool(ta)
			if ta == null and pr["dict_target"] is Dictionary:
				homing = bool((pr["dict_target"] as Dictionary).get("alive", true))
			elif ta == null and match_ref and match_ref.has_method("_alive"):
				homing = match_ref._alive(target)
		if homing:
			var tp := Vector2((target as Node3D).global_position.x, (target as Node3D).global_position.z)
			dir = (tp - pos).normalized()
		var step: float = float(pr["speed"]) * delta
		pos += dir * step
		pr["traveled"] = float(pr["traveled"]) + step
		pr["pos"] = pos
		pr["dir"] = dir
		(pr["node"] as Node3D).position = Vector3(pos.x, 1.1, pos.y)
		var hit := false
		if homing:
			var tp := Vector2((target as Node3D).global_position.x, (target as Node3D).global_position.z)
			if pos.distance_to(tp) < 0.8:
				_projectile_hit(pr, target)
				hit = true
		if not hit and not homing:
			# Straight shots (shaman side bolts) hit the first enemy champion they touch.
			if match_ref and match_ref.has_method("champions_list"):
				for ch in match_ref.champions_list():
					var c := ch as ChampionController
					if c and c.alive and c.team != pr["team"] and c.pos2().distance_to(pos) < 0.8:
						_projectile_hit(pr, c)
						hit = true
						break
		if hit or float(pr["traveled"]) >= float(pr["max"]):
			(pr["node"] as Node).queue_free()
			continue
		keep.append(pr)
	projectiles = keep


func _projectile_hit(pr: Dictionary, target: Node) -> void:
	if match_ref and match_ref.has_method("deal_damage"):
		var owner: Dictionary = pr["owner"]
		var onode: Node = owner["node"] if is_instance_valid(owner.get("node")) else null
		match_ref.deal_damage(onode, target, float(pr["damage"]), pr["dtype"])


func _add_telegraph(p: Vector2, radius: float, duration: float, color: Color) -> void:
	var mi := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = radius
	cyl.bottom_radius = radius
	cyl.height = 0.05
	mi.mesh = cyl
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, 0.4)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.emission_enabled = true
	mat.emission = color
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	mi.position = Vector3(p.x, 0.06, p.y)
	mi.scale = Vector3(0.3, 1, 0.3)
	add_child(mi)
	telegraphs.append({"node": mi, "t": 0.0, "dur": duration})


func _update_telegraphs(delta: float) -> void:
	var keep: Array = []
	for tg in telegraphs:
		tg["t"] = float(tg["t"]) + delta
		var f := clampf(float(tg["t"]) / float(tg["dur"]), 0.0, 1.0)
		var s := lerpf(0.3, 1.0, f)
		(tg["node"] as Node3D).scale = Vector3(s, 1, s)
		if float(tg["t"]) >= float(tg["dur"]) + 0.15:
			(tg["node"] as Node).queue_free()
			continue
		keep.append(tg)
	telegraphs = keep


func next_boss_in() -> float:
	var t := float(match_ref.get("match_time")) if match_ref else 0.0
	return maxf(0.0, next_behemoth_at - t)


func next_wave_in() -> float:
	var t := float(match_ref.get("match_time")) if match_ref else 0.0
	return maxf(0.0, next_wave_at - t)
