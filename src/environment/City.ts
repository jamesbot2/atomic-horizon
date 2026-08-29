import * as THREE from 'three'
import cityVert from '../shaders/city.vert?raw'
import cityFrag from '../shaders/city.frag?raw'
import { glowLevel } from '../core/Curves'
import { mulberry32 } from '../core/Noise'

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
 * Procedural distant city — instanced dark boxes with heights and clusters
 * from a seeded RNG, plus a few detailed hero towers (stepped stacks and
 * antenna spires) that shape the skyline. Lit from behind by the fictional
 * detonation glow.
 */
export class City {
  readonly group = new THREE.Group()
  private material: THREE.ShaderMaterial

  constructor() {
    const rows: RowSpec[] = [
      { z: -70, xMin: -78, xMax: 78, hMin: 6, hMax: 30, count: 130, seed: 1001, towers: [-8, 6, 22] },
      { z: -46, xMin: -64, xMax: 64, hMin: 4, hMax: 16, count: 90, seed: 2002, towers: [-20, 14] },
      { z: -24, xMin: -48, xMax: 48, hMin: 3, hMax: 10, count: 40, seed: 3003, towers: [] },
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

    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    let idx = 0

    for (const row of rows) {
      const rnd = mulberry32(row.seed)
      for (let i = 0; i < row.count; i++) {
        const x = row.xMin + rnd() * (row.xMax - row.xMin)
        // cluster toward tower anchors
        let h = row.hMin + rnd() * (row.hMax - row.hMin)
        for (const tx of row.towers) {
          const d = Math.abs(x - tx)
          if (d < 10) h = Math.max(h, row.hMax * (1 - d / 14))
        }
        const w = 2 + rnd() * 3.2
        const d = 2 + rnd() * 3.2
        p.set(x, h / 2, row.z + (rnd() - 0.5) * 1.4)
        s.set(w, h, d)
        m.compose(p, q, s)
        mesh.setMatrixAt(idx++, m)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    this.group.add(mesh)
    this.material = mat
    this.buildHeroTowers(mat)
  }

  /** A few landmark towers so the skyline is not pure boxes. */
  private buildHeroTowers(mat: THREE.ShaderMaterial): void {
    const specs: Array<{ x: number; z: number; steps: number[] }> = [
      { x: -16, z: -70, steps: [7, 5.4, 4.1, 2.8] }, // stepped monolith
      { x: 2, z: -70, steps: [8, 6.5] }, // twin block
      { x: 18, z: -70, steps: [6.5, 5.2, 3.6] },
      { x: -32, z: -70, steps: [5.5, 4.2] },
      { x: 30, z: -70, steps: [5.8, 4.6, 3.2] },
    ]
    for (const spec of specs) {
      let y = 0
      for (let i = 0; i < spec.steps.length; i++) {
        const h = spec.steps[i]
        const w = 3.2 - i * 0.5
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat)
        box.position.set(spec.x, y + h / 2, spec.z)
        this.group.add(box)
        y += h
      }
      // antenna spire
      const spire = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.6, 0.16), mat)
      spire.position.set(spec.x, y + 2.3, spec.z)
      this.group.add(spire)
      // roof cap
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, 1.6), mat)
      cap.position.set(spec.x, y + 0.18, spec.z)
      this.group.add(cap)
    }
  }

  update(t: number, fogColor: THREE.Color, dust: number): void {
    const u = this.material.uniforms
    u.uGlow.value = glowLevel(t)
    u.uFogColor.value.copy(fogColor)
    u.uFogDensity.value = 0.008
    u.uDust.value = dust
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) o.geometry.dispose()
    })
    this.material.dispose()
  }
}
