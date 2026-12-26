class_name HudController
extends CanvasLayer
## In-match HUD: bottom ability bar with the illustrated ability icons (Passive, Q,
## W, E, R + Attack / Recall / Shop), 6 item slots + 2 smaller potion slots, boss
## countdown pill, opening-sprint pill, HP/mana/level/gold readout, announcements,
## a mobile virtual joystick, and the item shop modal.

var match_ref: Node = null
var root: Control
var ability_buttons: Dictionary = {}
var passive_icon: TextureRect
var item_slots: Array = []
var potion_slots: Array = []
var hp_bar: ProgressBar
var mana_bar: ProgressBar
var stats_label: Label
var boss_pill: Label
var sprint_pill: Label
var announce_label: Label
var clock_label: Label
var end_panel: PanelContainer
var end_label: Label
var shop: ShopModal
var joy_base: Control
var joy_knob: Control
var _joy_vec := Vector2.ZERO
var _joy_touch := -1
var _built_for := ""


func _ready() -> void:
	root = Control.new()
	root.name = "Root"
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	_build()


func bind(m: Node) -> void:
	match_ref = m
	var shop_scene: PackedScene = load("res://scenes/ShopModal.tscn")
	shop = shop_scene.instantiate()
	root.add_child(shop)
	shop.bind(m)
	shop.closed.connect(func(): set_shop_open(false))
	refresh()


func joystick_vector() -> Vector2:
	return _joy_vec


func set_shop_open(open: bool) -> void:
	if shop:
		shop.visible = open
		if open:
			shop.refresh()
	if match_ref:
		match_ref.set("shop_open", open)

# ---------------------------------------------------------------- building

func _style(bg: Color, border: Color, radius: int = 8) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	return sb


