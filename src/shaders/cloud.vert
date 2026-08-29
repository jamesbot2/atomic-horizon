// Soft cloud-cell point sprite (shared by smoke / glow / ember layers).
uniform float uPixelRatio;
uniform float uScale;
uniform float uViewScale;

attribute float aSize;
attribute float aAlpha;
attribute float aTint;
attribute float aSeed;
attribute float aRot;

varying float vAlpha;
varying float vTint;
varying float vSeed;
varying float vRot;

void main() {
  vAlpha = aAlpha;
  vTint = aTint;
  vSeed = aSeed;
  vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // world-accurate sizing: ~(height/2)/tan(fov/2) == 830 for fov 55
  gl_PointSize = aSize * uScale * uViewScale * uPixelRatio * (830.0 / max(0.5, -mv.z));
  gl_PointSize = min(gl_PointSize, 900.0);
  gl_Position = projectionMatrix * mv;
}
