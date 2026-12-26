class_name ConvoyDefenseSystem
extends Node3D
## Armored convoys permanently stationed beside BOTH teams' lane crystal turrets in
## EVERY lane. They never spawn from base and never drive anywhere.
##
## Behaviour:
##   - IDLE by default.
##   - When an enemy champion comes within a short self-defense radius (a few
##     metres), an animated gunman pops out of the convoy roof hatch and fires
##     SLOW but POWERFUL HOMING shells at that champion.
##   - When no enemy remains inside the radius, the gunman ducks back into the roof.
##   - Every convoy is a solid obstacle (registered with CollisionSystem).

signal convoy_destroyed(convoy: Dictionary, killer: Node)

const DEFENSE_RADIUS := 6.0        # "a few feet" of self-defense around the convoy
const SHELL_SPEED := 7.5           # slow
const SHELL_DAMAGE := 165.0        # powerful, but not overwhelming
const FIRE_INTERVAL := 2.4         # slow rate of fire
const TURN_RATE := 2.6             # homing turn rate (rad/s)
const POP_TIME := 0.28
const RESPAWN_TIME := 60.0
const CONVOY_RADIUS := 2.3
const STATION_OFFSET := 7.0   # leaves a gap between crystal and convoy wide enough for mobs to pass

var match_ref: Node = null
var collision: CollisionSystem = null
var map_builder: MapBuilder = null
var convoys: Array = []
var shells: Array = []


func setup(p_match: Node, p_collision: CollisionSystem, p_map: MapBuilder) -> void:
	match_ref = p_match
	collision = p_collision
	map_builder = p_map


func clear() -> void:
	for c in convoys:
		var n: Node = c["node"]
		if is_instance_valid(n):
			n.queue_free()
	for s in shells:
		var n: Node = s["node"]
		if is_instance_valid(n):
			n.queue_free()
	convoys.clear()
	shells.clear()


## Station one convoy of each team next to each of that team's lane crystals.
func station_all(cfg: Dictionary) -> void:
	clear()
	var h: float = cfg["halfSize"]
	for t in cfg["turrets"]:
		var lane_id: String = t["lane"]
		var team: String = t["team"]
		var tp: Vector2 = t["position"]
		var path := MapBuilder.lane_path(cfg, lane_id, "blue")
		# Lane direction at the turret.
		var best_i := 0
		var best_d := INF
		for i in range(path.size() - 1):
			var d := MapBuilder.dist_to_segment(tp, path[i], path[i + 1])
			if d < best_d:
				best_d = d
				best_i = i
		var dir := ((path[best_i + 1] as Vector2) - (path[best_i] as Vector2)).normalized()
		var n := Vector2(-dir.y, dir.x)
		# Prefer the side facing the jungle interior / map centre, but stay inside bounds.
		var side := -1.0 if n.dot(tp) > 0.0 else 1.0
		var spot := tp + n * STATION_OFFSET * side
		if maxf(absf(spot.x), absf(spot.y)) > h - 3.0:
			spot = tp - n * STATION_OFFSET * side
		var yaw := atan2(-n.x * side, -n.y * side) # face the lane
		_spawn_convoy("convoy-%s-%s-%s" % [team, lane_id, t["tier"]], team, lane_id, t["id"], spot, yaw)


