// City building fragment — glow side-lighting + dust haze fade.
uniform vec3 uGlowPos;
uniform float uGlow;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uDust;

varying vec3 vWorld;
varying vec3 vNormal;

void main() {
  vec3 base = vec3(0.018, 0.021, 0.026);

  float d = distance(vWorld.xz, uGlowPos.xz);
  vec3 toGlow = normalize(uGlowPos - vWorld + vec3(0.0, 0.7, 0.0));
  float facing = clamp(dot(normalize(vNormal), toGlow), 0.0, 1.0);
  float glow = uGlow * exp(-d * 0.026) * (0.25 + 0.75 * facing);

  vec3 col = base + vec3(1.0, 0.45, 0.12) * glow;

  float distF = distance(vWorld.xz, cameraPosition.xz);
  // proper FogExp2 form: 1 - exp(-(density * dist)^2)
  float dens = uFogDensity + uDust * 0.02;
  float fogFactor = 1.0 - exp(-(dens * distF) * (dens * distF));
  fogFactor = clamp(fogFactor, 0.0, 1.0);
  col = mix(col, uFogColor, fogFactor);

  gl_FragColor = vec4(col, 1.0);
}
