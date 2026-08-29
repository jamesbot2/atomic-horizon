// Soft cloud-cell fragment — tint mixes dark smoke to hot interior glow.
uniform sampler2D uTex;
uniform float uGlobalAlpha;

varying float vAlpha;
varying float vTint;
varying float vSeed;

void main() {
  vec4 tex = texture2D(uTex, gl_PointCoord);
  vec3 smoke = vec3(0.085, 0.058, 0.042);
  vec3 warm = vec3(1.0, 0.55, 0.18);
  vec3 hot = vec3(1.05, 0.85, 0.5);
  vec3 col = mix(smoke, warm, clamp(vTint, 0.0, 1.0));
  col = mix(col, hot, clamp(vTint - 0.55, 0.0, 1.0) * 2.2);
  col *= 0.85 + vSeed * 0.45;
  float a = tex.a * vAlpha * uGlobalAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}
