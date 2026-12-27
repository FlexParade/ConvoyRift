class_name ChampionController
extends Node3D
## A Convoy Rift champion: stats & leveling (cap 15), 6+2 inventory, tap/drag
## move orders with a live ground indicator, direct keyboard/gamepad steering,
## 4-second opening sprint, skeletal AnimationPlayer locomotion synced to ground
## speed, cloth wind, stealth-bush crouch/invisibility, and obstacle-aware movement
## around solid crystals and convoys.

signal died(champ: ChampionController)
signal leveled_up(champ: ChampionController, level: int)

const OPENING_SPRINT_SECONDS := 4.0
const OPENING_SPRINT_MULTIPLIER := 1.7
const RADIUS := 0.55
const TURN_SPEED := 12.0
const ARRIVE := 0.12
const WALK_REF_SPEED := 2.6
const RUN_THRESHOLD := 7.2
const BUSH_REVEAL_SEC := 2.2

var match_ref: Node = null
var collision: CollisionSystem = null

var champ_id: String = "kaelen"
var spec: Dictionary = {}
var team: String = "blue"
var is_player: bool = false
var lane: String = "mid"
var display_name: String = ""

var level: int = 1
var xp: float = 0.0
var gold: int = 500
var kills: int = 0
var deaths: int = 0
var cs: int = 0

var hp: float = 1.0
var max_hp: float = 1.0
var mana: float = 1.0
var max_mana: float = 1.0
var alive: bool = true
var respawn_timer: float = 0.0
var spawn_point: Vector2 = Vector2.ZERO

# Base (level-scaled, no items) stats
var base_stats: Dictionary = {}
# Live stats after items
var ad: float = 0.0
var ap: float = 0.0
var armor: float = 0.0
var mr: float = 0.0
var attack_speed: float = 0.7
var attack_range: float = 2.5
var move_speed: float = 5.5
var attack_type: String = "melee"

# Items
var inventory: Array = []          # equipment ids (max 6)
var potions := {"health_potion": 0, "mana_potion": 0}
var item_bonus: Dictionary = {}
var potion_effects: Array = []     # {"kind", "remaining", "amount"}
var ramp_stacks: int = 0
var time_since_attack: float = 99.0
var shield: float = 0.0
var shield_timer: float = 0.0
var buff_speed_timer: float = 0.0
var buff_speed_mult: float = 1.0
var buff_as_timer: float = 0.0
var buff_as_mult: float = 1.0

# Control / crowd control
var stun_timer: float = 0.0
var slow_timer: float = 0.0
var slow_strength: float = 0.0
var root_timer: float = 0.0
var silence_timer: float = 0.0

# Orders
var has_move_order: bool = false
var move_target: Vector2 = Vector2.ZERO
var attack_target: Node = null
var attack_move: bool = false
var direct_input: Vector2 = Vector2.ZERO
var attack_cooldown: float = 0.0
var cooldowns := {"Q": 0.0, "W": 0.0, "E": 0.0, "R": 0.0}
var auto_attack_enabled: bool = true
var recalling: float = 0.0
var hit_counter: int = 0

# Motion telemetry
var ground_speed: float = 0.0
var facing: float = 0.0
var is_moving: bool = false
var is_sprinting: bool = false
var is_crouching: bool = false

# Stealth
var in_bush_id: String = ""
var stealthed: bool = false
var stealth_reveal_timer: float = 0.0

# Visuals
var model: Node3D = null
var anim: AnimationPlayer = null
var current_anim: String = ""
var action_lock: float = 0.0
var ring: MeshInstance3D = null
var cloth_materials: Array[ShaderMaterial] = []
var cloth_shader: Shader = preload("res://shaders/cloth_wind.gdshader")
var health_bar: Node3D = null
var _bar_fill: MeshInstance3D = null
var _shadow: MeshInstance3D = null


