// Shockwave ring / refraction dome — fresnel or ring-edge fade.
uniform float uMode; // 0 = ground ring, 1 = dome

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDir;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vUv = uv;
  vNormalW = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