func _pill(text: String, bg: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", 15)
	l.add_theme_stylebox_override("normal", _style(bg, Color(1, 1, 1, 0.25), 14))
	return l


func _icon_button(size: Vector2, badge: String) -> Button:
	var b := Button.new()
	b.custom_minimum_size = size
	b.add_theme_stylebox_override("normal", _style(Color(0.08, 0.09, 0.13, 0.9), Color(0.75, 0.62, 0.28)))
	b.add_theme_stylebox_override("hover", _style(Color(0.14, 0.15, 0.2, 0.95), Color(0.95, 0.82, 0.4)))
	b.add_theme_stylebox_override("pressed", _style(Color(0.2, 0.2, 0.26, 0.95), Color(1, 0.9, 0.5)))
	var icon := TextureRect.new()
	icon.name = "Icon"
	icon.set_anchors_preset(Control.PRESET_FULL_RECT)
	icon.offset_left = 3
	icon.offset_top = 3
	icon.offset_right = -3
	icon.offset_bottom = -3
	icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(icon)
	var cd := Label.new()
	cd.name = "Cooldown"
	cd.set_anchors_preset(Control.PRESET_FULL_RECT)
	cd.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cd.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	cd.add_theme_font_size_override("font_size", 20)
	cd.add_theme_color_override("font_color", Color(1, 1, 1))
	cd.add_theme_color_override("font_outline_color", Color(0, 0, 0))
	cd.add_theme_constant_override("outline_size", 6)
	cd.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(cd)
	var sweep := ColorRect.new()
	sweep.name = "Sweep"
	sweep.color = Color(0, 0, 0, 0.6)
	sweep.anchor_left = 0
	sweep.anchor_right = 1
	sweep.anchor_top = 0
	sweep.anchor_bottom = 0
	sweep.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(sweep)
	var bl := Label.new()
	bl.name = "Badge"
	bl.text = badge
	bl.position = Vector2(3, 0)
	bl.add_theme_font_size_override("font_size", 12)
	bl.add_theme_color_override("font_outline_color", Color(0, 0, 0))
	bl.add_theme_constant_override("outline_size", 4)
	bl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(bl)
	return b


func _set_icon(b: Button, path: String) -> void:
	var icon := b.get_node_or_null("Icon") as TextureRect
	if icon and ResourceLoader.exists(path):
		icon.texture = load(path)


func _build() -> void:
	# Top pills
	var top := HBoxContainer.new()
	top.set_anchors_preset(Control.PRESET_CENTER_TOP)
	top.anchor_left = 0.5
	top.anchor_right = 0.5
	top.offset_left = -260
	top.offset_right = 260
	top.offset_top = 8
	top.alignment = BoxContainer.ALIGNMENT_CENTER
	top.add_theme_constant_override("separation", 10)
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(top)
	clock_label = _pill("00:00", Color(0.05, 0.06, 0.1, 0.8))
	clock_label.custom_minimum_size = Vector2(80, 28)
	top.add_child(clock_label)
	boss_pill = _pill("Jungle Boss 1:30", Color(0.25, 0.1, 0.35, 0.85))
	boss_pill.custom_minimum_size = Vector2(150, 28)
	top.add_child(boss_pill)
	sprint_pill = _pill("SPRINT", Color(0.1, 0.35, 0.45, 0.85))
	sprint_pill.custom_minimum_size = Vector2(110, 28)
	top.add_child(sprint_pill)

	announce_label = Label.new()
	announce_label.set_anchors_preset(Control.PRESET_CENTER_TOP)
	announce_label.anchor_left = 0.5
	announce_label.anchor_right = 0.5
	announce_label.offset_left = -320
	announce_label.offset_right = 320
	announce_label.offset_top = 44
	announce_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	announce_label.add_theme_font_size_override("font_size", 18)
	announce_label.add_theme_color_override("font_outline_color", Color(0, 0, 0))
	announce_label.add_theme_constant_override("outline_size", 6)
	announce_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(announce_label)

	# Bottom bar
	var bottom := VBoxContainer.new()
	bottom.name = "BottomBar"
	bottom.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	bottom.anchor_left = 0.5
	bottom.anchor_right = 0.5
	bottom.anchor_top = 1.0
	bottom.anchor_bottom = 1.0
	bottom.offset_left = -330
	bottom.offset_right = 330
	bottom.offset_top = -150
	bottom.offset_bottom = -6
	bottom.alignment = BoxContainer.ALIGNMENT_END
	bottom.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(bottom)

	var bars := HBoxContainer.new()
	bars.alignment = BoxContainer.ALIGNMENT_CENTER
	bars.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bottom.add_child(bars)
	stats_label = Label.new()
	stats_label.add_theme_font_size_override("font_size", 13)
	stats_label.custom_minimum_size = Vector2(150, 0)
	bars.add_child(stats_label)
	var bar_box := VBoxContainer.new()
	bar_box.custom_minimum_size = Vector2(300, 0)
	bars.add_child(bar_box)
	hp_bar = ProgressBar.new()
	hp_bar.show_percentage = false
	hp_bar.custom_minimum_size = Vector2(300, 14)
	hp_bar.add_theme_stylebox_override("fill", _style(Color(0.25, 0.8, 0.35), Color(0, 0, 0, 0), 3))
	hp_bar.add_theme_stylebox_override("background", _style(Color(0.1, 0.1, 0.12, 0.9), Color(0, 0, 0, 0), 3))
	bar_box.add_child(hp_bar)
	mana_bar = ProgressBar.new()
	mana_bar.show_percentage = false
	mana_bar.custom_minimum_size = Vector2(300, 10)
	mana_bar.add_theme_stylebox_override("fill", _style(Color(0.25, 0.5, 0.95), Color(0, 0, 0, 0), 3))
	mana_bar.add_theme_stylebox_override("background", _style(Color(0.1, 0.1, 0.12, 0.9), Color(0, 0, 0, 0), 3))
	bar_box.add_child(mana_bar)

	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 5)
	bottom.add_child(row)

	# Passive
	var passive := _icon_button(Vector2(44, 44), "P")
	passive.tooltip_text = "Passive"
	row.add_child(passive)
	ability_buttons["P"] = passive

	for key in ["Q", "W", "E", "R"]:
		var b := _icon_button(Vector2(60, 60), key)
		b.pressed.connect(_on_ability.bind(key))
		row.add_child(b)
		ability_buttons[key] = b

	var atk := _icon_button(Vector2(56, 56), "A")
	_set_icon(atk, "res://assets/icons/abilities/action_attack.png")
	atk.pressed.connect(func():
		if match_ref and match_ref.get("player"):
			var p = match_ref.get("player")
			var t = match_ref.find_auto_target(p)
			if t:
				p.issue_attack(t))
	row.add_child(atk)

	var rec := _icon_button(Vector2(44, 44), "B")
	_set_icon(rec, "res://assets/icons/abilities/action_recall.png")
	rec.pressed.connect(func():
		if match_ref and match_ref.get("player"):
			match_ref.get("player").start_recall())
	row.add_child(rec)

	var shp := _icon_button(Vector2(44, 44), "P")
	_set_icon(shp, "res://assets/icons/abilities/action_shop.png")
	shp.pressed.connect(func():
		if match_ref:
			match_ref.toggle_shop())
	row.add_child(shp)

	# Inventory: 6 item slots + 2 smaller potion slots
	var inv := HBoxContainer.new()
	inv.add_theme_constant_override("separation", 3)
	row.add_child(inv)
	for i in range(6):
		var s := _icon_button(Vector2(36, 36), str(i + 1))
		inv.add_child(s)
		item_slots.append(s)
	for i in range(2):
		var s := _icon_button(Vector2(28, 28), "7" if i == 0 else "8")
		_set_icon(s, "res://assets/icons/abilities/item_health_potion.png" if i == 0 else "res://assets/icons/abilities/item_mana_potion.png")
		s.pressed.connect(_on_potion.bind("health" if i == 0 else "mana"))
		inv.add_child(s)
		potion_slots.append(s)

	# Mobile virtual joystick (bottom-left)
	joy_base = Control.new()
	joy_base.name = "Joystick"
	joy_base.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	joy_base.anchor_top = 1.0
	joy_base.anchor_bottom = 1.0
	joy_base.offset_left = 20
	joy_base.offset_top = -170
	joy_base.offset_right = 150
	joy_base.offset_bottom = -40
	joy_base.mouse_filter = Control.MOUSE_FILTER_STOP
	root.add_child(joy_base)
	var base_panel := Panel.new()
	base_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	base_panel.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.08), Color(1, 1, 1, 0.25), 65))
	base_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	joy_base.add_child(base_panel)
	joy_knob = Panel.new()
	(joy_knob as Panel).add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.35), Color(1, 1, 1, 0.5), 28))
	joy_knob.size = Vector2(56, 56)
	joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	joy_base.add_child(joy_knob)
	joy_base.gui_input.connect(_on_joy_input)
	joy_base.visible = DisplayServer.is_touchscreen_available()
	_center_knob()

	# End of match panel
	end_panel = PanelContainer.new()
	end_panel.set_anchors_preset(Control.PRESET_CENTER)
	end_panel.anchor_left = 0.5
	end_panel.anchor_right = 0.5
	end_panel.anchor_top = 0.5
	end_panel.anchor_bottom = 0.5
	end_panel.offset_left = -200
	end_panel.offset_right = 200
	end_panel.offset_top = -80
	end_panel.offset_bottom = 80
	end_panel.add_theme_stylebox_override("panel", _style(Color(0.05, 0.06, 0.1, 0.95), Color(0.9, 0.75, 0.3), 12))
	root.add_child(end_panel)
	var ev := VBoxContainer.new()
	ev.alignment = BoxContainer.ALIGNMENT_CENTER
	end_panel.add_child(ev)
	end_label = Label.new()
	end_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	end_label.add_theme_font_size_override("font_size", 28)
	ev.add_child(end_label)
	var menu_btn := Button.new()
	menu_btn.text = "Back to Main Menu"
	menu_btn.pressed.connect(func(): get_tree().change_scene_to_file("res://scenes/Main.tscn"))
	ev.add_child(menu_btn)
	end_panel.visible = false


