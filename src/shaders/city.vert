// Instanced city building — dark silhouette lit by the fictional detonation glow.
// Works both as InstancedMesh and as a plain Mesh (hero towers).
varying vec3 vWorld;
varying vec3 vNormal;

void main() {
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    vec4 wp = instanceMatrix * vec4(transformed, 1.0);
    vNormal = normalize(mat3(instanceMatrix) * normal);
  #else
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    vNormal = normalize(normalMatrix * normal);
  #endif
  vWorld = wp.xyz;
  #include <project_vertex>
}
