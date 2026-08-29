// Shockwave fragment.
uniform vec3 uColor;
uniform float uOpacity;
uniform float uMode;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDir;

void main() {
  float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.0);
  float ring = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
  float a = mix(ring, fres, uMode) * uOpacity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
