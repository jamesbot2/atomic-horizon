// Soft cloud-cell point sprite (shared by smoke / glow / ember layers).
uniform float uPixelRatio;
uniform float uScale;
uniform float uViewScale;

attribute float aSize;
attribute float aAlpha;
attribute float aTint;
attribute float aSeed;

varying float vAlpha;
varying float vTint;
varying float vSeed;

void main() {
  vAlpha = aAlpha;
  vTint = aTint;
  vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale * uViewScale * uPixelRatio * (260.0 / max(0.5, -mv.z));
  gl_PointSize = min(gl_PointSize, 400.0);
  gl_Position = projectionMatrix * mv;
}
