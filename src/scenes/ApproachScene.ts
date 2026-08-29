import * as THREE from 'three'
import { C, easeIn, smooth } from '../core/Curves'
import { fbm1 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from '../explosion/Particles'

/**
 * Fictional high-altitude delivery platform + generic cinematic payload.
 * NOT a real aircraft or weapon: an original multi-part silhouette with
 * wings, engines, tail, canopy, antenna and panel variation — external
 * detail only, for cinematic framing.
 */
export class ApproachScene {
  readonly group = new THREE.Group()
  readonly streaks: Particles

  payloadPos = new THREE.Vector3()
  payloadVisible = true

  private platform!: THREE.Group
  private payload!: THREE.Group
  private navLights!: THREE.Sprite[]
  private navMats!: THREE.SpriteMaterial[]
  private modelLights: Array<{ mat: THREE.MeshStandardMaterial; base: number }> = []

  private readonly P0 = new THREE.Vector3(38, 20, 30)
  private readonly P1 = new THREE.Vector3(-6, 19, 22)
  private readonly P2 = new THREE.Vector3(-60, 18, 8)

  private spawnAccum = 0

  constructor(textures: GeneratedTextures, aircraftModel: THREE.Object3D | null, payloadModel: THREE.Object3D | null) {
    this.platform = this.setupPlatform(textures, aircraftModel)
    this.payload = this.setupPayload(payloadModel)
    this.payload.visible = false

    this.streaks = new Particles(240, textures, { blending: THREE.AdditiveBlending })
    this.streaks.setGlobalAlpha(0.6)

    this.group.add(this.platform, this.payload, this.streaks.points)
  }

  /** Applies the procedural panel normal map to the aircraft materials. */
  applyPanelTexture(tex: THREE.Texture | null): void {
    if (!tex) return
    this.platform.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        const n = o.material.name
        if (n === 'Paint' || n === 'Panels' || n === 'DarkTrim') {
          const mm = o.material
          mm.bumpMap = tex
          mm.bumpScale = n === 'Panels' ? 0.8 : 0.5
        }
      }
    })
  }

  /** GLB hero model with a primitive fallback (also used when loading fails). */
  private setupPlatform(textures: GeneratedTextures, model: THREE.Object3D | null): THREE.Group {
    const g = new THREE.Group()
    if (model) {
      const m = normalizeAircraft(model.clone(true))
      g.add(m)
      this.modelLights = collectNamedLights(m)
      this.navLights = []
      this.navMats = []
      void textures
      return g
    }
    return this.buildPlatformFallback(textures)
  }

  private setupPayload(model: THREE.Object3D | null): THREE.Group {
    const g = new THREE.Group()
    if (model) {
      const m = model.clone(true)
      m.rotation.z = Math.PI // nose points down while falling
      m.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true
          o.receiveShadow = true
        }
      })
      g.add(m)
      return g
    }
    return this.buildPayloadFallback()
  }

  /* ---------------- geometry builders (fallback path) ---------------- */

  private buildPlatformFallback(textures: GeneratedTextures): THREE.Group {
    const g = new THREE.Group()
    const skin = new THREE.MeshBasicMaterial({ color: 0x0b0e12 })
    const panel = new THREE.MeshBasicMaterial({ color: 0x12161c })
    const dark = new THREE.MeshBasicMaterial({ color: 0x080a0d })
    const glass = new THREE.MeshBasicMaterial({ color: 0x101c26 })

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.rotation.set(rx, ry, rz)
      g.add(m)
    }

    // swept wing (tapered extruded planform, centered on the fuselage)
    const wingShape = this.sweptWingShape(8.6, 1.7, 4.4, 0.9)
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.16, bevelEnabled: false })
    wingGeo.translate(-4.3, 0, -0.08)
    add(wingGeo, skin, 0, 0.42, 0, 0.03, 0, 0)
    // right/left engine nacelles under wings
    for (const side of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.34, 0.36, 2.4, 12), panel, side * 2.7, -0.62, 0.35, 0, 0, Math.PI / 2)
      add(new THREE.TorusGeometry(0.34, 0.06, 8, 20), dark, side * 2.7, -0.62, -0.88, 0, 0, 0)
      add(new THREE.ConeGeometry(0.16, 0.5, 10), dark, side * 2.7, -0.62, 1.55, 0, 0, -Math.PI / 2)
    }

    // fuselage: tapered nose -> mid barrel -> rear taper
    add(new THREE.ConeGeometry(0.55, 2.6, 14), panel, 0, 0.4, 4.2, 0, 0, -Math.PI / 2)
    add(new THREE.CylinderGeometry(0.56, 0.62, 4.4, 14), skin, 0, 0.4, 1.4, 0, 0, Math.PI / 2)
    add(new THREE.CylinderGeometry(0.62, 0.62, 3.6, 14), panel, 0, 0.4, -2.4, 0, 0, Math.PI / 2)
    add(new THREE.CylinderGeometry(0.62, 0.3, 2.8, 14), skin, 0, 0.4, -5.4, 0, 0, Math.PI / 2)
    // tail cone
    add(new THREE.ConeGeometry(0.3, 0.9, 12), dark, 0, 0.4, -7.1, 0, 0, Math.PI / 2)

    // cockpit canopy + spine fairing
    add(new THREE.BoxGeometry(0.7, 0.5, 1.7), glass, 0, 1.0, 2.6)
    add(new THREE.BoxGeometry(0.5, 0.24, 5.2), skin, 0, 0.95, -0.2)

    // vertical tail + horizontal stabilizers
    const finShape = new THREE.Shape()
    finShape.moveTo(0, 0)
    finShape.lineTo(0.5, 1.7)
    finShape.lineTo(0.35, 1.75)
    finShape.lineTo(0.12, 0.9)
    finShape.lineTo(0, 0.85)
    finShape.closePath()
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.1, bevelEnabled: false })
    finGeo.translate(0, 0, -0.05)
    add(finGeo, skin, 0, 0.35, -6.2)
    for (const side of [-1, 1]) {
      const stab = this.sweptWingShape(2.3, 0.55, 1.1, 0.4)
      const stabGeo = new THREE.ExtrudeGeometry(stab, { depth: 0.09, bevelEnabled: false })
      stabGeo.translate(0, 0, -0.045)
      add(stabGeo, panel, side * 1.35, 0.55, -6.4, 0, 0, side === 1 ? Math.PI : 0)
    }

    // antenna + sensor bumps
    add(new THREE.BoxGeometry(0.05, 0.05, 0.8), dark, 0, 1.35, -4.6)
    add(new THREE.BoxGeometry(0.24, 0.12, 0.6), panel, 0, -0.75, -0.6)

    // nav lights
    this.navLights = []
    this.navMats = []
    const lightSpecs: Array<[number, number, number, number]> = [
      [4.5, 0.4, 0, 0xff5040],
      [-4.5, 0.4, 0, 0x40ff70],
      [0, 1.85, 0, 0xffb040],
    ]
    for (const [x, y, z, color] of lightSpecs) {
      const mat = new THREE.SpriteMaterial({
        map: textures.glow,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const s = new THREE.Sprite(mat)
      s.position.set(x, y, z)
      s.scale.setScalar(0.5)
      g.add(s)
      this.navLights.push(s)
      this.navMats.push(mat)
    }

    return g
  }

  /** Original swept-wing planform used for wings and stabilizers. */
  private sweptWingShape(span: number, rootChord: number, tipChord: number, sweep: number): THREE.Shape {
    const s = new THREE.Shape()
    s.moveTo(0, 0)
    s.lineTo(span * 0.28, sweep)
    s.lineTo(span, sweep + tipChord * 0.5)
    s.lineTo(span, sweep - tipChord * 0.5)
    s.lineTo(span * 0.28, sweep - rootChord)
    s.lineTo(0, -rootChord)
    s.closePath()
    return s
  }

  private buildPayloadFallback(): THREE.Group {
    const g = new THREE.Group()
    const skin = new THREE.MeshBasicMaterial({ color: 0x161a20 })
    const panel = new THREE.MeshBasicMaterial({ color: 0x1e242c })
    const dark = new THREE.MeshBasicMaterial({ color: 0x0c0f13 })

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.rotation.set(rx, ry, rz)
      g.add(m)
    }

    // body: nose -> cylinder -> aft flare, with seam rings
    add(new THREE.ConeGeometry(0.28, 0.55, 12), skin, 0, 0.32, 0)
    add(new THREE.CylinderGeometry(0.28, 0.28, 1.15, 12), panel, 0, -0.42, 0)
    add(new THREE.CylinderGeometry(0.28, 0.24, 0.5, 12), skin, 0, -1.2, 0)
    add(new THREE.ConeGeometry(0.24, 0.45, 12), dark, 0, -1.66, 0, 0, 0, Math.PI)
    add(new THREE.TorusGeometry(0.28, 0.025, 6, 16), dark, 0, -0.98, 0, 0, 0, Math.PI / 2)
    add(new THREE.TorusGeometry(0.275, 0.02, 6, 16), dark, 0, 0.05, 0, 0, 0, Math.PI / 2)

    // four swept fins + rear ring
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2
      const shape = new THREE.Shape()
      shape.moveTo(0, 0)
      shape.lineTo(0.62, 0.1)
      shape.lineTo(0.62, -0.5)
      shape.lineTo(0, -0.52)
      shape.closePath()
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false })
      geo.translate(0, 0, -0.017)
      const fin = new THREE.Mesh(geo, panel)
      fin.position.set(Math.cos(ang) * 0.2, -1.28, Math.sin(ang) * 0.2)
      fin.rotation.y = -ang
      g.add(fin)
    }
    add(new THREE.TorusGeometry(0.2, 0.05, 8, 16), dark, 0, -1.48, 0, 0, 0, Math.PI / 2)

    // attachment lug + wear panel
    add(new THREE.BoxGeometry(0.1, 0.08, 0.3), dark, 0, 0.5, 0)
    add(new THREE.BoxGeometry(0.34, 0.02, 0.9), dark, 0, -0.6, 0)

    return g
  }

  /* ---------------- lifecycle ---------------- */

  get pointsCount(): number {
    return this.streaks.count
  }

  update(dt: number, t: number): void {
    // platform path: approach -> release -> exit
    if (t < C.RELEASE) {
      const u = t / C.RELEASE
      this.platform.position.lerpVectors(this.P0, this.P1, smooth(u))
    } else if (t < C.DESCENT) {
      const u = (t - C.RELEASE) / (C.DESCENT - C.RELEASE)
      this.platform.position.lerpVectors(this.P1, this.P2, smooth(u))
    }
    this.platform.position.y += Math.sin(t * 0.7) * 0.25
    this.platform.visible = t < C.DESCENT + 2
    if (this.navMats.length > 0) {
      for (const m of this.navMats) m.opacity = 0.5 + 0.5 * Math.sin(t * 3.1 + m.color.getHex())
    }
    // GLB emissive nav lights blink via material emissiveIntensity
    for (let i = 0; i < this.modelLights.length; i++) {
      const l = this.modelLights[i]
      l.mat.emissiveIntensity = l.base * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * (3.1 + i * 0.7))))
    }

    // payload lifecycle
    this.payloadVisible = t < C.FLASH
    this.payload.visible = this.payloadVisible

    if (t < C.RELEASE) {
      this.payloadPos.copy(this.platform.position).add(new THREE.Vector3(0, -1.9, 0))
      this.payload.position.copy(this.payloadPos)
      this.payload.rotation.set(0, 0, 0)
    } else if (t < C.DESCENT) {
      const u = (t - C.RELEASE) / (C.DESCENT - C.RELEASE)
      const x = this.platform.position.x + (0 - this.platform.position.x) * u * 0.5
      const y = this.platform.position.y - 1.9 - 1.6 * smooth(u)
      const z = this.platform.position.z - 6 * u
      this.payloadPos.set(x, y, z)
      this.payload.position.copy(this.payloadPos)
      this.payload.rotation.z += dt * 0.9
    } else if (t < C.FLASH) {
      const u = (t - C.DESCENT) / (C.FLASH - C.DESCENT)
      const e = easeIn(u)
      const x = (1 - e) * this.payloadPos.x
      const z = (1 - e) * this.payloadPos.z
      const y = 15.5 - 14.3 * e
      const sway = Math.sin(t * 1.3) * 0.4 * (1 - e)
      this.payloadPos.set(x + sway, Math.max(0.9, y), z)
      this.payload.position.copy(this.payloadPos)
      this.payload.rotation.z += dt * 1.6
      this.payload.rotation.x += dt * 0.35

      // motion streaks while falling
      const speed = 0.4 + u * 2.6
      const rate = 8 + 40 * u
      this.spawnAccum += rate * dt
      const v = new THREE.Vector3()
      while (this.spawnAccum >= 1) {
        this.spawnAccum -= 1
        v.set(
          this.payloadPos.x + (fbm1(t * 9 + 3) - 0.5) * 1.2,
          this.payloadPos.y + 0.4 + (fbm1(t * 8 + 17) - 0.5) * 1.4,
          this.payloadPos.z + (fbm1(t * 7 + 41) - 0.5) * 1.2,
        )
        this.streaks.spawn({
          pos: v,
          vel: new THREE.Vector3((fbm1(t * 6 + 5) - 0.5) * 5, 7 + speed * 6, (fbm1(t * 5 + 9) - 0.5) * 5),
          life: 0.16 + 0.14 * (1 - u),
          size0: 0.5,
          size1: 0.12,
          tint: 0.9,
          grav: 0,
          drag: 0.2,
        })
      }
      void speed
    }
    this.streaks.update(dt)

    // platform bank
    this.platform.rotation.z = Math.sin(t * 0.35) * 0.06
    this.platform.rotation.y = -0.12
  }

  onSeek(): void {
    this.streaks.clear()
  }

  dispose(): void {
    this.streaks.dispose()
    for (const m of this.navMats) m.dispose()
    this.platform.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    this.payload.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
  }
}

