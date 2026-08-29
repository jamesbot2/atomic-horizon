import * as THREE from 'three'
import { glowLevel, clamp01 } from '../core/Curves'
import { fbm2 } from '../core/Noise'
import type { TimeOfDayController } from './TimeOfDayController'

const GLOW_POS = new THREE.Vector3(0, 1.5, 0)

export interface TerrainTextures {
  albedo: THREE.Texture
  normal: THREE.Texture
  roughness: THREE.Texture
  asphalt: THREE.Texture
}

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const FRAG = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform sampler2D uNormalMap;
  uniform sampler2D uRoughness;
  uniform float uUseMaps;

  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uAmbientColor;
  uniform float uAmbientIntensity;

  uniform vec3 uGlowPos;
  uniform float uGlow;
  uniform float uScorch;
  uniform vec3 uFogColor;
  uniform float uDust;

  varying vec3 vWorld;
  varying vec2 vUv;

  void main() {
    vec3 baseCol = vec3(0.016, 0.019, 0.02);

    if (uUseMaps > 0.5) {
      vec3 albedo = texture2D(uAlbedo, vUv).rgb;
      albedo *= 0.16; // keep the terrain dark and cinematic
      baseCol = albedo;
    }

    // normal from map (flat plane -> tangent space approximates world)
    vec3 N = vec3(0.0, 1.0, 0.0);
    if (uUseMaps > 0.5) {
      vec3 n = texture2D(uNormalMap, vUv).rgb * 2.0 - 1.0;
      N = normalize(vec3(n.x, n.z, n.y));
    }

    // sun diffuse + hemisphere ambient
    float ndl = max(dot(N, normalize(uSunDir)), 0.0);
    vec3 lit = baseCol * (uAmbientColor * uAmbientIntensity * 2.4);
    lit += baseCol * uSunColor * uSunIntensity * ndl * 0.5;

    // fictional detonation glow + scorch
    float d = distance(vWorld.xz, uGlowPos.xz);
    float glow = uGlow * exp(-d * 0.05);
    float scorch = uScorch * exp(-d * 0.12);
    vec3 col = lit + vec3(0.95, 0.42, 0.11) * glow * 0.55;
    col = mix(col, vec3(0.012, 0.01, 0.008), clamp(scorch * 0.85, 0.0, 1.0));

    // faint grid (kept very subtle)
    vec2 g0 = abs(fract(vWorld.xz * 0.25) - 0.5) / fwidth(vWorld.xz * 0.25);
    float line0 = 1.0 - min(min(g0.x, g0.y), 1.0);
    col += vec3(0.0, 0.05, 0.032) * line0 * 0.03 * (1.0 - glow);

    float distF = distance(vWorld.xz, cameraPosition.xz);
    float fog = 1.0 - exp(-distF * (0.008 + uDust * 0.016) * distF * 0.5);
    col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`

/**
 * Terrain: displaced plane with PBR maps (ambientCG CC0) + a smaller
 * asphalt pad under ground zero. Sun lighting, explosion glow/scorch and
 * fog are computed in the shader so both TOD and detonation influence
 * the ground in one pass.
 */
export class Ground {
  readonly mesh: THREE.Mesh
  readonly pad: THREE.Mesh
  private material: THREE.ShaderMaterial
  private padMaterial: THREE.ShaderMaterial

  constructor(textures: TerrainTextures | null) {
    const geo = new THREE.PlaneGeometry(600, 600, 110, 110)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = fbm2(x * 0.018, z * 0.018, 3) * 1.6 + fbm2(x * 0.09, z * 0.09, 2) * 0.28
      pos.setY(i, h)
    }
    geo.computeVertexNormals()

    this.material = this.makeMaterial(textures, 60)
    this.mesh = new THREE.Mesh(geo, this.material)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true

    // asphalt pad under ground zero
    const padGeo = new THREE.PlaneGeometry(46, 46, 1, 1)
    padGeo.rotateX(-Math.PI / 2)
    this.padMaterial = this.makeMaterial(textures, 26, true)
    this.pad = new THREE.Mesh(padGeo, this.padMaterial)
    this.pad.position.y = 0.04
    this.pad.frustumCulled = false
    this.pad.receiveShadow = true
  }

  private makeMaterial(textures: TerrainTextures | null, repeat: number, asphalt = false): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uAlbedo: { value: textures ? (asphalt ? textures.asphalt : textures.albedo) : null },
        uNormalMap: { value: textures && !asphalt ? textures.normal : null },
        uRoughness: { value: textures && !asphalt ? textures.roughness : null },
        uUseMaps: { value: textures ? 1 : 0 },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(0xffffff) },
        uSunIntensity: { value: 0 },
        uAmbientColor: { value: new THREE.Color(0x0a1420) },
        uAmbientIntensity: { value: 0.1 },
        uGlowPos: { value: GLOW_POS },
        uGlow: { value: 0 },
        uScorch: { value: 0 },
        uFogColor: { value: new THREE.Color(0x04060a) },
        uDust: { value: 0 },
      },
    })
    if (textures) {
      const t = asphalt ? textures.asphalt : textures.albedo
      t.repeat.set(repeat, repeat)
      if (!asphalt) {
        textures.normal.repeat.set(repeat, repeat)
        textures.roughness.repeat.set(repeat, repeat)
      }
    }
    return m
  }

  update(
    t: number,
    fogColor: THREE.Color,
    dust: number,
    tod: TimeOfDayController,
    sunDir: THREE.Vector3,
  ): void {
    for (const m of [this.material, this.padMaterial]) {
      const u = m.uniforms
      u.uGlow.value = glowLevel(t)
      u.uScorch.value = clamp01(glowLevel(t) * 0.9)
      u.uFogColor.value.copy(fogColor)
      u.uDust.value = dust
      u.uSunDir.value.copy(sunDir)
      u.uSunColor.value.copy(tod.sunColor)
      u.uSunIntensity.value = tod.sunIntensity
      u.uAmbientColor.value.copy(tod.skyHorizon).lerp(tod.skyZenith, 0.4)
      u.uAmbientIntensity.value = 0.06 + tod.daylightFactor * 0.12 + (tod.sunriseFactor + tod.sunsetFactor) * 0.05
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.pad.geometry.dispose()
    this.material.dispose()
    this.padMaterial.dispose()
  }
}