func _center_knob() -> void:
	if joy_knob:
		joy_knob.position = joy_base.size * 0.5 - joy_knob.size * 0.5


func _on_joy_input(event: InputEvent) -> void:
	var center := joy_base.size * 0.5
	var radius := joy_base.size.x * 0.5
	if event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed:
			_joy_touch = st.index
			_joy_vec = ((st.position - center) / radius).limit_length(1.0)
		elif st.index == _joy_touch:
			_joy_touch = -1
			_joy_vec = Vector2.ZERO
	elif event is InputEventScreenDrag and (event as InputEventScreenDrag).index == _joy_touch:
		_joy_vec = (((event as InputEventScreenDrag).position - center) / radius).limit_length(1.0)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.pressed:
			_joy_touch = 0
			_joy_vec = ((mb.position - center) / radius).limit_length(1.0)
		else:
			_joy_touch = -1
			_joy_vec = Vector2.ZERO
	elif event is InputEventMouseMotion and _joy_touch == 0:
		_joy_vec = (((event as InputEventMouseMotion).position - center) / radius).limit_length(1.0)
	joy_knob.position = center + _joy_vec * (radius - 28.0) - joy_knob.size * 0.5


func _on_ability(key: String) -> void:
	if match_ref and match_ref.get("player"):
		match_ref.cast_ability(match_ref.get("player"), key)