/** Collects named emissive nav-light materials from the GLB for blinking. */
function collectNamedLights(root: THREE.Object3D): Array<{ mat: THREE.MeshStandardMaterial; base: number }> {
  const out: Array<{ mat: THREE.MeshStandardMaterial; base: number }> = []
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      const name = o.material.name
      if (name === 'NavRed' || name === 'NavGreen' || name === 'Light') {
        out.push({ mat: o.material, base: o.material.emissiveIntensity })
      }
    }
  })
  return out
}


/**
 * Normalizes a loaded aircraft GLB into the cinematic convention:
 * forward = -Z, wings along X, wingspan ~10.5 world units, centred.
 * The nose direction is found from the fuselage taper (the end with the
 * smaller average cross-section is the nose).
 */
function normalizeAircraft(root: THREE.Object3D): THREE.Group {
  const g = new THREE.Group()
  g.add(root)
  g.updateMatrixWorld(true)

  const bb = new THREE.Box3().setFromObject(root)
  const center = bb.getCenter(new THREE.Vector3())

  // centre on the long axis origin
  root.position.sub(center)
  root.updateMatrixWorld(true)
  const bb2 = new THREE.Box3().setFromObject(root)
  const size2 = bb2.getSize(new THREE.Vector3())

  // find the fuselage (longest) axis
  const axes = [
    { axis: 'x' as const, size: size2.x },
    { axis: 'y' as const, size: size2.y },
    { axis: 'z' as const, size: size2.z },
  ].sort((a, b) => b.size - a.size)
  const longAxis = axes[0].axis

  // rotate so the long axis maps to Z
  if (longAxis === 'x') root.rotation.y = Math.PI / 2
  else if (longAxis === 'y') root.rotation.x = Math.PI / 2
  root.updateMatrixWorld(true)

  // nose direction from the taper profile (forward = -Z)
  const noseSign = findNoseSign(root)
  if (noseSign > 0) root.rotation.y += Math.PI
  root.updateMatrixWorld(true)

  // scale so the wingspan (X extent) is ~10.5
  const bb3 = new THREE.Box3().setFromObject(root)
  const span = bb3.getSize(new THREE.Vector3()).x
  if (span > 0.01) {
    const s = 10.5 / span
    root.scale.multiplyScalar(s)
  }

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })

  // fictional nav lights at the wingtips
  const bb4 = new THREE.Box3().setFromObject(root)
  const halfSpan = bb4.getSize(new THREE.Vector3()).x / 2
  const midY = bb4.getCenter(new THREE.Vector3()).y
  const midZ = bb4.getCenter(new THREE.Vector3()).z
  const red = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 8),
    new THREE.MeshStandardMaterial({ name: 'NavRed', color: 0x200000, emissive: 0xff3020, emissiveIntensity: 2.6 }),
  )
  red.position.set(-halfSpan, midY, midZ)
  const green = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 8),
    new THREE.MeshStandardMaterial({ name: 'NavGreen', color: 0x002000, emissive: 0x20ff40, emissiveIntensity: 2.6 }),
  )
  green.position.set(halfSpan, midY, midZ)
  g.add(red, green)

  return g
}

