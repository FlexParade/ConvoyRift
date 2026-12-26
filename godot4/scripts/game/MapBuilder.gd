class_name MapBuilder
extends Node3D
## Builds the Convoy Rift arena for 2v2 (3 lanes), 3v3 (3 lanes) and 5v5 (4 lanes).
## Layout is ported 1:1 from src/game/MapConfig.ts. Roads use the Meshy 3D road /
## highway tiles instanced with MultiMeshInstance3D; bases, crystals, fountains,
## jungle trees, ruin rocks, highway pylons and stealth bushes use their Meshy GLBs.

const LANE_CORRIDOR_HALF_WIDTH := 7.0
const MODEL_DIR := "res://assets/models/"

const MODELS := {
	"base_nexus": "environment/base_nexus.glb",
	"lane_turret": "environment/lane_turret.glb",
	"spawn_fountain": "environment/spawn_fountain.glb",
	"jungle_tree": "environment/jungle_tree.glb",
	"jungle_ruin_rock": "environment/jungle_ruin_rock.glb",
	"highway_pylon": "environment/highway_pylon.glb",
	"stealth_bush": "environment/stealth_bush.glb",
	"lane_road_tile": "environment/lane_road_tile.glb",
	"convoy_highway_tile": "environment/convoy_highway_tile.glb",
	"road_intersection_tile": "environment/road_intersection_tile.glb",
	"road_corner_tile": "environment/road_corner_tile.glb",
	"supply_truck": "vehicles/supply_truck.glb",
	"convoy_truck_heavy": "vehicles/convoy_truck_heavy.glb",
	"convoy_escort_apc": "vehicles/convoy_escort_apc.glb",
	"lane_minion": "mobs/lane_minion.glb",
	"lane_elite": "mobs/lane_elite.glb",
	"forest_stalker": "mobs/forest_stalker.glb",
	"forest_shaman": "mobs/forest_shaman.glb",
	"forest_golem": "mobs/forest_golem.glb",
	"apex_behemoth": "monsters/apex_behemoth.glb",
}

static var _scene_cache: Dictionary = {}
static var _mesh_cache: Dictionary = {}

var mode: String = "3v3"
var config: Dictionary = {}
var bush_materials: Array[ShaderMaterial] = []
var grass_shader: Shader = preload("res://shaders/grass_wind.gdshader")

# ---------------------------------------------------------------- model loading

static func model_path(key: String) -> String:
	if MODELS.has(key):
		return MODEL_DIR + MODELS[key]
	return MODEL_DIR + "champions/" + key + ".glb"


## Instantiates a GLB. Uses the imported PackedScene when available and falls back
## to runtime GLTFDocument loading so raw .glb files always work.
static func instantiate_model(path: String) -> Node3D:
	if _scene_cache.has(path):
		var cached: PackedScene = _scene_cache[path]
		return cached.instantiate() as Node3D
	if ResourceLoader.exists(path):
		var res = load(path)
		if res is PackedScene:
			_scene_cache[path] = res
			return (res as PackedScene).instantiate() as Node3D
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_file(path, state)
	if err != OK:
		push_warning("Could not load model " + path)
		return Node3D.new()
	var generated := doc.generate_scene(state) as Node3D
	return generated