func _on_potion(kind: String) -> void:
	if match_ref and match_ref.get("player"):
		match_ref.get("player").use_potion(kind)

# ---------------------------------------------------------------- refresh

func _fmt_time(t: float) -> String:
	var s := int(ceil(t))
	return "%d:%02d" % [s / 60, s % 60]


func refresh() -> void:
	if match_ref == null:
		return
	var p = match_ref.get("player")
	if p == null:
		return
	if _built_for != p.champ_id:
		_built_for = p.champ_id
		for key in ["P", "Q", "W", "E", "R"]:
			_set_icon(ability_buttons[key], ChampionData.icon_path(p.champ_id, key))
		(ability_buttons["P"] as Button).tooltip_text = "%s: %s" % [p.spec["passive"]["name"], p.spec["passive"]["description"]]
		for key in ["Q", "W", "E", "R"]:
			var a: Dictionary = p.spec["abilities"][key]
			(ability_buttons[key] as Button).tooltip_text = "%s — %s" % [a["name"], a["description"]]

	for key in ["Q", "W", "E", "R"]:
		var b: Button = ability_buttons[key]
		var cd := float(p.cooldowns[key])
		var total := float(p.spec["abilities"][key]["cooldown"])
		var lbl := b.get_node("Cooldown") as Label
		var sweep := b.get_node("Sweep") as ColorRect
		lbl.text = str(int(ceil(cd))) if cd > 0.0 else ""
		sweep.anchor_bottom = clampf(cd / maxf(total, 0.01), 0.0, 1.0)
		sweep.offset_bottom = 0

	hp_bar.max_value = p.max_hp
	hp_bar.value = p.hp
	mana_bar.max_value = p.max_mana
	mana_bar.value = p.mana
	var lvl_txt := "Lv %d" % p.level
	if p.level >= ChampionData.MAX_LEVEL:
		lvl_txt = "Lv 15 MAX"
	stats_label.text = "%s\n%s  %d/%d HP\n%d g  %d/%d/%d" % [p.display_name, lvl_txt, int(p.hp), int(p.max_hp), p.gold, p.kills, p.deaths, p.cs]
	if not p.alive:
		stats_label.text += "\nRespawn %ds" % int(ceil(p.respawn_timer))

	for i in range(6):
		var s: Button = item_slots[i]
		var icon := s.get_node("Icon") as TextureRect
		var lbl := s.get_node("Cooldown") as Label
		if i < p.inventory.size():
			var it := ItemData.get_item(p.inventory[i])
			var ip := ItemData.icon_path(p.inventory[i])
			if ip != "":
				_set_icon(s, ip)
			else:
				icon.texture = null
			lbl.text = "" if ip != "" else String(it["name"]).substr(0, 3)
			s.modulate = Color(it["color"]) if ip == "" else Color.WHITE
			s.tooltip_text = "%s: %s" % [it["name"], it["description"]]
		else:
			icon.texture = null
			lbl.text = ""
			s.modulate = Color(1, 1, 1, 0.6)
	for i in range(2):
		var s: Button = potion_slots[i]
		var id := ItemData.HEALTH_POTION_ID if i == 0 else ItemData.MANA_POTION_ID
		(s.get_node("Cooldown") as Label).text = str(int(p.potions[id]))

	var t := float(match_ref.get("match_time"))
	clock_label.text = _fmt_time(t).replace("0:", "00:") if t < 600 else _fmt_time(t)
	var mobs = match_ref.get("mobs")
	if mobs:
		boss_pill.text = "Jungle Boss " + _fmt_time(mobs.next_boss_in())
	var sprint_left := maxf(0.0, ChampionController.OPENING_SPRINT_SECONDS - t)
	sprint_pill.visible = sprint_left > 0.0
	sprint_pill.text = "SPRINT %.1fs" % sprint_left

	var at := float(match_ref.get("announce_timer"))
	announce_label.text = String(match_ref.get("announce_text")) if at > 0.0 else ""

	var w := String(match_ref.get("winner"))
	if w != "":
		end_panel.visible = true
		end_label.text = "VICTORY!" if w == match_ref.get("player_team") else "DEFEAT"
	if shop and shop.visible:
		shop.refresh()