func setup(p_match: Node, p_collision: CollisionSystem, id: String, p_team: String, p_player: bool, p_lane: String, spawn: Vector2) -> void:
	match_ref = p_match
	collision = p_collision
	champ_id = id
	spec = ChampionData.get_champion(id)
	display_name = spec["name"]
	team = p_team
	is_player = p_player
	lane = p_lane
	attack_type = spec["attack_type"]
	spawn_point = spawn
	name = "Champion_%s_%s" % [team, id]
	_recompute_level_stats(true)
	gold = 500
	position = Vector3(spawn.x, 0.0, spawn.y)
	facing = PI / 4.0 if team == "blue" else -PI * 0.75
	_build_visual()
	_apply_facing(true)


func pos2() -> Vector2:
	return Vector2(position.x, position.z)

# ---------------------------------------------------------------- stats & items

func _empty_bonus() -> Dictionary:
	return {"ad": 0.0, "ap": 0.0, "maxHp": 0.0, "maxMana": 0.0, "armor": 0.0, "mr": 0.0,
		"attackSpeedPct": 0.0, "moveSpeed": 0.0, "armorPenPct": 0.0, "magicPenPct": 0.0,
		"lifestealPct": 0.0, "omnivampPct": 0.0, "hpRegen": 0.0, "manaRegen": 0.0,
		"adPct": 0.0, "apPct": 0.0, "armorPct": 0.0, "mrPct": 0.0, "maxHpPct": 0.0, "moveSpeedPct": 0.0,
		"ramp": false}


func _recompute_level_stats(full_heal: bool) -> void:
	var old_max := max_hp
	base_stats = ChampionData.stats_at_level(champ_id, level)
	item_bonus = _empty_bonus()
	for id in inventory:
		_accumulate_item(ItemData.get_item(id))
	_apply_items(full_heal, old_max)


func _accumulate_item(item: Dictionary) -> void:
	if item.is_empty():
		return
	var st: Dictionary = item["stats"]
	for k in st:
		if k == "armorPenPct" or k == "magicPenPct":
			item_bonus[k] = 1.0 - (1.0 - float(item_bonus[k])) * (1.0 - float(st[k]))
		elif item_bonus.has(k):
			item_bonus[k] = float(item_bonus[k]) + float(st[k])
	if item.has("passive") and item["passive"]["id"] == "ramp_attack_speed":
		item_bonus["ramp"] = true


## Percentage bonuses apply to the champion's own base + level-scaled stat.
func _apply_items(full_heal: bool, old_max: float) -> void:
	var b := item_bonus
	var bs := base_stats
	ad = float(bs["attackDamage"]) + float(b["ad"]) + float(bs["attackDamage"]) * float(b["adPct"])
	ap = float(bs["abilityPower"]) + float(b["ap"]) + float(bs["abilityPower"]) * float(b["apPct"])
	armor = float(bs["armor"]) + float(b["armor"]) + float(bs["armor"]) * float(b["armorPct"])
	mr = float(bs["magicResist"]) + float(b["mr"]) + float(bs["magicResist"]) * float(b["mrPct"])
	var new_max_hp: float = float(bs["maxHp"]) + float(b["maxHp"]) + float(bs["maxHp"]) * float(b["maxHpPct"])
	var new_max_mana: float = float(bs["maxMana"]) + float(b["maxMana"])
	max_mana = new_max_mana
	attack_speed = float(bs["attackSpeed"]) * (1.0 + float(b["attackSpeedPct"]))
	attack_range = float(bs["attackRange"])
	move_speed = float(bs["moveSpeed"]) + float(b["moveSpeed"]) + float(bs["moveSpeed"]) * float(b["moveSpeedPct"])
	if full_heal or old_max <= 0.0:
		max_hp = new_max_hp
		hp = max_hp
		mana = max_mana
	else:
		var gained := new_max_hp - max_hp
		max_hp = new_max_hp
		if gained > 0.0:
			hp += gained
		hp = minf(hp, max_hp)
		mana = minf(mana, max_mana)


func refresh_items() -> void:
	item_bonus = _empty_bonus()
	for id in inventory:
		_accumulate_item(ItemData.get_item(id))
	_apply_items(false, max_hp)


