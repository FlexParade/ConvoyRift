shader_type spatial;
render_mode cull_disabled, depth_draw_opaque;

// Stealth-bush foliage: gentle wind sway plus walk-through rustling when a unit
// moves through the bush. Driven by MapBuilder.rustle_at().

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 tint : source_color = vec4(1.0);
uniform float wind_strength = 0.12;
uniform float wind_speed = 1.7;
uniform vec3 rustle_point = vec3(0.0);
uniform float rustle_strength = 0.0;
uniform float rustle_radius = 3.0;
uniform float bush_height = 1.4;

varying float v_height;

void vertex() {
	float h = clamp(VERTEX.y / max(bush_height, 0.01), 0.0, 1.0);
	v_height = h;
	vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float phase = TIME * wind_speed + world.x * 0.35 + world.z * 0.27;
	float sway = sin(phase) * 0.7 + sin(phase * 2.3 + 1.7) * 0.3;
	vec3 offset = vec3(sway, 0.0, cos(phase * 0.8) * 0.5) * wind_strength * h * h;

	float d = distance(world.xz, rustle_point.xz);
	float near = 1.0 - smoothstep(0.0, rustle_radius, d);
	vec2 away = world.xz - rustle_point.xz;
	if (length(away) > 0.001) {
		away = normalize(away);
	}
	float shake = sin(TIME * 14.0 + world.x * 3.0) * 0.5 + 0.5;
	offset.xz += away * near * rustle_strength * (0.25 + 0.35 * shake) * h;
	VERTEX += offset;
}

void fragment() {
	vec4 c = texture(albedo_tex, UV) * tint;
	ALBEDO = c.rgb * mix(0.82, 1.05, v_height);
	ROUGHNESS = 0.9;
	if (c.a < 0.35) {
		discard;
	}
}
