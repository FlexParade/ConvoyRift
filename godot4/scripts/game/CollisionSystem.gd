class_name CollisionSystem
extends Node
## Solid collision + smooth steering around every crystal (Base Nexus crystals and
## lane crystal turrets) and every convoy.
##
## Each obstacle owns a StaticBody3D cylinder (so physics queries / raycasts see it)
## and a gameplay circle used for:
##   1. Tangential obstacle avoidance: when the straight path to the destination is
##      blocked, the mover steers toward the tangent point of the blocking circle
##      (keeping a committed side so it curves around instead of oscillating).
##   2. Solid resolution: after moving, any overlap is pushed radially out, and the
##      inward part of the motion is removed so units slide along the surface
##      instead of pushing head-on into it.
##   3. Stuck detection: if a mover makes no progress for a short time while touching
##      an obstacle, its avoidance side is flipped.

const SKIN := 0.08
const LOOKAHEAD := 7.0
const AVOID_MARGIN := 0.9
const STUCK_TIME := 0.45

## id -> {"id", "pos": Vector2, "radius": float, "kind": String, "body": StaticBody3D, "active": bool}
var obstacles: Dictionary = {}
## mover id -> {"side": float, "obstacle": String, "stuck": float, "last": Vector2, "goal": Vector2}
var _agents: Dictionary = {}


func clear() -> void:
	for id in obstacles:
		var b = obstacles[id]["body"]
		if is_instance_valid(b):
			b.queue_free()
	obstacles.clear()
	_agents.clear()


func add_obstacle(id: String, pos: Vector2, radius: float, kind: String) -> void:
	if obstacles.has(id):
		update_obstacle(id, pos)
		return
	var body := StaticBody3D.new()
	body.name = "Solid_" + id.replace("-", "_")
	var cs := CollisionShape3D.new()
	var cyl := CylinderShape3D.new()
	cyl.radius = radius
	cyl.height = 6.0
	cs.shape = cyl
	cs.position = Vector3(0, 3.0, 0)
	body.add_child(cs)
	body.position = Vector3(pos.x, 0.0, pos.y)
	body.set_meta("obstacle_id", id)
	body.set_meta("obstacle_kind", kind)
	add_child(body)
	obstacles[id] = {"id": id, "pos": pos, "radius": radius, "kind": kind, "body": body, "active": true}


func update_obstacle(id: String, pos: Vector2) -> void:
	if not obstacles.has(id):
		return
	obstacles[id]["pos"] = pos
	var b = obstacles[id]["body"]
	if is_instance_valid(b):
		(b as StaticBody3D).position = Vector3(pos.x, 0.0, pos.y)


func set_active(id: String, active: bool) -> void:
	if not obstacles.has(id):
		return
	obstacles[id]["active"] = active
	var b = obstacles[id]["body"]
	if is_instance_valid(b):
		(b as StaticBody3D).collision_layer = 1 if active else 0


func remove_obstacle(id: String) -> void:
	if not obstacles.has(id):
		return
	var b = obstacles[id]["body"]
	if is_instance_valid(b):
		b.queue_free()
	obstacles.erase(id)


func is_solid(id: String) -> bool:
	return obstacles.has(id) and obstacles[id]["active"]


func _active_obstacles(ignore_id: String = "") -> Array:
	var out: Array = []
	for id in obstacles:
		var o: Dictionary = obstacles[id]
		if o["active"] and id != ignore_id:
			out.append(o)
	return out


## True if the circle at p with radius r overlaps any solid obstacle.
func overlaps(p: Vector2, r: float, ignore_id: String = "") -> bool:
	for o in _active_obstacles(ignore_id):
		if p.distance_to(o["pos"]) < float(o["radius"]) + r:
			return true
	return false


## Push p out of every solid obstacle (solid collision resolution).
func resolve(p: Vector2, r: float, ignore_id: String = "") -> Vector2:
	var out := p
	for _iter in range(4):
		var moved := false
		for o in _active_obstacles(ignore_id):
			var c: Vector2 = o["pos"]
			var min_d: float = float(o["radius"]) + r + SKIN
			var d := out.distance_to(c)
			if d < min_d:
				var n := (out - c) / d if d > 1e-4 else Vector2(1, 0)
				out = c + n * min_d
				moved = true
		if not moved:
			break
	return out


## If a requested destination lies inside a solid, move it to the nearest point
## just outside that solid (so a tap on a crystal walks up to its edge and stops).
func clamp_destination(dest: Vector2, r: float) -> Vector2:
	return resolve(dest, r)


static func _segment_hits_circle(a: Vector2, b: Vector2, c: Vector2, radius: float) -> bool:
	return MapBuilder.dist_to_segment(c, a, b) < radius