func _spawn_convoy(id: String, team: String, lane: String, turret_id: String, pos: Vector2, yaw: float) -> void:
	var node := Node3D.new()
	node.name = id.replace("-", "_")
	node.position = Vector3(pos.x, 0, pos.y)
	node.rotation.y = yaw
	add_child(node)

	var model := MapBuilder.instantiate_model(MapBuilder.model_path("convoy_truck_heavy"))
	node.add_child(model)
	_tint(model, team)

	# Roof hatch + gunman (hidden inside until an enemy champion gets close).
	var hatch := MeshInstance3D.new()
	var hb := BoxMesh.new()
	hb.size = Vector3(0.9, 0.08, 0.9)
	hatch.mesh = hb
	var hm := StandardMaterial3D.new()
	hm.albedo_color = Color(0.15, 0.15, 0.17)
	hatch.material_override = hm
	hatch.position = Vector3(0, 2.52, -0.6)
	node.add_child(hatch)

	var gunman := _build_gunman(team)
	gunman.position = Vector3(0, 1.35, -0.6)
	node.add_child(gunman)

	var bar := _build_bar(team)
	node.add_child(bar)

	var c := {
		"id": id, "kind": "convoy", "team": team, "lane": lane, "turret": turret_id,
		"node": node, "gunman": gunman, "pos": pos, "hp": 5400.0, "max_hp": 5400.0,
		"armor": 52.0, "alive": true, "radius": CONVOY_RADIUS, "body_radius": CONVOY_RADIUS,
		"state": "idle", "pop": 0.0, "cooldown": 0.8, "target": null, "respawn": 0.0,
		"bar": bar, "yaw": yaw,
	}
	convoys.append(c)
	if collision:
		collision.add_obstacle(id, pos, CONVOY_RADIUS, "convoy")


func _build_gunman(team: String) -> Node3D:
	var g := Node3D.new()
	g.name = "Gunman"
	var suit := StandardMaterial3D.new()
	suit.albedo_color = Color(0.2, 0.38, 0.75) if team == "blue" else Color(0.72, 0.22, 0.2)
	suit.roughness = 0.7
	var skin := StandardMaterial3D.new()
	skin.albedo_color = Color(0.85, 0.68, 0.55)
	var metal := StandardMaterial3D.new()
	metal.albedo_color = Color(0.18, 0.18, 0.2)
	metal.metallic = 0.8

	var torso := MeshInstance3D.new()
	var tm := CapsuleMesh.new()
	tm.radius = 0.24
	tm.height = 0.8
	torso.mesh = tm
	torso.material_override = suit
	torso.position = Vector3(0, 0.4, 0)
	g.add_child(torso)

	var head := MeshInstance3D.new()
	var hs := SphereMesh.new()
	hs.radius = 0.17
	hs.height = 0.34
	head.mesh = hs
	head.material_override = skin
	head.position = Vector3(0, 0.95, 0)
	g.add_child(head)

	var helmet := MeshInstance3D.new()
	var hlm := SphereMesh.new()
	hlm.radius = 0.19
	hlm.height = 0.24
	helmet.mesh = hlm
	helmet.material_override = suit
	helmet.position = Vector3(0, 1.0, 0)
	g.add_child(helmet)

	var gun := MeshInstance3D.new()
	var gm := BoxMesh.new()
	gm.size = Vector3(0.1, 0.12, 0.95)
	gun.mesh = gm
	gun.material_override = metal
	gun.position = Vector3(0.2, 0.62, 0.42)
	g.add_child(gun)
	g.visible = false
	return g


func _build_bar(team: String) -> Node3D:
	var holder := Node3D.new()
	holder.position = Vector3(0, 3.6, 0)
	var bg := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(3.2, 0.26)
	bg.mesh = q
	var bgm := StandardMaterial3D.new()
	bgm.albedo_color = Color(0.05, 0.05, 0.06)
	bgm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bgm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bg.material_override = bgm
	holder.add_child(bg)
	var fill := MeshInstance3D.new()
	var fq := QuadMesh.new()
	fq.size = Vector2(3.1, 0.19)
	fill.mesh = fq
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color(0.35, 0.65, 1.0) if team == "blue" else Color(1.0, 0.4, 0.35)
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	fm.render_priority = 1
	fill.material_override = fm
	fill.position = Vector3(0, 0, 0.01)
	fill.name = "Fill"
	holder.add_child(fill)
	return holder


