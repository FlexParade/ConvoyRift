class_name ShopModal
extends Control
## Full item shop: flat and percentage-based equipment plus Health / Mana potions.
## Percentage items show the live bonus they would grant this champion right now.

signal closed

var match_ref: Node = null
var grid: GridContainer
var gold_label: Label
var status_label: Label
var inv_row: HBoxContainer


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_build()
	visible = false


func bind(m: Node) -> void:
	match_ref = m
	refresh()


func _panel_style(bg: Color, border: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(10)
	sb.set_content_margin_all(10)
	return sb


func _build() -> void:
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.55)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(dim)

	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.anchor_left = 0.08
	panel.anchor_right = 0.92
	panel.anchor_top = 0.06
	panel.anchor_bottom = 0.94
	panel.offset_left = 0
	panel.offset_right = 0
	panel.offset_top = 0
	panel.offset_bottom = 0
	panel.add_theme_stylebox_override("panel", _panel_style(Color(0.07, 0.08, 0.12, 0.97), Color(0.85, 0.7, 0.3)))
	add_child(panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	panel.add_child(vb)

	var header := HBoxContainer.new()
	vb.add_child(header)
	var title := Label.new()
	title.text = "CONVOY RIFT  ·  ITEM SHOP"
	title.add_theme_font_size_override("font_size", 22)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(title)
	gold_label = Label.new()
	gold_label.add_theme_font_size_override("font_size", 20)
	gold_label.add_theme_color_override("font_color", Color(1.0, 0.85, 0.3))
	header.add_child(gold_label)
	var close := Button.new()
	close.text = "  Close (P)  "
	close.pressed.connect(func(): closed.emit())
	header.add_child(close)

	status_label = Label.new()
	status_label.text = "6 item slots + 2 potion slots. Percentage items scale with your own stats."
	vb.add_child(status_label)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(scroll)
	grid = GridContainer.new()
	grid.columns = 3
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	scroll.add_child(grid)

	for item in ItemData.ITEMS:
		grid.add_child(_item_card(item))

	var inv_title := Label.new()
	inv_title.text = "Inventory (tap an item to sell for 60%)"
	vb.add_child(inv_title)
	inv_row = HBoxContainer.new()
	vb.add_child(inv_row)


func _item_card(item: Dictionary) -> Control:
	var card := PanelContainer.new()
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var col := Color(item["color"])
	card.add_theme_stylebox_override("panel", _panel_style(Color(0.12, 0.13, 0.18), col))
	var vb := VBoxContainer.new()
	card.add_child(vb)
	var top := HBoxContainer.new()
	vb.add_child(top)
	var icon_path := ItemData.icon_path(item["id"])
	if icon_path != "" and ResourceLoader.exists(icon_path):
		var tr := TextureRect.new()
		tr.texture = load(icon_path)
		tr.custom_minimum_size = Vector2(40, 40)
		tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		top.add_child(tr)
	else:
		var swatch := ColorRect.new()
		swatch.color = col
		swatch.custom_minimum_size = Vector2(28, 28)
		top.add_child(swatch)
	var name_l := Label.new()
	name_l.text = item["name"]
	name_l.add_theme_font_size_override("font_size", 16)
	name_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(name_l)
	var desc := Label.new()
	desc.text = item["description"]
	desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	desc.add_theme_font_size_override("font_size", 12)
	desc.custom_minimum_size = Vector2(180, 0)
	vb.add_child(desc)
	var pct := Label.new()
	pct.name = "Pct"
	pct.add_theme_font_size_override("font_size", 12)
	pct.add_theme_color_override("font_color", Color(0.6, 0.9, 1.0))
	vb.add_child(pct)
	var buy := Button.new()
	buy.text = "Buy  %dg" % int(item["cost"])
	buy.pressed.connect(_on_buy.bind(String(item["id"])))
	vb.add_child(buy)
	card.set_meta("item_id", item["id"])
	return card


func _on_buy(id: String) -> void:
	if match_ref == null:
		return
	var p = match_ref.get("player")
	if p == null:
		return
	var res: String = p.buy_item(id)
	match res:
		"ok":
			status_label.text = "Purchased %s." % ItemData.get_item(id)["name"]
		"not_enough_gold":
			status_label.text = "Not enough gold."
		"inventory_full":
			status_label.text = "All 6 item slots are full."
		"stack_full":
			status_label.text = "Potion stack is full (5)."
		"dead":
			status_label.text = "You can't shop while dead."
		_:
			status_label.text = res
	refresh()


func _on_sell(slot: int) -> void:
	var p = match_ref.get("player") if match_ref else null
	if p:
		p.sell_item(slot)
	refresh()


func refresh() -> void:
	if match_ref == null or grid == null:
		return
	var p = match_ref.get("player")
	if p == null:
		return
	gold_label.text = "%d g" % int(p.gold)
	# Percentage preview against the champion's current base stats.
	for card in grid.get_children():
		var id: String = card.get_meta("item_id", "")
		var item := ItemData.get_item(id)
		var pct := card.find_child("Pct", true, false) as Label
		if pct == null:
			continue
		var st: Dictionary = item["stats"]
		var parts: Array[String] = []
		if st.has("adPct"):
			parts.append("+%.0f AD" % (float(p.ad) * float(st["adPct"])))
		if st.has("apPct"):
			parts.append("+%.0f AP" % (float(p.ap) * float(st["apPct"])))
		if st.has("armorPct"):
			parts.append("+%.0f Armor" % (float(p.armor) * float(st["armorPct"])))
		if st.has("mrPct"):
			parts.append("+%.0f MR" % (float(p.mr) * float(st["mrPct"])))
		if st.has("maxHpPct"):
			parts.append("+%.0f HP" % (float(p.base_stats["maxHp"]) * float(st["maxHpPct"])))
		pct.text = ("Now: " + ", ".join(parts)) if parts.size() > 0 else ""

	for c in inv_row.get_children():
		c.queue_free()
	for i in range(ItemData.INVENTORY_SIZE):
		var b := Button.new()
		b.custom_minimum_size = Vector2(110, 36)
		if i < p.inventory.size():
			var it := ItemData.get_item(p.inventory[i])
			b.text = it["name"]
			b.pressed.connect(_on_sell.bind(i))
		else:
			b.text = "— empty —"
			b.disabled = true
		inv_row.add_child(b)
	for pid in [ItemData.HEALTH_POTION_ID, ItemData.MANA_POTION_ID]:
		var l := Label.new()
		l.text = "  %s x%d" % [ItemData.get_item(pid)["name"], int(p.potions[pid])]
		inv_row.add_child(l)