static func find_animation_player(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n as AnimationPlayer
	for c in n.get_children():
		var p := find_animation_player(c)
		if p:
			return p
	return null


static func find_meshes(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		find_meshes(c, out)


static func extract_mesh(key: String) -> Mesh:
	if _mesh_cache.has(key):
		return _mesh_cache[key]
	var inst := instantiate_model(model_path(key))
	var meshes: Array = []
	find_meshes(inst, meshes)
	var mesh: Mesh = null
	if meshes.size() > 0:
		mesh = (meshes[0] as MeshInstance3D).mesh
	inst.free()
	_mesh_cache[key] = mesh
	return mesh

# ---------------------------------------------------------------- map config

static func point_along_path(path: Array, t: float) -> Vector2:
	if path.is_empty():
		return Vector2.ZERO
	if path.size() == 1:
		return path[0]
	var lens: Array[float] = []
	var total := 0.0
	for i in range(path.size() - 1):
		var l: float = (path[i] as Vector2).distance_to(path[i + 1])
		lens.append(l)
		total += l
	var target := clampf(t, 0.0, 1.0) * total
	for i in range(lens.size()):
		if target <= lens[i] or i == lens.size() - 1:
			var f := target / lens[i] if lens[i] > 0.0 else 0.0
			return (path[i] as Vector2).lerp(path[i + 1], f)
		target -= lens[i]
	return path[path.size() - 1]


static func dist_to_segment(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	var t := 0.0
	if l2 > 0.0:
		t = clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


static func distance_to_nearest_lane(cfg: Dictionary, p: Vector2) -> float:
	var best := INF
	for lane in cfg["lanes"]:
		var wp: Array = lane["waypoints"]
		for i in range(wp.size() - 1):
			best = minf(best, dist_to_segment(p, wp[i], wp[i + 1]))
	return best


static func is_in_lane_corridor(cfg: Dictionary, p: Vector2) -> bool:
	return distance_to_nearest_lane(cfg, p) < float(cfg.get("laneCorridorHalfWidth", LANE_CORRIDOR_HALF_WIDTH))


static func is_inside_forest_leash(cfg: Dictionary, den: Dictionary, p: Vector2) -> bool:
	if p.distance_to(den["position"]) > float(den["leashRadius"]) + 1e-6:
		return false
	return not is_in_lane_corridor(cfg, p)


## Clamp a position back inside the den leash and out of lane corridors.
static func clamp_to_forest(cfg: Dictionary, den: Dictionary, p: Vector2) -> Vector2:
	var c: Vector2 = den["position"]
	var d := p.distance_to(c)
	var out := p
	if d > float(den["leashRadius"]):
		out = c + (p - c) / d * float(den["leashRadius"])
	if is_in_lane_corridor(cfg, out):
		for i in range(1, 21):
			var t := float(i) / 20.0
			var q := out.lerp(c, t)
			if not is_in_lane_corridor(cfg, q):
				return q
		return c
	return out


static func get_map_config(p_mode: String) -> Dictionary:
	var map_size := 162.0
	if p_mode == "3v3":
		map_size = 202.0
	elif p_mode == "5v5":
		map_size = 270.0
	var h := map_size / 2.0
	var blue_base := Vector2(-h * 0.76, h * 0.76)
	var red_base := Vector2(h * 0.76, -h * 0.76)
	var blue_fountain := Vector2(-h * 0.86, h * 0.86)
	var red_fountain := Vector2(h * 0.86, -h * 0.86)

	var top := {"id": "top", "name": "Top Lane", "isHighway": false,
		"waypoints": [blue_base, Vector2(-h * 0.84, h * 0.3), Vector2(-h * 0.84, -h * 0.84), Vector2(-h * 0.3, -h * 0.84), red_base]}
	var bot := {"id": "bot", "name": "Bot Lane", "isHighway": false,
		"waypoints": [blue_base, Vector2(-h * 0.3, h * 0.84), Vector2(h * 0.84, h * 0.84), Vector2(h * 0.84, -h * 0.3), red_base]}
	var lanes: Array = []
	var middle: Array = []
	if p_mode == "5v5":
		var off := h * 0.16
		lanes = [top,
			{"id": "upper-mid", "name": "Upper-Mid Highway", "isHighway": true, "waypoints": [blue_base, Vector2(-off, -off), red_base]},
			{"id": "lower-mid", "name": "Lower-Mid Highway", "isHighway": true, "waypoints": [blue_base, Vector2(off, off), red_base]},
			bot]
		middle = ["upper-mid", "lower-mid"]
	else:
		lanes = [top, {"id": "mid", "name": "Mid Highway", "isHighway": true, "waypoints": [blue_base, Vector2.ZERO, red_base]}, bot]
		middle = ["mid"]

	var tiers: Array = []
	if p_mode == "2v2":
		tiers = [{"tier": "outer", "blueT": 0.36}, {"tier": "base", "blueT": 0.17}]
	elif p_mode == "3v3":
		tiers = [{"tier": "outer", "blueT": 0.38}, {"tier": "inner", "blueT": 0.2}]
	else:
		tiers = [{"tier": "outer", "blueT": 0.4}, {"tier": "inner", "blueT": 0.25}, {"tier": "nexus", "blueT": 0.11}]
	var tier_hp := {"outer": 1500.0, "inner": 1900.0, "base": 1900.0, "nexus": 2300.0}
	var tier_ad := {"outer": 110.0, "inner": 130.0, "base": 130.0, "nexus": 150.0}
	var turrets: Array = []
	for lane in lanes:
		for t in tiers:
			var bt: float = t["blueT"]
			var bp := point_along_path(lane["waypoints"], bt)
			var rp := point_along_path(lane["waypoints"], 1.0 - bt)
			turrets.append({"id": "turret-blue-%s-%s" % [lane["id"], t["tier"]], "team": "blue", "lane": lane["id"], "tier": t["tier"], "position": bp, "hp": tier_hp[t["tier"]], "ad": tier_ad[t["tier"]]})
			turrets.append({"id": "turret-red-%s-%s" % [lane["id"], t["tier"]], "team": "red", "lane": lane["id"], "tier": t["tier"], "position": rp, "hp": tier_hp[t["tier"]], "ad": tier_ad[t["tier"]]})

	var dens: Array = []
	var lane_by_id := func(id: String) -> Dictionary:
		for l in lanes:
			if l["id"] == id:
				return l
		return lanes[0]
	var add_den := func(id: String, dname: String, pos: Vector2, lane_id: String, t: float) -> void:
		var l: Dictionary = lane_by_id.call(id_or(lane_id, lanes))
		dens.append({"id": id, "name": dname, "position": pos, "trail": [pos, point_along_path(l["waypoints"], t)],
			"radius": h * 0.16, "leashRadius": h * 0.12, "campRadius": h * 0.04, "laneDistance": 0.0})
	if p_mode == "2v2":
		add_den.call("north-woods", "North Woods", Vector2(-h * 0.42, -h * 0.42), "mid", 0.5)
		add_den.call("south-woods", "South Woods", Vector2(h * 0.42, h * 0.42), "mid", 0.5)
	elif p_mode == "3v3":
		add_den.call("nw-forest", "Northwest Forest", Vector2(-h * 0.46, -h * 0.2), "mid", 0.38)
		add_den.call("ne-forest", "Northeast Forest", Vector2(h * 0.2, -h * 0.46), "mid", 0.62)
		add_den.call("sw-forest", "Southwest Forest", Vector2(-h * 0.2, h * 0.46), "mid", 0.38)
		add_den.call("se-forest", "Southeast Forest", Vector2(h * 0.46, h * 0.2), "mid", 0.62)
	else:
		add_den.call("deep-north", "Deep North", Vector2(-h * 0.5, -h * 0.55), "upper-mid", 0.42)
		add_den.call("center-grove", "Center Grove", Vector2.ZERO, "upper-mid", 0.5)
		add_den.call("deep-south", "Deep South", Vector2(h * 0.5, h * 0.55), "lower-mid", 0.58)
		add_den.call("west-river", "West River Crossing", Vector2(-h * 0.5, h * 0.12), "lower-mid", 0.36)
		add_den.call("east-river", "East River Crossing", Vector2(h * 0.12, -h * 0.5), "upper-mid", 0.64)
		add_den.call("south-grove", "South Grove", Vector2(h * 0.05, h * 0.42), "lower-mid", 0.5)

	var bushes: Array = []
	for lane in lanes:
		for t in [0.3, 0.7]:
			var p := point_along_path(lane["waypoints"], t)
			var a := point_along_path(lane["waypoints"], maxf(0.0, t - 0.02))
			var b := point_along_path(lane["waypoints"], minf(1.0, t + 0.02))
			var d := (b - a).normalized()
			var side := 1.0 if t < 0.5 else -1.0
			bushes.append({"id": "bush-lane-%s-%d" % [lane["id"], int(round(t * 100.0))],
				"pos": p + Vector2(-d.y, d.x) * 5.5 * side, "radius": maxf(3.2, h * 0.055), "zone": "lane"})
	bushes.append({"id": "bush-river-nw", "pos": Vector2(-h * 0.2, -h * 0.2), "radius": maxf(3.2, h * 0.055), "zone": "river"})
	bushes.append({"id": "bush-river-se", "pos": Vector2(h * 0.2, h * 0.2), "radius": maxf(3.2, h * 0.055), "zone": "river"})
	if p_mode != "2v2":
		bushes.append({"id": "bush-river-n", "pos": Vector2(h * 0.05, -h * 0.36), "radius": maxf(3.2, h * 0.055), "zone": "river"})
		bushes.append({"id": "bush-river-s", "pos": Vector2(-h * 0.05, h * 0.36), "radius": maxf(3.2, h * 0.055), "zone": "river"})
	for i in range(dens.size()):
		var den: Dictionary = dens[i]
		var k: float = den["radius"] * 0.55
		var dp: Vector2 = den["position"]
		bushes.append({"id": "bush-forest-%s-a" % den["id"], "pos": dp + Vector2(k, -k * 0.4), "radius": maxf(3.2, den["radius"] * 0.32), "zone": "forest"})
		if p_mode == "5v5" or i % 2 == 0:
			bushes.append({"id": "bush-forest-%s-b" % den["id"], "pos": dp + Vector2(-k * 0.8, k * 0.6), "radius": maxf(3.2, den["radius"] * 0.3), "zone": "forest"})

	for den in dens:
		var best := INF
		for lane in lanes:
			var wp: Array = lane["waypoints"]
			for i in range(wp.size() - 1):
				best = minf(best, dist_to_segment(den["position"], wp[i], wp[i + 1]))
		den["laneDistance"] = best
		den["leashRadius"] = maxf(4.0, minf(den["radius"] * 0.8, best - LANE_CORRIDOR_HALF_WIDTH - 1.5))
		den["campRadius"] = maxf(2.5, den["leashRadius"] * 0.35)

	var convoy_routes: Array = []
	for m in middle:
		var l: Dictionary = lane_by_id.call(m)
		convoy_routes.append({"lane": m, "waypoints": (l["waypoints"] as Array).duplicate()})

	var guardians: Array = []
	var gt := [{"tier": "outer", "blueT": 0.33}, {"tier": "inner", "blueT": 0.21}, {"tier": "citadel", "blueT": 0.1}]
	for lane in lanes:
		for g in gt:
			for team in ["blue", "red"]:
				var t: float = g["blueT"] if team == "blue" else 1.0 - g["blueT"]
				var p := point_along_path(lane["waypoints"], t)
				var a := point_along_path(lane["waypoints"], maxf(0.0, t - 0.01))
				var b := point_along_path(lane["waypoints"], minf(1.0, t + 0.01))
				var d := (b - a).normalized()
				var n := Vector2(-d.y, d.x)
				var gp := p + n * 6.5
				if maxf(absf(gp.x), absf(gp.y)) > h - 4.0:
					gp = p - n * 6.5
				guardians.append({"id": "guardian-%s-%s-%s" % [team, lane["id"], g["tier"]], "team": team, "lane": lane["id"], "tier": g["tier"], "position": gp})

	var boss_pit := Vector2(-h * 0.44, -h * 0.44)
	if p_mode == "5v5":
		boss_pit = Vector2(-h * 0.5, -h * 0.55)

	var team_size := 2
	if p_mode == "3v3":
		team_size = 3
	elif p_mode == "5v5":
		team_size = 5
	var nexus_hp := 3500.0
	if p_mode == "3v3":
		nexus_hp = 4000.0
	elif p_mode == "5v5":
		nexus_hp = 5000.0

	return {
		"mode": p_mode, "teamSize": team_size, "mapSize": map_size, "halfSize": h,
		"lanes": lanes, "middleLanes": middle,
		"blueNexus": blue_base, "redNexus": red_base,
		"blueFountain": blue_fountain, "redFountain": red_fountain,
		"nexusHp": nexus_hp, "turrets": turrets, "forestDens": dens,
		"convoyRoutes": convoy_routes, "fountainRadius": 9.0, "bushes": bushes,
		"bossPit": boss_pit, "laneGuardians": guardians,
		"laneCorridorHalfWidth": LANE_CORRIDOR_HALF_WIDTH,
	}


static func id_or(lane_id: String, _lanes: Array) -> String:
	return lane_id


static func fountain_of(cfg: Dictionary, team: String) -> Vector2:
	return cfg["blueFountain"] if team == "blue" else cfg["redFountain"]


static func lane_path(cfg: Dictionary, lane_id: String, team: String) -> Array:
	for l in cfg["lanes"]:
		if l["id"] == lane_id:
			var wp: Array = (l["waypoints"] as Array).duplicate()
			if team == "red":
				wp.reverse()
			return wp
	return []

# ---------------------------------------------------------------- building

func build(p_mode: String) -> Dictionary:
	mode = p_mode
	config = get_map_config(mode)
	for c in get_children():
		c.queue_free()
	bush_materials.clear()
	_build_ground()
	_build_roads()
	_build_structures()
	_build_jungle()
	_build_bushes()
	return config


func _build_ground() -> void:
	var h: float = config["halfSize"]
	var ground := MeshInstance3D.new()
	ground.name = "Ground"
	var pm := PlaneMesh.new()
	pm.size = Vector2(h * 2.0 + 12.0, h * 2.0 + 12.0)
	ground.mesh = pm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.16, 0.27, 0.15)
	mat.roughness = 0.95
	ground.material_override = mat
	add_child(ground)

	var body := StaticBody3D.new()
	body.name = "GroundBody"
	var cs := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(h * 2.0 + 12.0, 1.0, h * 2.0 + 12.0)
	cs.shape = shape
	cs.position = Vector3(0, -0.5, 0)
	body.add_child(cs)
	add_child(body)

	# Raised rim so the arena edge reads clearly.
	var rim := MeshInstance3D.new()
	var rb := BoxMesh.new()
	rb.size = Vector3(h * 2.0 + 14.0, 1.2, h * 2.0 + 14.0)
	rim.mesh = rb
	rim.position = Vector3(0, -0.65, 0)
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.09, 0.1, 0.12)
	rim.material_override = rmat
	add_child(rim)


func _add_multimesh(key: String, transforms: Array, node_name: String) -> void:
	if transforms.is_empty():
		return
	var mesh := extract_mesh(key)
	if mesh == null:
		return
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = transforms.size()
	for i in range(transforms.size()):
		mm.set_instance_transform(i, transforms[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.name = node_name
	mmi.multimesh = mm
	add_child(mmi)


static func _yaw_for(dir: Vector2) -> float:
	# Tile local +Z aligned with dir (x, z).
	return atan2(dir.x, dir.y)


func _build_roads() -> void:
	var lane_tiles: Array = []
	var highway_tiles: Array = []
	var corner_tiles: Array = []
	var intersection_tiles: Array = []
	var pylons: Array = []
	var step := 4.0
	for lane in config["lanes"]:
		var wp: Array = lane["waypoints"]
		var highway: bool = lane["isHighway"]
		# Sample the polyline every 4 m.
		var total := 0.0
		for i in range(wp.size() - 1):
			total += (wp[i] as Vector2).distance_to(wp[i + 1])
		var d := 2.0
		while d < total - 1.0:
			var p := point_along_path(wp, d / total)
			var a := point_along_path(wp, maxf(0.0, (d - 0.5) / total))
			var b := point_along_path(wp, minf(1.0, (d + 0.5) / total))
			var dir := (b - a).normalized()
			var basis := Basis(Vector3.UP, _yaw_for(dir))
			var xf := Transform3D(basis, Vector3(p.x, 0.01, p.y))
			if highway:
				highway_tiles.append(xf)
			else:
				lane_tiles.append(xf)
			d += step
		# Corner tiles at interior bends of the outer lanes.
		for i in range(1, wp.size() - 1):
			var p: Vector2 = wp[i]
			var din := (p - (wp[i - 1] as Vector2)).normalized()
			var dout := ((wp[i + 1] as Vector2) - p).normalized()
			if din.dot(dout) < 0.98:
				var avg := (din + dout).normalized()
				corner_tiles.append(Transform3D(Basis(Vector3.UP, _yaw_for(avg)), Vector3(p.x, 0.02, p.y)))
		if highway:
			# Highway pylons flank the highway every ~16 m.
			var pd := 10.0
			while pd < total - 8.0:
				var p := point_along_path(wp, pd / total)
				var a := point_along_path(wp, maxf(0.0, (pd - 0.5) / total))
				var b := point_along_path(wp, minf(1.0, (pd + 0.5) / total))
				var dir := (b - a).normalized()
				var n := Vector2(-dir.y, dir.x)
				for s in [-1.0, 1.0]:
					var q: Vector2 = p + n * 4.2 * float(s)
					pylons.append(Transform3D(Basis.IDENTITY, Vector3(q.x, 0.0, q.y)))
				pd += 16.0
	for base in [config["blueNexus"], config["redNexus"]]:
		var bp: Vector2 = base
		intersection_tiles.append(Transform3D(Basis(Vector3.UP, PI / 4.0), Vector3(bp.x, 0.015, bp.y)))
	_add_multimesh("lane_road_tile", lane_tiles, "LaneRoadTiles")
	_add_multimesh("convoy_highway_tile", highway_tiles, "HighwayTiles")
	_add_multimesh("road_corner_tile", corner_tiles, "CornerTiles")
	_add_multimesh("road_intersection_tile", intersection_tiles, "IntersectionTiles")
	_add_multimesh("highway_pylon", pylons, "HighwayPylons")


func _place(key: String, p: Vector2, yaw: float = 0.0, scale: float = 1.0, node_name: String = "") -> Node3D:
	var n := instantiate_model(model_path(key))
	if node_name != "":
		n.name = node_name
	n.position = Vector3(p.x, 0.0, p.y)
	n.rotation.y = yaw
	n.scale = Vector3.ONE * scale
	add_child(n)
	return n


func _tint_team(n: Node, team: String) -> void:
	var meshes: Array = []
	find_meshes(n, meshes)
	var col := Color(0.25, 0.55, 1.0) if team == "blue" else Color(1.0, 0.3, 0.25)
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
				dup.emission_energy_multiplier = 0.35
				mi.set_surface_override_material(s, dup)


func _build_structures() -> void:
	for team in ["blue", "red"]:
		var nexus: Vector2 = config["blueNexus"] if team == "blue" else config["redNexus"]
		var fountain: Vector2 = fountain_of(config, team)
		var yaw := PI / 4.0 if team == "blue" else -PI * 0.75
		var nx := _place("base_nexus", nexus, yaw, 1.0, "Nexus_" + team)
		_tint_team(nx, team)
		_place("spawn_fountain", fountain, yaw, 1.0, "Fountain_" + team)
	for t in config["turrets"]:
		var yaw := PI / 4.0 if t["team"] == "blue" else -PI * 0.75
		var tn := _place("lane_turret", t["position"], yaw, 1.0, String(t["id"]).replace("-", "_"))
		_tint_team(tn, t["team"])


func _build_jungle() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 1337
	var trees: Array = []
	var rocks: Array = []
	var h: float = config["halfSize"]
	for den in config["forestDens"]:
		var c: Vector2 = den["position"]
		var r: float = den["radius"]
		var count := int(r * 1.6)
		for i in range(count):
			var ang := rng.randf() * TAU
			var dist := rng.randf_range(r * 0.35, r * 1.05)
			var p := c + Vector2(cos(ang), sin(ang)) * dist
			if is_in_lane_corridor(config, p):
				continue
			if maxf(absf(p.x), absf(p.y)) > h - 3.0:
				continue
			var s := rng.randf_range(0.8, 1.25)
			trees.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * s), Vector3(p.x, 0, p.y)))
		for i in range(3):
			var ang := rng.randf() * TAU
			var p := c + Vector2(cos(ang), sin(ang)) * rng.randf_range(1.5, r * 0.4)
			if is_in_lane_corridor(config, p):
				continue
			rocks.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU), Vector3(p.x, 0, p.y)))
	# Tree line around the map border.
	var b := -h + 3.0
	while b <= h - 3.0:
		for p in [Vector2(b, -h + 2.5), Vector2(b, h - 2.5), Vector2(-h + 2.5, b), Vector2(h - 2.5, b)]:
			if rng.randf() < 0.6:
				trees.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU), Vector3(p.x, 0, p.y)))
		b += 7.0
	_add_multimesh("jungle_tree", trees, "JungleTrees")
	_add_multimesh("jungle_ruin_rock", rocks, "RuinRocks")


