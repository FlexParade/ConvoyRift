extends Node
## Web/mobile readability: in portrait windows the 1280-wide design canvas would be
## scaled down to the narrow screen width, making menus and the HUD tiny. Lower the
## content scale factor in portrait so the logical width is about 960 units (wide enough that the in-match bottom bar is not clipped), and
## restore it in landscape. Harmless on desktop (landscape windows keep factor 1).

const PORTRAIT_LOGICAL_WIDTH := 960.0
const BASE_WIDTH := 1280.0

func _ready() -> void:
	get_tree().root.size_changed.connect(_apply)
	_apply()

func _apply() -> void:
	var win := get_window()
	var sz := win.size
	if sz.x <= 0 or sz.y <= 0:
		return
	var factor := 1.0
	if sz.y > sz.x:
		factor = BASE_WIDTH / PORTRAIT_LOGICAL_WIDTH  # >1 enlarges UI (fewer logical units)
	if not is_equal_approx(win.content_scale_factor, factor):
		win.content_scale_factor = factor
