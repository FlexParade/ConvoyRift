extends SceneTree
## Headless smoke test for the Convoy Rift Godot port.
## Run: godot --headless --path . --script res://tools/smoke_test.gd

var failures: Array[String] = []
var overlap_reports := 0
var checks := 0


func check(cond: bool, msg: String) -> void:
	checks += 1
	if not cond:
		failures.append(msg)
		print("FAIL: ", msg)


func _initialize() -> void:
	call_deferred("_run")


func _p2(n: Node3D) -> Vector2:
	return Vector2(n.global_position.x, n.global_position.z)


func _run() -> void:
	var modes := ["2v2", "3v3", "5v5"]
	var gs := root.get_node_or_null("GameState")
	for mode in modes:
		if gs:
			gs.set("mode", mode)
			gs.set("champion", "sera")
		var arena: Node = load("res://scenes/Arena.tscn").instantiate()
		root.add_child(arena)
		await process_frame
		var cfg: Dictionary = arena.map_builder.config
		var lane_count: int = cfg["lanes"].size()
		check(lane_count == (4 if mode == "5v5" else 3), "%s lane count %d" % [mode, lane_count])
		var size: int = cfg["teamSize"]
		check(arena.champions.size() == size * 2, "%s champion count" % mode)

		# Champions spawn on top of the start (fountain), grounded at y = 0.
		for team in ["blue", "red"]:
			var f: Vector2 = MapBuilder.fountain_of(cfg, team)
			var team_champs: Array = arena.champions.filter(func(c): return c.team == team)
			var on_start := false
			for c in team_champs:
				if c.pos2().distance_to(f) < 0.3:
					on_start = true
				check(absf(c.position.y) < 0.001, "champion grounded")
				check(not arena.collision.overlaps(c.pos2(), 0.5), "champion spawned inside solid")
			check(on_start, "%s %s champion on top of fountain start" % [mode, team])

		# Solid crystals: every turret + both nexuses registered.
		var crystal_count := 0
		for id in arena.collision.obstacles:
			if arena.collision.obstacles[id]["kind"] == "crystal":
				crystal_count += 1
		check(crystal_count == cfg["turrets"].size() + 2, "%s crystal obstacles %d" % [mode, crystal_count])

		# Convoys stationed at both teams' lane crystals in every lane.
		var expected_convoys: int = cfg["turrets"].size()
		check(arena.convoy_sys.convoys.size() == expected_convoys, "%s convoy count %d vs %d" % [mode, arena.convoy_sys.convoys.size(), expected_convoys])
		for t in cfg["turrets"]:
			var found := false
			for cv in arena.convoy_sys.convoys:
				if cv["turret"] == t["id"] and cv["team"] == t["team"]:
					found = true
					check((cv["pos"] as Vector2).distance_to(t["position"]) < 9.0, "convoy near its crystal")
					check(arena.collision.is_solid(cv["id"]), "convoy solid")
			check(found, "%s convoy stationed at %s" % [mode, t["id"]])
		var convoy_obstacles := 0
		for id in arena.collision.obstacles:
			if arena.collision.obstacles[id]["kind"] == "convoy":
				convoy_obstacles += 1
		check(convoy_obstacles == expected_convoys, "convoy obstacles")

		# Guardians: 3 per lane per side.
		var guardians := 0
		for m in arena.mobs.monsters:
			if m["kind"] == "guardian":
				guardians += 1
		check(guardians == lane_count * 3 * 2, "%s guardians %d" % [mode, guardians])

		# Road tiles instanced.
		var road_nodes := 0
		for n in arena.map_builder.get_children():
			if n is MultiMeshInstance3D and String(n.name).contains("Tiles"):
				road_nodes += 1
				check((n as MultiMeshInstance3D).multimesh.instance_count > 0, "road multimesh empty")
		check(road_nodes >= 2, "%s road tile multimeshes %d" % [mode, road_nodes])

		# Simulate ~40 seconds.
		var frames := 60 * 40
		var max_overlap := 0.0
		var forest_lane_intrusions := 0
		var forest_outside_leash := 0
		var convoy_moved := 0.0
		var gunman_seen := false
		var shell_seen := false
		var wave_lanes := {}
		var player: ChampionController = arena.player
		var start_pos := player.pos2()
		# Order the player to walk straight through the nearest crystal.
		var nearest: Dictionary = {}
		var nd := INF
		for s in arena.structures:
			var d := start_pos.distance_to(s["pos"])
			if d < nd:
				nd = d
				nearest = s
		var dir_to: Vector2 = ((nearest["pos"] as Vector2) - start_pos).normalized()
		var beyond: Vector2 = (nearest["pos"] as Vector2) + dir_to * 8.0
		player.issue_move(beyond)
		var min_crystal_dist := INF
		var convoy_start := {}
		for cv in arena.convoy_sys.convoys:
			convoy_start[cv["id"]] = cv["pos"]

		for i in range(frames):
			await physics_frame
			await process_frame
			# overlap check for champions and minions
			for c in arena.champions:
				if c.alive and arena.collision.overlaps(c.pos2(), ChampionController.RADIUS - 0.05):
					max_overlap += 1.0
			for m in arena.mobs.minions:
				if arena.collision.overlaps(mobs_pos(arena, m), float(m["radius"]) - 0.05):
					max_overlap += 1.0
					if overlap_reports < 6:
						overlap_reports += 1
						var mp: Vector2 = mobs_pos(arena, m)
						for oid in arena.collision.obstacles:
							var o: Dictionary = arena.collision.obstacles[oid]
							if o["active"] and mp.distance_to(o["pos"]) < float(o["radius"]) + float(m["radius"]) - 0.05:
								print("  overlap minion ", m["id"], " at ", mp, " vs ", oid, " d=", mp.distance_to(o["pos"]), " r=", o["radius"], "+", m["radius"])
				wave_lanes[m["lane"]] = true
			for m in arena.mobs.monsters:
				if m["kind"] == "monster" and m["alive"] and not m.get("boss", false):
					if MapBuilder.is_in_lane_corridor(cfg, arena.mobs.pos_of(m)):
						forest_lane_intrusions += 1
					if not MapBuilder.is_inside_forest_leash(cfg, m["den_ref"], arena.mobs.pos_of(m)):
						forest_outside_leash += 1
			for cv in arena.convoy_sys.convoys:
				convoy_moved = maxf(convoy_moved, (cv["pos"] as Vector2).distance_to(convoy_start[cv["id"]]))
				if float(cv["pop"]) > 0.5:
					gunman_seen = true
			if arena.convoy_sys.shells.size() > 0:
				shell_seen = true
			if player.alive:
				min_crystal_dist = minf(min_crystal_dist, player.pos2().distance_to(nearest["pos"]))
			# Force an enemy champion next to a blue convoy to test gunman defense.
			if i == 600:
				for cv in arena.convoy_sys.convoys:
					if cv["team"] == "blue":
						for c in arena.champions:
							if c.team == "red":
								var spot: Vector2 = (cv["pos"] as Vector2) + Vector2(4.0, 0)
								c.position.x = spot.x
								c.position.z = spot.y
								c.stop()
								break
						break

		var moved := player.pos2().distance_to(start_pos)
		print("[%s] player moved %.1f m toward/around crystal, closest approach %.2f (crystal r %.1f), reached goal dist %.1f" % [mode, moved, min_crystal_dist, float(nearest["radius"]), player.pos2().distance_to(beyond)])
		check(moved > 3.0, "%s player did not move" % mode)
		check(min_crystal_dist >= float(nearest["radius"]) + ChampionController.RADIUS - 0.05, "%s player penetrated crystal" % mode)
		check(player.pos2().distance_to(beyond) < 3.0 or not player.alive, "%s player failed to get around crystal (dist %.1f)" % [mode, player.pos2().distance_to(beyond)])
		check(max_overlap == 0.0, "%s units overlapped solids on %d samples" % [mode, int(max_overlap)])
		check(forest_lane_intrusions == 0, "%s forest mobs entered lanes %d" % [mode, forest_lane_intrusions])
		check(forest_outside_leash == 0, "%s forest mobs left leash %d" % [mode, forest_outside_leash])
		check(convoy_moved < 0.001, "%s convoys moved" % mode)
		check(wave_lanes.size() == lane_count, "%s waves on %d lanes" % [mode, wave_lanes.size()])
		check(arena.mobs.wave_count >= 1, "%s no wave" % mode)
		print("[%s] waves=%d forest=%d gunman=%s shells=%s time=%.1f" % [mode, arena.mobs.wave_count, arena.mobs.monsters.size(), str(gunman_seen), str(shell_seen), arena.match_time])
		check(gunman_seen, "%s gunman never popped out" % mode)
		check(shell_seen, "%s convoy never fired" % mode)

		# Shop / items
		player.gold = 5000
		check(player.buy_item("colossus_heart") == "ok", "buy pct item")
		check(player.buy_item("health_potion") == "ok", "buy potion")
		check(player.inventory.size() == 1, "potion not in item slots")
		check(player.use_potion("health"), "use potion")
		for k in ["Q", "W", "E", "R"]:
			arena.cast_ability(player, k)
		arena.queue_free()
		await process_frame
		await process_frame

	# Champion data checks
	check(ChampionData.CHAMPIONS.size() == 15, "15 champions")
	check(ChampionData.MAX_LEVEL == 15, "level cap 15")
	check(ItemData.ITEMS.size() == 17, "17 items")
	var menu: Node = load("res://scenes/Main.tscn").instantiate()
	root.add_child(menu)
	await process_frame
	menu.queue_free()
	await process_frame

	print("CHECKS: ", checks, " FAILURES: ", failures.size())
	for f in failures:
		print("  - ", f)
	quit(0 if failures.is_empty() else 1)


func mobs_pos(arena: Node, m: Dictionary) -> Vector2:
	return arena.mobs.pos_of(m)