/** +1 if the positive-Z end is the nose (smaller average cross-section). */
function findNoseSign(root: THREE.Object3D): number {
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert()
  let zMin = Infinity
  let zMax = -Infinity
  const samples: Array<{ z: number; r: number }> = []
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const pos = o.geometry.attributes.position
    if (!pos) return
    const v = new THREE.Vector3()
    const local = new THREE.Vector3()
    const step = Math.max(1, Math.floor(pos.count / 4000))
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i)
      local.copy(v).applyMatrix4(o.matrixWorld).applyMatrix4(inv)
      // after normalization the fuselage runs along Z
      const z = local.z
      if (z < zMin) zMin = z
      if (z > zMax) zMax = z
      samples.push({ z, r: Math.hypot(local.x, local.y) })
    }
  })
  const zLen = zMax - zMin
  if (zLen < 0.01) return 1
  // average cross-section radius in the outer 12% bands
  let front = 0
  let back = 0
  let nf = 0
  let nb = 0
  for (const s of samples) {
    const u = (s.z - zMin) / zLen
    if (u > 0.88) {
      front += s.r
      nf++
    } else if (u < 0.12) {
      back += s.r
      nb++
    }
  }
  if (nf === 0 || nb === 0) return 1
  // nose end has the smaller mean radius
  return front / nf <= back / nb ? 1 : -1
}
