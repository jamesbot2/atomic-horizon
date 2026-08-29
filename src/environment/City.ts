import * as THREE from 'three'
import cityVert from '../shaders/city.vert?raw'
import cityFrag from '../shaders/city.frag?raw'
import { glowLevel } from '../core/Curves'
import { mulberry32 } from '../core/Noise'
import type { TimeOfDayController } from './TimeOfDayController'

const GLOW_POS = new THREE.Vector3(0, 1.5, 0)

interface RowSpec {
  z: number
  xMin: number
  xMax: number
  hMin: number
  hMax: number
  count: number
  seed: number
  towers: number[]
}

/**
 * Hybrid city: GLB hero-building archetypes (with emissive windows driven
 * by time of day) up front + seeded instanced background massing with the
 * explosion-glow silhouette shader.
 */
export class City {
  readonly group = new THREE.Group()
  private glowMaterial: THREE.ShaderMaterial
  private heroMats: THREE.MeshStandardMaterial[] = []

  constructor(
    heroModel: THREE.Object3D | null,
    windowAlbedo: THREE.Texture | null,
    windowEmissive: THREE.Texture | null,
  ) {
    // ---- background massing (instanced, explosion-glow shader) ----
    const rows: RowSpec[] = [
      { z: -70, xMin: -78, xMax: 78, hMin: 6, hMax: 26, count: 120, seed: 1001, towers: [-16, 2, 18, 30] },
      { z: -46, xMin: -64, xMax: 64, hMin: 4, hMax: 14, count: 90, seed: 2002, towers: [-20, 14] },
      { z: -24, xMin: -48, xMax: 48, hMin: 3, hMax: 9, count: 40, seed: 3003, towers: [] },
    ]
    const total = rows.reduce((s, r) => s + r.count, 0)
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const mat = new THREE.ShaderMaterial({
      vertexShader: cityVert,
      fragmentShader: cityFrag,
      uniforms: {
        uGlowPos: { value: GLOW_POS },
        uGlow: { value: 0 },
        uFogColor: { value: new THREE.Color(0x04060a) },
        uFogDensity: { value: 0.008 },
        uDust: { value: 0 },
      },
    })
    const mesh = new THREE.InstancedMesh(geo, mat, total)
    mesh.frustumCulled = false
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    let idx = 0
    for (const row of rows) {
      const rnd = mulberry32(row.seed)
      for (let i = 0; i < row.count; i++) {
        const x = row.xMin + rnd() * (row.xMax - row.xMin)
        let h = row.hMin + rnd() * (row.hMax - row.hMin)
        for (const tx of row.towers) {
          const d = Math.abs(x - tx)
          if (d < 10) h = Math.max(h, row.hMax * (1 - d / 14))
        }
        p.set(x, h / 2, row.z + (rnd() - 0.5) * 1.4)
        s.set(2 + rnd() * 3.2, h, 2 + rnd() * 3.2)
        m4.compose(p, q, s)
        mesh.setMatrixAt(idx++, m4)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    this.group.add(mesh)
    this.glowMaterial = mat

    // ---- hero building archetypes (GLB) ----
    if (heroModel) {
      const placements: Array<{ name: string; x: number; z: number; s: number; ry: number }> = [
        { name: 'heroA', x: -16, z: -70, s: 1.15, ry: 0.2 },
        { name: 'heroB', x: 2, z: -70, s: 1.0, ry: -0.1 },
        { name: 'heroC', x: 18, z: -70, s: 1.2, ry: 0 },
        { name: 'heroD', x: 30, z: -70, s: 0.95, ry: 0.35 },
        { name: 'heroC', x: -33, z: -70, s: 0.85, ry: 0.5 },
        { name: 'heroA', x: 38, z: -70, s: 0.75, ry: -0.3 },
      ]
      for (const pl of placements) {
        const src = heroModel.getObjectByName(pl.name)
        if (!src) continue
        const inst = src.clone(true)
        inst.position.set(pl.x, 0, pl.z)
        inst.rotation.y = pl.ry
        inst.scale.setScalar(pl.s)
        inst.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true
            o.receiveShadow = true
            if (windowAlbedo && windowEmissive && o.material instanceof THREE.MeshStandardMaterial && o.material.name === 'Facade') {
              // clone so each building can have independent emissive intensity
              const nm = o.material.clone()
              nm.map = windowAlbedo
              nm.emissiveMap = windowEmissive
              nm.emissive = new THREE.Color(0xffc890)
              nm.emissiveIntensity = 0
              nm.roughness = 0.88
              nm.metalness = 0.04
              o.material = nm
              this.heroMats.push(nm)
            }
          }
        })
        this.group.add(inst)
      }
    }
  }

  get heroMaterialCount(): number {
    return this.heroMats.length
  }

  update(t: number, fogColor: THREE.Color, dust: number, tod: TimeOfDayController): void {
    const u = this.glowMaterial.uniforms
    u.uGlow.value = glowLevel(t)
    u.uFogColor.value.copy(fogColor)
    u.uFogDensity.value = 0.008
    u.uDust.value = dust

    // windows: dark at day, warm at night, plus detonation glow boost
    const winGlow = tod.nightFactor * 1.9 + tod.sunriseFactor * 0.7 + tod.sunsetFactor * 0.9 + glowLevel(t) * 0.5
    for (const m of this.heroMats) {
      m.emissiveIntensity = winGlow
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) o.geometry.dispose()
      const mats = o instanceof THREE.Mesh ? (Array.isArray(o.material) ? o.material : [o.material]) : []
      for (const m of mats) m.dispose()
    })
  }
}
