// Soft cloud-cell fragment — tint mixes dark smoke to hot interior glow.
// vRot rotates the sampled puff so identical cells never repeat visibly.
uniform sampler2D uTex;
uniform float uGlobalAlpha;
uniform float uDarken;

varying float vAlpha;
varying float vTint;
varying float vSeed;
varying float vRot;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float c = cos(vRot);
  float s = sin(vRot);
  uv = mat2(c, -s, s, c) * uv + 0.5;

  vec4 tex = texture2D(uTex, uv);
  vec3 smoke = vec3(0.075, 0.05, 0.037);
  vec3 warm = vec3(1.0, 0.55, 0.18);
  vec3 hot = vec3(1.05, 0.85, 0.5);
  vec3 col = mix(smoke, warm, clamp(vTint, 0.0, 1.0));
  col = mix(col, hot, clamp(vTint - 0.55, 0.0, 1.0) * 2.2);
  col *= 0.8 + vSeed * 0.5;
  // darken toward near-black smoke (outer layers darken over time)
  col = mix(col, vec3(0.045, 0.034, 0.028), uDarken * (1.0 - vTint * 0.75));

  float a = pow(tex.a, 1.45) * vAlpha * uGlobalAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}