func buy_item(id: String) -> String:
	var item := ItemData.get_item(id)
	if item.is_empty():
		return "unknown_item"
	if not alive:
		return "dead"
	if gold < int(item["cost"]):
		return "not_enough_gold"
	if item["consumable"]:
		if int(potions[id]) >= int(item["maxStack"]):
			return "stack_full"
		potions[id] = int(potions[id]) + 1
	else:
		if inventory.size() >= ItemData.INVENTORY_SIZE:
			return "inventory_full"
		inventory.append(id)
	gold -= int(item["cost"])
	refresh_items()
	return "ok"


func sell_item(slot: int) -> void:
	if slot < 0 or slot >= inventory.size():
		return
	var item := ItemData.get_item(inventory[slot])
	inventory.remove_at(slot)
	gold += int(int(item.get("cost", 0)) * 0.6)
	refresh_items()


func use_potion(kind: String) -> bool:
	var id := ItemData.MANA_POTION_ID if kind == "mana" else ItemData.HEALTH_POTION_ID
	if int(potions[id]) <= 0 or not alive:
		return false
	var use: Dictionary = ItemData.get_item(id)["use"]
	var dur: float = use["duration"]
	var amount := 0.0
	if kind == "mana":
		amount = float(use.get("manaOverTimePct", 0.0)) * max_mana
	else:
		amount = float(use.get("healOverTimePct", 0.0)) * max_hp
	potion_effects = potion_effects.filter(func(p): return p["kind"] != kind)
	potion_effects.append({"kind": kind, "remaining": dur, "amount": amount})
	potions[id] = int(potions[id]) - 1
	return true


func effective_attack_speed() -> float:
	var ramp := 1.0
	if item_bonus.get("ramp", false):
		ramp += 0.08 * float(ramp_stacks)
	if buff_as_timer > 0.0:
		ramp *= buff_as_mult
	return attack_speed * ramp


func is_opening_sprint() -> bool:
	return match_ref != null and float(match_ref.get("match_time")) < OPENING_SPRINT_SECONDS


func effective_move_speed() -> float:
	var ms := move_speed
	if is_opening_sprint():
		ms *= OPENING_SPRINT_MULTIPLIER
	if buff_speed_timer > 0.0:
		ms *= buff_speed_mult
	if slow_timer > 0.0:
		ms *= 1.0 - slow_strength
	return ms

# ---------------------------------------------------------------- visuals

func _build_visual() -> void:
	model = MapBuilder.instantiate_model(spec["model"])
	model.name = "Model"
	add_child(model)
	anim = MapBuilder.find_animation_player(model)
	if anim:
		for a in anim.get_animation_list():
			var an := anim.get_animation(a)
			if a in ["Idle", "Walk", "Run", "CrouchIdle", "CrouchWalk"]:
				an.loop_mode = Animation.LOOP_LINEAR
		_play("Idle", 0.0)
	_apply_cloth(model)

	# Team ring on the ground.
	ring = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.62
	torus.outer_radius = 0.78
	ring.mesh = torus
	var rm := StandardMaterial3D.new()
	rm.albedo_color = Color(0.3, 0.6, 1.0) if team == "blue" else Color(1.0, 0.35, 0.3)
	if is_player:
		rm.albedo_color = Color(0.45, 1.0, 0.55)
	rm.emission_enabled = true
	rm.emission = rm.albedo_color
	rm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	ring.material_override = rm
	ring.position = Vector3(0, 0.05, 0)
	ring.scale = Vector3(1, 0.15, 1)
	add_child(ring)

	_shadow = MeshInstance3D.new()
	var disc := CylinderMesh.new()
	disc.top_radius = 0.7
	disc.bottom_radius = 0.7
	disc.height = 0.02
	_shadow.mesh = disc
	var sm := StandardMaterial3D.new()
	sm.albedo_color = Color(0, 0, 0, 0.35)
	sm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_shadow.material_override = sm
	_shadow.position = Vector3(0, 0.02, 0)
	add_child(_shadow)

	_build_health_bar()


