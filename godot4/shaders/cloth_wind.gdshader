shader_type spatial;
render_mode cull_disabled;

// Champion cloth / cape wind. Vertices farther from the body root (lower and
// outer) sway more, with a secondary flutter. speed_factor rises while moving.

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap;
uniform vec4 tint : source_color = vec4(1.0);
uniform float wind_strength = 0.035;
uniform float wind_speed = 2.2;
uniform float speed_factor = 0.0;
uniform float cloth_top = 1.3;

void vertex() {
	float hang = clamp((cloth_top - VERTEX.y) / max(cloth_top, 0.01), 0.0, 1.0);
	float outer = clamp(length(VERTEX.xz) / 0.6, 0.0, 1.0);
	float w = hang * hang * outer;
	float phase = TIME * (wind_speed + speed_factor * 3.0) + VERTEX.y * 2.0 + VERTEX.x * 1.5;
	float amp = wind_strength * (1.0 + speed_factor * 1.8);
	VERTEX.z += sin(phase) * amp * w;
	VERTEX.x += sin(phase * 1.37 + 0.9) * amp * 0.6 * w;
	VERTEX.y += sin(phase * 0.7) * amp * 0.25 * w;
}

void fragment() {
	vec4 c = texture(albedo_tex, UV) * tint;
	ALBEDO = c.rgb;
	ROUGHNESS = 0.85;
}