func _build_bushes() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 77
	for bush in config["bushes"]:
		var holder := Node3D.new()
		holder.name = String(bush["id"]).replace("-", "_")
		var c: Vector2 = bush["pos"]
		holder.position = Vector3(c.x, 0, c.y)
		add_child(holder)
		var r: float = bush["radius"]
		var count := clampi(int(r * 1.4), 4, 12)
		for i in range(count):
			var ang := TAU * float(i) / float(count) + rng.randf_range(-0.2, 0.2)
			var dist := 0.0 if i == 0 else rng.randf_range(r * 0.25, r * 0.7)
			var inst := instantiate_model(model_path("stealth_bush"))
			inst.position = Vector3(cos(ang) * dist, 0, sin(ang) * dist)
			inst.rotation.y = rng.randf() * TAU
			inst.scale = Vector3.ONE * rng.randf_range(1.0, 1.5) * maxf(1.0, r / 4.0)
			holder.add_child(inst)
			_apply_grass_shader(inst)


func _apply_grass_shader(n: Node) -> void:
	var meshes: Array = []
	find_meshes(n, meshes)
	for m in meshes:
		var mi := m as MeshInstance3D
		if mi.mesh == null:
			continue
		for s in range(mi.mesh.get_surface_count()):
			var mat := ShaderMaterial.new()
			mat.shader = grass_shader
			var base := mi.get_active_material(s)
			if base is BaseMaterial3D:
				var bm := base as BaseMaterial3D
				if bm.albedo_texture:
					mat.set_shader_parameter("albedo_tex", bm.albedo_texture)
				mat.set_shader_parameter("tint", bm.albedo_color)
			mi.set_surface_override_material(s, mat)
			bush_materials.append(mat)


## Walk-through rustle: bushes near moving units bend away briefly.
func rustle_at(p: Vector2, strength: float = 1.0) -> void:
	for mat in bush_materials:
		mat.set_shader_parameter("rustle_point", Vector3(p.x, 0, p.y))
		mat.set_shader_parameter("rustle_strength", strength)


func bush_at(p: Vector2) -> String:
	for b in config.get("bushes", []):
		if p.distance_to(b["pos"]) <= float(b["radius"]):
			return b["id"]
	return ""
