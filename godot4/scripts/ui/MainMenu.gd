extends Control
## Main menu: choose 2v2 / 3v3 / 5v5 and one of the 15 champions, then start.

var selected_mode: String = "3v3"
var selected_champion: String = "kaelen"
var mode_buttons: Dictionary = {}
var champ_buttons: Dictionary = {}
var info_label: Label
var mode_label: Label
var champ_grid: GridContainer


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	var gs := get_node_or_null("/root/GameState")
	if gs:
		selected_mode = gs.get("mode")
		selected_champion = gs.get("champion")
	_build()
	_refresh()
	get_viewport().size_changed.connect(_relayout)
	_relayout()


func _style(bg: Color, border: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(8)
	sb.set_content_margin_all(6)
	return sb


func _build() -> void:
	var bg := ColorRect.new()
	bg.color = Color(0.05, 0.06, 0.1)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	for side in ["margin_left", "margin_right", "margin_top", "margin_bottom"]:
		margin.add_theme_constant_override(side, 18)
	add_child(margin)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	margin.add_child(vb)

	var title := Label.new()
	title.text = "CONVOY RIFT"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 40)
	title.add_theme_color_override("font_color", Color(1.0, 0.82, 0.35))
	vb.add_child(title)

	var sub := Label.new()
	sub.text = "Godot 4 Edition"
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(sub)

	var modes := HBoxContainer.new()
	modes.alignment = BoxContainer.ALIGNMENT_CENTER
	modes.add_theme_constant_override("separation", 12)
	vb.add_child(modes)
	for m in [["2v2", "2v2 Skirmish (3 Lanes)"], ["3v3", "3v3 Clash (3 Lanes)"], ["5v5", "5v5 Grand Rift (4 Lanes)"]]:
		var b := Button.new()
		b.text = m[1]
		b.custom_minimum_size = Vector2(200, 44)
		b.toggle_mode = true
		b.pressed.connect(_select_mode.bind(String(m[0])))
		modes.add_child(b)
		mode_buttons[m[0]] = b

	mode_label = Label.new()
	mode_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(mode_label)

	var pick := Label.new()
	pick.text = "Choose your champion"
	pick.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(pick)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(scroll)
	var grid := GridContainer.new()
	champ_grid = grid
	grid.columns = 5
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	scroll.add_child(grid)
	for c in ChampionData.CHAMPIONS:
		var b := Button.new()
		b.custom_minimum_size = Vector2(150, 64)
		b.toggle_mode = true
		var hb := HBoxContainer.new()
		hb.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hb.set_anchors_preset(Control.PRESET_FULL_RECT)
		b.add_child(hb)
		var icon := TextureRect.new()
		var ip := ChampionData.icon_path(c["id"], "R")
		if ResourceLoader.exists(ip):
			icon.texture = load(ip)
		icon.custom_minimum_size = Vector2(52, 52)
		icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hb.add_child(icon)
		var l := Label.new()
		l.text = "%s\n%s" % [c["name"], c["role"]]
		l.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hb.add_child(l)
		b.pressed.connect(_select_champion.bind(String(c["id"])))
		grid.add_child(b)
		champ_buttons[c["id"]] = b

	info_label = Label.new()
	info_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	info_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(info_label)

	var start := Button.new()
	start.text = "START MATCH"
	start.custom_minimum_size = Vector2(260, 54)
	start.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	start.add_theme_font_size_override("font_size", 22)
	start.pressed.connect(_start)
	vb.add_child(start)

	var help := Label.new()
	help.text = "Move: tap / drag (mouse or touch), right-click, arrow keys, left stick or touch joystick · Abilities Q W E R (gamepad X Y LB RB) · Attack Space · Recall B · Shop P · Potions 7 / 8 · Menu Esc"
	help.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	help.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	help.add_theme_font_size_override("font_size", 12)
	vb.add_child(help)


func _relayout() -> void:
	if champ_grid == null:
		return
	var w := get_viewport_rect().size.x
	champ_grid.columns = 3 if w < 620.0 else (4 if w < 860.0 else 5)


func _select_mode(m: String) -> void:
	selected_mode = m
	_refresh()


func _select_champion(id: String) -> void:
	selected_champion = id
	_refresh()


func _refresh() -> void:
	for k in mode_buttons:
		(mode_buttons[k] as Button).button_pressed = k == selected_mode
	for k in champ_buttons:
		(champ_buttons[k] as Button).button_pressed = k == selected_champion
	var desc := {
		"2v2": "Fast 2v2 across 3 lanes with twin forest pockets and a Mid Highway.",
		"3v3": "Classic 3v3 across 3 lanes, 4 forest quadrants, and a contested Mid Highway.",
		"5v5": "Full 5v5 across 4 lanes, deep forests, and dual center highways.",
	}
	mode_label.text = desc[selected_mode]
	var c := ChampionData.get_champion(selected_champion)
	var s: Dictionary = c["stats"]
	var lines: Array[String] = []
	lines.append("%s, %s — %s" % [c["name"], c["title"], c["role"]])
	lines.append("HP %d · Mana %d · AD %d · AP %d · Armor %d · MR %d · Speed %.1f" % [s["maxHp"], s["maxMana"], s["attackDamage"], s["abilityPower"], s["armor"], s["magicResist"], s["moveSpeed"]])
	lines.append("Passive — %s: %s" % [c["passive"]["name"], c["passive"]["description"]])
	for k in ["Q", "W", "E", "R"]:
		var a: Dictionary = c["abilities"][k]
		lines.append("%s — %s: %s" % [k, a["name"], a["description"]])
	info_label.text = "\n".join(lines)


func _start() -> void:
	var gs := get_node_or_null("/root/GameState")
	if gs:
		gs.set("mode", selected_mode)
		gs.set("champion", selected_champion)
	get_tree().change_scene_to_file("res://scenes/Arena.tscn")
