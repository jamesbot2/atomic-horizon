// Instanced city building — dark silhouette lit by the fictional detonation glow.
varying vec3 vWorld;
varying vec3 vNormal;

void main() {
  #include <begin_vertex>
  vec4 wp = instanceMatrix * vec4(transformed, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(instanceMatrix) * normal);
  #include <project_vertex>
}