func _apply_cloth(n: Node) -> void:
	var meshes: Array = []
	MapBuilder.find_meshes(n, meshes)
	for m in meshes:
		var mi := m as MeshInstance3D
		if mi.mesh == null:
			continue
		for s in range(mi.mesh.get_surface_count()):
			var base := mi.get_active_material(s)
			var lname := mi.name.to_lower()
			var is_cloth := lname.contains("cloth") or lname.contains("cape") or lname.contains("coat")
			if base:
				var bn := base.resource_name.to_lower()
				is_cloth = is_cloth or bn.contains("cloth") or bn.contains("cape") or bn.contains("coat")
			if not is_cloth:
				continue
			var mat := ShaderMaterial.new()
			mat.shader = cloth_shader
			if base is BaseMaterial3D:
				var bm := base as BaseMaterial3D
				if bm.albedo_texture:
					mat.set_shader_parameter("albedo_tex", bm.albedo_texture)
				mat.set_shader_parameter("tint", bm.albedo_color)
			mi.set_surface_override_material(s, mat)
			cloth_materials.append(mat)


func _build_health_bar() -> void:
	health_bar = Node3D.new()
	health_bar.position = Vector3(0, 2.45, 0)
	add_child(health_bar)
	var bg := MeshInstance3D.new()
	var bm := QuadMesh.new()
	bm.size = Vector2(1.6, 0.18)
	bg.mesh = bm
	var bgm := StandardMaterial3D.new()
	bgm.albedo_color = Color(0.05, 0.05, 0.06)
	bgm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bgm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bg.material_override = bgm
	health_bar.add_child(bg)
	_bar_fill = MeshInstance3D.new()
	var fm := QuadMesh.new()
	fm.size = Vector2(1.54, 0.13)
	_bar_fill.mesh = fm
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.3, 0.9, 0.4) if team == "blue" else Color(0.95, 0.3, 0.25)
	if is_player:
		fmat.albedo_color = Color(0.35, 0.95, 0.5)
	fmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fmat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	fmat.render_priority = 1
	_bar_fill.material_override = fmat
	_bar_fill.position = Vector3(0, 0, 0.01)
	health_bar.add_child(_bar_fill)


func _update_health_bar() -> void:
	if _bar_fill == null:
		return
	var f := clampf(hp / maxf(max_hp, 1.0), 0.0, 1.0)
	_bar_fill.scale.x = maxf(f, 0.001)
	_bar_fill.position.x = -(1.0 - f) * 0.77


func _set_model_alpha(alpha: float) -> void:
	if model == null:
		return
	var meshes: Array = []
	MapBuilder.find_meshes(model, meshes)
	for m in meshes:
		(m as GeometryInstance3D).transparency = 1.0 - alpha


func _play(anim_name: String, blend: float = 0.15) -> void:
	if anim == null or current_anim == anim_name:
		return
	if not anim.has_animation(anim_name):
		return
	current_anim = anim_name
	anim.play(anim_name, blend)


func play_action(anim_name: String, duration: float = 0.6) -> void:
	if anim == null or not anim.has_animation(anim_name):
		return
	current_anim = anim_name
	anim.play(anim_name, 0.08)
	anim.speed_scale = 1.0
	action_lock = duration


func _update_animation(delta: float) -> void:
	for m in cloth_materials:
		m.set_shader_parameter("speed_factor", clampf(ground_speed / 6.0, 0.0, 1.5))
	if anim == null:
		return
	if not alive:
		return
	if action_lock > 0.0:
		action_lock -= delta
		return
	if is_crouching:
		_play("CrouchWalk" if is_moving else "CrouchIdle", 0.18)
	elif is_moving:
		_play("Run" if (is_sprinting or ground_speed > RUN_THRESHOLD) else "Walk", 0.14)
	else:
		_play("Idle", 0.18)
	# Sync playback to ground speed so planted feet do not skate.
	if is_moving and ground_speed > 0.05:
		var ref := WALK_REF_SPEED * (1.8 if current_anim == "Run" else 1.0)
		anim.speed_scale = clampf(ground_speed / ref, 0.6, 2.4)
	else:
		anim.speed_scale = 1.0

