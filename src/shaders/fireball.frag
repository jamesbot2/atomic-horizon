// Turbulent fireball core — white-hot centre to dark smoke edge.
uniform float uIntensity;
uniform float uAge;
uniform float uSmokeMix;

varying float vN;
varying vec3 vPos;
varying vec3 vNormal;

void main() {
  float edge = length(vPos);
  vec3 white = vec3(1.0, 1.0, 1.0);
  vec3 hot = vec3(1.0, 0.98, 0.92);
  vec3 mid = vec3(1.0, 0.72, 0.28);
  vec3 deep = vec3(0.95, 0.38, 0.08);
  vec3 smoke = vec3(0.14, 0.05, 0.02);

  // age shifts the whole ramp: young = pure white, older = orange
  vec3 hotC = mix(hot, vec3(1.0, 0.86, 0.55), uAge * 0.8);
  vec3 midC = mix(mid, vec3(0.95, 0.55, 0.16), uAge * 0.7);

  vec3 col = mix(hotC, midC, smoothstep(0.35, 0.8, edge + (vN - 0.5) * 0.5));
  col = mix(col, deep, smoothstep(0.75, 1.05, edge + (vN - 0.5) * 0.4));
  col = mix(col, smoke, smoothstep(1.0, 1.28, edge));

  float fres = pow(1.0 - abs(dot(normalize(vPos), vNormal)), 1.5);
  col += deep * fres * 0.65;

  // dissolve into dark smoke late in the fireball life
  col = mix(col, smoke * 0.9, uSmokeMix);
  float glow = 1.0 - uSmokeMix * 0.75;

  gl_FragColor = vec4(col * uIntensity * glow, 1.0);
}