func _tint(n: Node, team: String) -> void:
	var meshes: Array = []
	MapBuilder.find_meshes(n, meshes)
	var col := Color(0.3, 0.55, 1.0) if team == "blue" else Color(1.0, 0.35, 0.3)
	for m in meshes:
		var mi := m as MeshInstance3D
		if mi.mesh == null:
			continue
		for s in range(mi.mesh.get_surface_count()):
			var base := mi.get_active_material(s)
			if base is BaseMaterial3D:
				var dup := (base as BaseMaterial3D).duplicate() as BaseMaterial3D
				dup.emission_enabled = true
				dup.emission = col
				dup.emission_energy_multiplier = 0.25
				mi.set_surface_override_material(s, dup)


func convoy_nodes() -> Array:
	var out: Array = []
	for c in convoys:
		if c["alive"]:
			out.append(c["node"])
	return out


func convoy_for_node(n: Node) -> Dictionary:
	for c in convoys:
		if c["node"] == n:
			return c
	return {}


func damage_convoy(c: Dictionary, amount: float, damage_type: String, source: Node) -> float:
	if not c["alive"]:
		return 0.0
	# Only enemy lane mobs and enemy champions may damage convoys.
	if source != null and is_instance_valid(source):
		var kind = source.get("kind")
		if kind == "monster" or kind == "guardian":
			return 0.0
	var resist: float = c["armor"] if damage_type != "true" else 0.0
	var dmg := amount * 100.0 / (100.0 + resist)
	c["hp"] = float(c["hp"]) - dmg
	if float(c["hp"]) <= 0.0:
		c["hp"] = 0.0
		c["alive"] = false
		c["respawn"] = RESPAWN_TIME
		(c["node"] as Node3D).visible = false
		if collision:
			collision.set_active(c["id"], false)
		convoy_destroyed.emit(c, source)
		if match_ref and match_ref.has_method("on_convoy_destroyed"):
			match_ref.on_convoy_destroyed(c, source)
	return dmg


func tick(delta: float, champions: Array) -> void:
	for c in convoys:
		if not c["alive"]:
			c["respawn"] = float(c["respawn"]) - delta
			if float(c["respawn"]) <= 0.0:
				c["alive"] = true
				c["hp"] = c["max_hp"]
				c["state"] = "idle"
				c["pop"] = 0.0
				(c["node"] as Node3D).visible = true
				if collision:
					collision.set_active(c["id"], true)
			continue
		_update_defense(c, delta, champions)
		_update_bar(c)
	_update_shells(delta)


func _update_defense(c: Dictionary, delta: float, champions: Array) -> void:
	var pos: Vector2 = c["pos"]
	var best: Node = null
	var best_d := DEFENSE_RADIUS + CONVOY_RADIUS
	for ch in champions:
		var champ := ch as ChampionController
		if champ == null or not champ.alive or champ.team == c["team"]:
			continue
		if champ.stealthed:
			continue
		var d := pos.distance_to(champ.pos2())
		if d <= best_d:
			best_d = d
			best = champ
	c["target"] = best
	var gunman := c["gunman"] as Node3D
	if best != null:
		c["state"] = "defending"
		c["pop"] = minf(1.0, float(c["pop"]) + delta / POP_TIME)
	else:
		c["state"] = "idle"
		c["pop"] = maxf(0.0, float(c["pop"]) - delta / POP_TIME)
	var pop: float = c["pop"]
	var eased := pop * pop * (3.0 - 2.0 * pop)
	gunman.visible = pop > 0.01
	gunman.position.y = lerpf(1.35, 2.5, eased)

	if best != null:
		var tp := (best as ChampionController).pos2()
		var node := c["node"] as Node3D
		var local_dir := tp - pos
		var want := atan2(local_dir.x, local_dir.y) - node.rotation.y
		gunman.rotation.y = lerp_angle(gunman.rotation.y, want, clampf(8.0 * delta, 0.0, 1.0))
		c["cooldown"] = float(c["cooldown"]) - delta
		if pop >= 0.99 and float(c["cooldown"]) <= 0.0:
			c["cooldown"] = FIRE_INTERVAL
			_fire_shell(c, best)


