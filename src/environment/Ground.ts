import * as THREE from 'three'
import groundVert from '../shaders/ground.vert?raw'
import groundFrag from '../shaders/ground.frag?raw'
import { glowLevel, clamp01 } from '../core/Curves'
import { fbm2 } from '../core/Noise'

const GLOW_POS = new THREE.Vector3(0, 1.5, 0)

/**
 * Large dark ground plane with subtle procedural height variation, faint
 * grid, fictional glow and scorch.
 */
export class Ground {
  readonly mesh: THREE.Mesh
  private material: THREE.ShaderMaterial

  constructor() {
    const geo = new THREE.PlaneGeometry(600, 600, 110, 110)
    geo.rotateX(-Math.PI / 2)

    // subtle rolling terrain (kept dark so it never distracts)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = fbm2(x * 0.018, z * 0.018, 3) * 1.6 + fbm2(x * 0.09, z * 0.09, 2) * 0.28
      pos.setY(i, h)
    }
    geo.computeVertexNormals()

    this.material = new THREE.ShaderMaterial({
      vertexShader: groundVert,
      fragmentShader: groundFrag,
      uniforms: {
        uGlowPos: { value: GLOW_POS },
        uGlow: { value: 0 },
        uScorch: { value: 0 },
        uFogColor: { value: new THREE.Color(0x04060a) },
        uDust: { value: 0 },
      },
    })
    this.mesh = new THREE.Mesh(geo, this.material)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = false
  }

  update(t: number, fogColor: THREE.Color, dust: number): void {
    const u = this.material.uniforms
    u.uGlow.value = glowLevel(t)
    u.uScorch.value = clamp01(glowLevel(t) * 0.9)
    u.uFogColor.value.copy(fogColor)
    u.uDust.value = dust
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
