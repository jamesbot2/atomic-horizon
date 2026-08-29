// Ground fragment.
uniform vec3 uGlowPos;
uniform float uGlow;
uniform float uScorch;
uniform vec3 uFogColor;
uniform float uDust;

varying vec3 vWorld;

void main() {
  vec3 base = vec3(0.014, 0.017, 0.019);

  // faint grid lines
  vec2 g0 = abs(fract(vWorld.xz * 0.25) - 0.5) / fwidth(vWorld.xz * 0.25);
  float line0 = 1.0 - min(min(g0.x, g0.y), 1.0);
  vec2 g1 = abs(fract(vWorld.xz * 0.0625) - 0.5) / fwidth(vWorld.xz * 0.0625);
  float line1 = 1.0 - min(min(g1.x, g1.y), 1.0);
  float grid = line0 * 0.035 + line1 * 0.05;

  float d = distance(vWorld.xz, uGlowPos.xz);
  float glow = uGlow * exp(-d * 0.05);
  float scorch = uScorch * exp(-d * 0.12);

  vec3 col = base + vec3(0.95, 0.42, 0.11) * glow * 0.5 + vec3(0.0, 0.055, 0.035) * grid;
  col = mix(col, vec3(0.011, 0.009, 0.007), clamp(scorch * 0.85, 0.0, 1.0));

  float distF = distance(vWorld.xz, cameraPosition.xz);
  float fog = 1.0 - exp(-distF * (0.008 + uDust * 0.016) * distF * 0.5);
  col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