func _fire_shell(c: Dictionary, target: Node) -> void:
	var node := Node3D.new()
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.32
	sm.height = 0.64
	mi.mesh = sm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.75, 0.25)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.55, 0.1)
	mat.emission_energy_multiplier = 3.0
	mi.material_override = mat
	node.add_child(mi)
	var trail := MeshInstance3D.new()
	var tb := BoxMesh.new()
	tb.size = Vector3(0.12, 0.12, 1.2)
	trail.mesh = tb
	trail.material_override = mat
	trail.position = Vector3(0, 0, -0.7)
	node.add_child(trail)
	var start: Vector2 = c["pos"]
	node.position = Vector3(start.x, 3.0, start.y)
	add_child(node)
	var tp := (target as Node3D).global_position
	var dir := Vector2(tp.x - start.x, tp.z - start.y).normalized()
	shells.append({"node": node, "pos": start, "dir": dir, "target": target, "team": c["team"],
		"owner": c, "life": 6.0, "damage": SHELL_DAMAGE})
	if match_ref and match_ref.has_method("play_sfx"):
		match_ref.play_sfx("turret_shot")


func _update_shells(delta: float) -> void:
	var keep: Array = []
	for s in shells:
		var node := s["node"] as Node3D
		s["life"] = float(s["life"]) - delta
		var target = s["target"]
		var alive_target: bool = target != null and is_instance_valid(target) and bool(target.get("alive"))
		var pos: Vector2 = s["pos"]
		var dir: Vector2 = s["dir"]
		if alive_target:
			var tp := Vector2((target as Node3D).global_position.x, (target as Node3D).global_position.z)
			var want := (tp - pos).normalized()
			# Homing: rotate the heading toward the target at a limited turn rate.
			var cur_a := atan2(dir.x, dir.y)
			var want_a := atan2(want.x, want.y)
			var new_a := rotate_toward(cur_a, want_a, TURN_RATE * delta)
			dir = Vector2(sin(new_a), cos(new_a))
			pos += dir * SHELL_SPEED * delta
			if pos.distance_to(tp) < 0.9:
				if match_ref and match_ref.has_method("deal_damage"):
					match_ref.deal_damage(s["owner"]["node"], target, float(s["damage"]), "physical")
				_explode(pos)
				node.queue_free()
				continue
		else:
			pos += dir * SHELL_SPEED * delta
		s["pos"] = pos
		s["dir"] = dir
		node.position = Vector3(pos.x, 3.0 - (6.0 - float(s["life"])) * 0.15, pos.y)
		node.rotation.y = atan2(dir.x, dir.y)
		if float(s["life"]) <= 0.0 or (not alive_target and float(s["life"]) < 5.0):
			_explode(pos)
			node.queue_free()
			continue
		keep.append(s)
	shells = keep


func _explode(p: Vector2) -> void:
	var fx := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.9
	sm.height = 1.8
	fx.mesh = sm
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1.0, 0.6, 0.2, 0.7)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.emission_enabled = true
	m.emission = Color(1.0, 0.5, 0.1)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fx.material_override = m
	fx.position = Vector3(p.x, 1.2, p.y)
	add_child(fx)
	var tw := create_tween()
	tw.tween_property(fx, "scale", Vector3.ONE * 2.2, 0.3)
	tw.parallel().tween_property(m, "albedo_color:a", 0.0, 0.3)
	tw.tween_callback(fx.queue_free)


func _update_bar(c: Dictionary) -> void:
	var bar := c["bar"] as Node3D
	var fill := bar.get_node_or_null("Fill") as MeshInstance3D
	if fill == null:
		return
	var f := clampf(float(c["hp"]) / float(c["max_hp"]), 0.0, 1.0)
	fill.scale.x = maxf(f, 0.001)
	fill.position.x = -(1.0 - f) * 1.55