## Steering direction (unit Vector2) for a mover at pos heading to goal.
## agent_id keeps the committed avoidance side stable between frames.
func steer(agent_id: String, pos: Vector2, goal: Vector2, r: float, ignore_id: String = "") -> Vector2:
	var to_goal := goal - pos
	if to_goal.length() < 1e-4:
		return Vector2.ZERO
	var desired := to_goal.normalized()
	var agent: Dictionary = _agents.get(agent_id, {"side": 0.0, "obstacle": "", "stuck": 0.0, "last": pos, "goal": goal})
	_agents[agent_id] = agent

	# Find the nearest blocking obstacle along the path ahead.
	var blocker: Dictionary = {}
	var best := INF
	var look := minf(LOOKAHEAD, to_goal.length())
	var ahead := pos + desired * look
	for o in _active_obstacles(ignore_id):
		var rr: float = float(o["radius"]) + r + AVOID_MARGIN
		var c: Vector2 = o["pos"]
		var touching := pos.distance_to(c) < rr + 0.35
		if _segment_hits_circle(pos, ahead, c, rr) or (touching and (c - pos).dot(desired) > 0.0):
			var d := pos.distance_to(c)
			if d < best:
				best = d
				blocker = o
	if blocker.is_empty():
		agent["obstacle"] = ""
		agent["side"] = 0.0
		return desired

	var c: Vector2 = blocker["pos"]
	var rr: float = float(blocker["radius"]) + r + AVOID_MARGIN
	var v := c - pos
	var dist := maxf(v.length(), 1e-4)
	var base := atan2(v.y, v.x)
	var alpha := asin(clampf(rr / maxf(dist, rr), -1.0, 1.0))
	var left := Vector2(cos(base + alpha), sin(base + alpha))
	var right := Vector2(cos(base - alpha), sin(base - alpha))

	var side: float = agent["side"]
	if agent["obstacle"] != blocker["id"] or side == 0.0:
		# Commit to the tangent that turns least away from the goal.
		side = 1.0 if left.dot(desired) >= right.dot(desired) else -1.0
		agent["obstacle"] = blocker["id"]
	agent["side"] = side
	var tangent := left if side > 0.0 else right

	# Blend: closer to the obstacle means more tangential, so the curve is smooth.
	var proximity := clampf(1.0 - (dist - rr) / LOOKAHEAD, 0.0, 1.0)
	var w := lerpf(0.55, 1.0, proximity)
	if dist < rr + 0.35:
		w = 1.0
	var dir := desired.lerp(tangent, w)
	if dir.length() < 1e-4:
		dir = tangent
	return dir.normalized()


## Move pos toward goal by up to speed * dt, steering around solids and resolving
## any overlap. Returns {"pos", "dir", "moved", "arrived"}.
func move_toward(agent_id: String, pos: Vector2, goal: Vector2, speed: float, dt: float, r: float, arrive_dist: float = 0.12, ignore_id: String = "") -> Dictionary:
	var g := clamp_destination(goal, r)
	var to_goal := g - pos
	if to_goal.length() <= arrive_dist:
		return {"pos": resolve(pos, r, ignore_id), "dir": Vector2.ZERO, "moved": 0.0, "arrived": true}
	var dir := steer(agent_id, pos, g, r, ignore_id)
	var step := speed * dt
	if dir.dot(to_goal.normalized()) > 0.9:
		step = minf(step, to_goal.length())
	var next := pos + dir * step
	next = resolve(next, r, ignore_id)

	var agent: Dictionary = _agents.get(agent_id, {"side": 0.0, "obstacle": "", "stuck": 0.0, "last": pos, "goal": g})
	_agents[agent_id] = agent
	var moved := next.distance_to(pos)

	# Stuck detection: little progress while we still want to move.
	if moved < speed * dt * 0.2:
		agent["stuck"] = float(agent["stuck"]) + dt
		if float(agent["stuck"]) > STUCK_TIME:
			agent["side"] = -float(agent["side"]) if float(agent["side"]) != 0.0 else 1.0
			agent["stuck"] = 0.0
			# Nudge tangentially around the nearest obstacle.
			var near := _nearest(pos, ignore_id)
			if not near.is_empty():
				var n := (pos - (near["pos"] as Vector2)).normalized()
				var t := Vector2(-n.y, n.x) * float(agent["side"])
				next = resolve(pos + t * speed * dt, r, ignore_id)
	else:
		agent["stuck"] = 0.0
	agent["last"] = next
	var arrived := next.distance_to(g) <= arrive_dist
	var out_dir := (next - pos).normalized() if next.distance_to(pos) > 1e-5 else dir
	return {"pos": next, "dir": out_dir, "moved": next.distance_to(pos), "arrived": arrived}


func _nearest(p: Vector2, ignore_id: String = "") -> Dictionary:
	var best := INF
	var out: Dictionary = {}
	for o in _active_obstacles(ignore_id):
		var d := p.distance_to(o["pos"]) - float(o["radius"])
		if d < best:
			best = d
			out = o
	return out


## Forget an agent's avoidance memory (e.g. on death / respawn / new order far away).
func reset_agent(agent_id: String) -> void:
	_agents.erase(agent_id)


## Slide a displacement (dash / knockback) while staying outside solids.
func slide(pos: Vector2, delta: Vector2, r: float, ignore_id: String = "") -> Vector2:
	var steps := maxi(1, int(ceil(delta.length() / 0.4)))
	var p := pos
	for i in range(steps):
		p = resolve(p + delta / float(steps), r, ignore_id)
	return p