# ---------------------------------------------------------------- orders

func issue_move(target: Vector2) -> void:
	if not alive:
		return
	if collision:
		target = collision.clamp_destination(target, RADIUS)
	move_target = target
	has_move_order = true
	attack_target = null
	attack_move = false
	recalling = 0.0
	if collision:
		collision.reset_agent(name)


func issue_attack(target: Node) -> void:
	if not alive or target == null:
		return
	attack_target = target
	attack_move = false
	has_move_order = false
	recalling = 0.0


func issue_attack_move(target: Vector2) -> void:
	issue_move(target)
	attack_move = true


func stop() -> void:
	has_move_order = false
	attack_target = null
	direct_input = Vector2.ZERO


func start_recall() -> void:
	if alive:
		recalling = 6.0
		has_move_order = false
		attack_target = null

# ---------------------------------------------------------------- combat

func take_damage(amount: float, damage_type: String, source: Node, pen_pct: float = 0.0) -> float:
	if not alive:
		return 0.0
	var resist := armor if damage_type == "physical" else mr
	if damage_type == "true":
		resist = 0.0
	resist *= 1.0 - clampf(pen_pct, 0.0, 0.6)
	var mult := 100.0 / (100.0 + maxf(resist, 0.0))
	var dmg := amount * mult
	if shield > 0.0:
		var absorbed := minf(shield, dmg)
		shield -= absorbed
		dmg -= absorbed
	hp -= dmg
	if recalling > 0.0:
		recalling = 0.0
	if stealthed:
		stealth_reveal_timer = BUSH_REVEAL_SEC
	if hp <= 0.0:
		hp = 0.0
		_die(source)
	return dmg


func heal(amount: float) -> void:
	if alive:
		hp = minf(max_hp, hp + amount)


func apply_cc(cc: Dictionary) -> void:
	var t: String = cc.get("type", "")
	var d: float = cc.get("duration", 0.0)
	match t:
		"stun", "knockup":
			stun_timer = maxf(stun_timer, d)
		"root":
			root_timer = maxf(root_timer, d)
		"silence":
			silence_timer = maxf(silence_timer, d)
		"slow":
			slow_timer = maxf(slow_timer, d)
			slow_strength = maxf(slow_strength, float(cc.get("strength", 0.3)))


func _die(source: Node) -> void:
	alive = false
	deaths += 1
	has_move_order = false
	attack_target = null
	respawn_timer = 6.0 + 2.0 * float(level)
	var played_clip := false
	if anim and anim.has_animation("Death"):
		play_action("Death", 999.0)
		played_clip = true
	if not played_clip and model:
		var tw := create_tween()
		tw.set_parallel(true)
		tw.tween_property(model, "rotation:x", -1.25, 0.62).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		tw.tween_property(model, "position:y", -0.28, 0.62)
	died.emit(self)
	if match_ref and match_ref.has_method("on_champion_died"):
		match_ref.on_champion_died(self, source)


func respawn() -> void:
	alive = true
	hp = max_hp
	mana = max_mana
	respawn_timer = 0.0
	stun_timer = 0.0
	slow_timer = 0.0
	root_timer = 0.0
	action_lock = 0.0
	current_anim = ""
	if model:
		model.rotation.x = 0.0
		model.position.y = 0.0
	var p := spawn_point
	if collision:
		p = collision.resolve(p, RADIUS)
		collision.reset_agent(name)
	position = Vector3(p.x, 0.0, p.y)
	visible = true
	_play("Idle", 0.0)


func add_xp(amount: float) -> void:
	if level >= ChampionData.MAX_LEVEL:
		return
	xp += amount
	while level < ChampionData.MAX_LEVEL and xp >= ChampionData.xp_for_level(level):
		xp -= ChampionData.xp_for_level(level)
		level += 1
		_recompute_level_stats(false)
		hp = minf(max_hp, hp + max_hp * 0.08)
		leveled_up.emit(self, level)
	if level >= ChampionData.MAX_LEVEL:
		xp = 0.0


