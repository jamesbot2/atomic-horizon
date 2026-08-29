// Turbulent fireball core — white-hot centre to dark smoke edge.
uniform float uIntensity;

varying float vN;
varying vec3 vPos;
varying vec3 vNormal;

void main() {
  float edge = length(vPos);
  vec3 hot = vec3(1.0, 0.98, 0.92);
  vec3 mid = vec3(1.0, 0.72, 0.28);
  vec3 deep = vec3(0.95, 0.38, 0.08);
  vec3 smoke = vec3(0.16, 0.05, 0.02);

  vec3 col = mix(hot, mid, smoothstep(0.35, 0.8, edge + (vN - 0.5) * 0.5));
  col = mix(col, deep, smoothstep(0.75, 1.05, edge + (vN - 0.5) * 0.4));
  col = mix(col, smoke, smoothstep(1.0, 1.28, edge));

  float fres = pow(1.0 - abs(dot(normalize(vPos), vNormal)), 1.5);
  col += deep * fres * 0.65;

  gl_FragColor = vec4(col * uIntensity, 1.0);
}