func reveal(seconds: float = BUSH_REVEAL_SEC) -> void:
	stealth_reveal_timer = maxf(stealth_reveal_timer, seconds)

# ---------------------------------------------------------------- per-frame

func tick(delta: float) -> void:
	_tick_timers(delta)
	if not alive:
		respawn_timer -= delta
		ground_speed = 0.0
		is_moving = false
		if respawn_timer <= 0.0:
			respawn()
		return

	var bs := base_stats
	hp = minf(max_hp, hp + float(bs["hpRegen"]) * delta)
	mana = minf(max_mana, mana + float(bs["manaRegen"]) * delta)
	_tick_potions(delta)

	if recalling > 0.0:
		recalling -= delta
		if recalling <= 0.0:
			recalling = 0.0
			var p := spawn_point
			if collision:
				p = collision.resolve(p, RADIUS)
			position = Vector3(p.x, 0.0, p.y)

	var before := pos2()
	_tick_movement(delta)
	var after := pos2()
	var disp := after.distance_to(before)
	ground_speed = disp / maxf(delta, 1e-5)
	is_moving = ground_speed > 0.15
	is_sprinting = is_moving and is_opening_sprint()

	_tick_attack(delta)
	_update_animation(delta)
	_update_health_bar()
	_update_visibility()
	position.y = 0.0


func _tick_timers(delta: float) -> void:
	for k in cooldowns:
		cooldowns[k] = maxf(0.0, float(cooldowns[k]) - delta)
	attack_cooldown = maxf(0.0, attack_cooldown - delta)
	stun_timer = maxf(0.0, stun_timer - delta)
	root_timer = maxf(0.0, root_timer - delta)
	silence_timer = maxf(0.0, silence_timer - delta)
	if slow_timer > 0.0:
		slow_timer -= delta
		if slow_timer <= 0.0:
			slow_strength = 0.0
	if shield_timer > 0.0:
		shield_timer -= delta
		if shield_timer <= 0.0:
			shield = 0.0
	buff_speed_timer = maxf(0.0, buff_speed_timer - delta)
	buff_as_timer = maxf(0.0, buff_as_timer - delta)
	stealth_reveal_timer = maxf(0.0, stealth_reveal_timer - delta)
	time_since_attack += delta
	if ramp_stacks > 0 and time_since_attack > 4.0:
		ramp_stacks = 0


func _tick_potions(delta: float) -> void:
	for p in potion_effects:
		if p["remaining"] <= 0.0:
			continue
		var step: float = minf(delta, p["remaining"])
		var amt: float = float(p["amount"]) * step / float(p["remaining"])
		if p["kind"] == "health":
			heal(amt)
		else:
			mana = minf(max_mana, mana + amt)
		p["amount"] = float(p["amount"]) - amt
		p["remaining"] = float(p["remaining"]) - step
	potion_effects = potion_effects.filter(func(p): return float(p["remaining"]) > 1e-6)


func _tick_movement(delta: float) -> void:
	var rooted := stun_timer > 0.0 or root_timer > 0.0
	if rooted:
		return
	var speed := effective_move_speed()
	var p := pos2()

	# Direct steering (WASD / left stick / virtual joystick) overrides orders.
	if direct_input.length() > 0.15:
		has_move_order = false
		attack_target = null
		recalling = 0.0
		var dir := direct_input.limit_length(1.0)
		var next := p + dir * speed * delta
		if collision:
			next = collision.resolve(next, RADIUS)
			# Slide along solids instead of stopping dead against them.
			if next.distance_to(p) < speed * delta * 0.3:
				var alt := collision.steer(name, p, p + dir * 3.0, RADIUS)
				next = collision.resolve(p + alt * speed * delta, RADIUS)
		position.x = next.x
		position.z = next.y
		_face(dir, delta)
		return

	# Chase attack target into range.
	if attack_target != null:
		if not is_instance_valid(attack_target) or not _target_alive(attack_target):
			attack_target = null
		else:
			var tp := _target_pos(attack_target)
			var reach := attack_range + RADIUS + _target_radius(attack_target)
			if p.distance_to(tp) > reach * 0.95:
				_step_to(tp, speed, delta)
			else:
				_face(tp - p, delta)
			return

	if has_move_order:
		var arrived := _step_to(move_target, speed, delta)
		if arrived:
			has_move_order = false
			attack_move = false


func _step_to(goal: Vector2, speed: float, delta: float) -> bool:
	var p := pos2()
	if collision:
		var res := collision.move_toward(name, p, goal, speed, delta, RADIUS, ARRIVE)
		var np: Vector2 = res["pos"]
		position.x = np.x
		position.z = np.y
		var d: Vector2 = res["dir"]
		if d.length() > 0.01:
			_face(d, delta)
		return bool(res["arrived"])
	var to := goal - p
	if to.length() <= ARRIVE:
		return true
	var step := minf(speed * delta, to.length())
	var n := p + to.normalized() * step
	position.x = n.x
	position.z = n.y
	_face(to, delta)
	return false


func _face(dir: Vector2, delta: float) -> void:
	if dir.length() < 1e-4:
		return
	var target := atan2(dir.x, dir.y)
	facing = lerp_angle(facing, target, clampf(TURN_SPEED * delta, 0.0, 1.0))
	_apply_facing(false)


func _apply_facing(_instant: bool) -> void:
	if model:
		model.rotation.y = facing


func _target_alive(t: Node) -> bool:
	if t == null or not is_instance_valid(t):
		return false
	var a = t.get("alive")
	return a == null or bool(a)


func _target_pos(t: Node) -> Vector2:
	var n := t as Node3D
	return Vector2(n.global_position.x, n.global_position.z)


func _target_radius(t: Node) -> float:
	var r = t.get("radius")
	if r == null:
		r = t.get("body_radius")
	return float(r) if r != null else 0.6


func _tick_attack(delta: float) -> void:
	if stun_timer > 0.0 or match_ref == null:
		return
	# Acquire nearby enemies when idle or attack-moving.
	if attack_target == null and auto_attack_enabled and (attack_move or (not has_move_order and direct_input.length() <= 0.15)):
		if match_ref.has_method("find_auto_target"):
			var t = match_ref.find_auto_target(self)
			if t != null:
				attack_target = t
	if attack_target == null or not _target_alive(attack_target):
		return
	var p := pos2()
	var tp := _target_pos(attack_target)
	var reach := attack_range + RADIUS + _target_radius(attack_target)
	if p.distance_to(tp) <= reach and attack_cooldown <= 0.0:
		attack_cooldown = 1.0 / maxf(effective_attack_speed(), 0.1)
		time_since_attack = 0.0
		if item_bonus.get("ramp", false):
			ramp_stacks = mini(8, ramp_stacks + 1)
		hit_counter += 1
		reveal()
		_face(tp - p, 1.0)
		play_action("Attack", 0.45)
		var dmg := ad
		var crit := randf() < float(base_stats.get("critChance", 0.0))
		if crit:
			dmg *= 1.75
		# Passive: Kaelen ignites every 3rd attack.
		var bonus_magic := 0.0
		if spec["passive"]["effect"] == "on_hit_burn" and hit_counter % 3 == 0:
			bonus_magic = float(spec["passive"]["value"])
		if match_ref.has_method("champion_auto_attack"):
			match_ref.champion_auto_attack(self, attack_target, dmg, bonus_magic, crit)


func _update_visibility() -> void:
	# Enemy stealthed champions are invisible to the player; allies show as shadowed.
	var alpha := 1.0
	if stealthed:
		if is_player or (match_ref and match_ref.get("player_team") == team):
			alpha = 0.45
		else:
			alpha = 0.0
	_set_model_alpha(alpha)
	var show_ui := alpha > 0.01
	if health_bar:
		health_bar.visible = show_ui
	if ring:
		ring.visible = show_ui


func set_bush_state(bush_id: String, hidden: bool) -> void:
	in_bush_id = bush_id
	stealthed = hidden
	# Crouch / crouch-walk inside stealth grass with no speed penalty.
	is_crouching = bush_id != "" and alive
