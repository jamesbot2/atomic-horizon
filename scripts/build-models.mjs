/**
 * Procedural hero-model builder.
 *
 * Generates clean GLB assets from smooth lathe/extrude/loft profiles:
 *   public/models/aircraft.glb      — fictional high-altitude delivery aircraft
 *                                     (~50k tris: lofted airfoil wings, segmented
 *                                     fuselage, nacelles with fan discs, panel
 *                                     normal map)
 *   public/models/payload.glb       — fictional cinematic payload prop
 *   public/models/city-heroes.glb   — 4 skyline building archetypes
 *   public/textures/windows-*.png   — facade / emissive window textures
 *
 * Run: node scripts/build-models.mjs
 * All output is original procedural work (MIT) — no third-party geometry.
 */
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = (p) => path.join(ROOT, p)
fs.mkdirSync(OUT('public/models'), { recursive: true })
fs.mkdirSync(OUT('public/textures'), { recursive: true })

// GLTFExporter's binary path needs FileReader, which Node lacks — polyfill it.
class FileReaderPolyfill {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = buf
      if (this.onloadend) this.onloadend()
    })
  }
}
globalThis.FileReader = FileReaderPolyfill

/* ------------------------------------------------------------------ */
/*  materials                                                          */
/* ------------------------------------------------------------------ */

const std = (name, color, metalness, roughness, extra = {}) =>
  new THREE.MeshStandardMaterial({ name, color, metalness, roughness, ...extra })

const M = {
  paint: std('Paint', 0x353c43, 0.6, 0.5),
  panels: std('Panels', 0x262c32, 0.55, 0.58),
  dark: std('DarkTrim', 0x161a1f, 0.5, 0.62),
  glass: std('Glass', 0x0e1a24, 0.92, 0.1),
  navRed: new THREE.MeshStandardMaterial({ name: 'NavRed', color: 0x300000, emissive: 0xff3020, emissiveIntensity: 2.6 }),
  navGreen: new THREE.MeshStandardMaterial({ name: 'NavGreen', color: 0x002000, emissive: 0x20ff40, emissiveIntensity: 2.6 }),
  body: std('Body', 0x2a3037, 0.7, 0.42),
  bodyPanels: std('BodyPanels', 0x1e2329, 0.65, 0.52),
  light: new THREE.MeshStandardMaterial({ name: 'Light', color: 0x200800, emissive: 0xffa030, emissiveIntensity: 3 }),
}

const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, name = '') => {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  if (name) m.name = name
  return m
}

/* ------------------------------------------------------------------ */
/*  Panel normal-map texture (procedural PNG)                          */
/* ------------------------------------------------------------------ */

async function buildPanelTexture() {
  const { default: pngjs } = await import('pngjs')
  const W = 512
  const H = 512
  const png = new pngjs.PNG({ width: W, height: H })
  // flat normal = (128, 128, 255)
  for (let i = 0; i < W * H * 4; i += 4) {
    png.data[i] = 128
    png.data[i + 1] = 128
    png.data[i + 2] = 255
    png.data[i + 3] = 255
  }
  // horizontal panel lines + rivet dots
  const darken = (x, y, w, h, strength) => {
    for (let yy = y; yy < y + h && yy < H; yy++) {
      for (let xx = x; xx < x + w && xx < W; xx++) {
        const i = (yy * W + xx) * 4
        png.data[i] = 128 + (strength > 0 ? 18 : -18) // slight R shift = bump
        png.data[i + 1] = 128 + (strength > 0 ? 18 : -18)
      }
    }
  }
  // longitudinal panel seams
  for (let y = 60; y < H; y += 74) darken(0, y, W, 2, -1)
  for (let y = 97; y < H; y += 74) darken(0, y, W, 1, 1)
  // transverse seams
  for (let x = 40; x < W; x += 96) darken(x, 0, 2, H, -1)
  // rivet rows
  for (let y = 20; y < H; y += 37) {
    for (let x = 12; x < W; x += 14) {
      darken(x, y, 2, 2, 1)
    }
  }
  fs.writeFileSync(OUT('public/textures/panels-normal.png'), pngjs.PNG.sync.write(png))
  console.log('wrote panels-normal.png')
}

/* ------------------------------------------------------------------ */
/*  Lofted surface builder (airfoil wings, stabilizers)                */
/* ------------------------------------------------------------------ */

/**
 * Lofted wing surface in WORLD frame: span along X, chord along Z,
 * thickness along Y. profiles: { span, sweep (z), chord, thickness, twist }
 */
function loftWing(profiles, chordSamples = 12, mat, name) {
  const positions = []
  const uvs = []
  const indices = []
  const n = profiles.length
  const airfoil = (t, th) => {
    const camber = 0.32 * t * (1 - t)
    const yt = th * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t)
    return { camber, yt }
  }
  for (let sIdx = 0; sIdx < n; sIdx++) {
    const p = profiles[sIdx]
    for (let c = 0; c < chordSamples; c++) {
      const t = c / (chordSamples - 1)
      const { camber, yt } = airfoil(t, p.thickness)
      const zz = p.sweep + t * p.chord
      for (const side of [1, -1]) {
        const yy = (camber + side * yt) * p.chord * 4 + (side === 1 ? 0.04 : -0.02) * p.chord
        positions.push(p.span, yy, zz)
        uvs.push(t, sIdx / (n - 1))
      }
    }
  }
  for (let sIdx = 0; sIdx < n - 1; sIdx++) {
    for (let c = 0; c < chordSamples - 1; c++) {
      const a0 = sIdx * chordSamples * 2 + c * 2
      const b0 = a0 + 2
      const a1 = (sIdx + 1) * chordSamples * 2 + c * 2
      const b1 = a1 + 2
      indices.push(a0, a1, b0, b0, a1, b1)
      indices.push(a0 + 1, b0 + 1, a1 + 1, a1 + 1, b0 + 1, b1 + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  return m
}

/** Vertical tail fin in WORLD frame: span Y, chord Z, thickness X. */
function loftFin(profiles, mat, name) {
  const positions = []
  const indices = []
  const n = profiles.length
  const airfoil = (t, th) => ({
    yt: th * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t),
  })
  for (let sIdx = 0; sIdx < n; sIdx++) {
    const p = profiles[sIdx]
    for (let c = 0; c < 8; c++) {
      const t = c / 7
      const { yt } = airfoil(t, p.thickness)
      const zz = p.sweep + t * p.chord
      for (const side of [1, -1]) {
        positions.push(side * yt * p.chord * 4, p.height, zz)
      }
    }
  }
  for (let sIdx = 0; sIdx < n - 1; sIdx++) {
    for (let c = 0; c < 7; c++) {
      const a0 = sIdx * 16 + c * 2
      const b0 = a0 + 2
      const a1 = (sIdx + 1) * 16 + c * 2
      const b1 = a1 + 2
      indices.push(a0, a1, b0, b0, a1, b1)
      indices.push(a0 + 1, b0 + 1, a1 + 1, a1 + 1, b0 + 1, b1 + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  return m
}

/* ------------------------------------------------------------------ */
/*  AIRCRAFT — original fictional high-altitude delivery platform      */
/*  (~50k tris, lofted surfaces, no primitive intersections)           */
/* ------------------------------------------------------------------ */

function buildAircraft() {
  // BUILDER FRAME: fuselage along +Y (lathe natural, nose +Y). The runtime
  // normalizer rotates the whole model +90° about X (Y -> -Z forward), so:
  //   horizontal parts lie in the builder X-Y plane,
  //   vertical parts span the builder Z axis.
  const g = new THREE.Group()
  g.name = 'aircraft'

  // fuselage — nose at +Y, tail at -Y, 128 segments
  const fusProfile = []
  for (let i = 0; i <= 64; i++) {
    const u = i / 64 // 0 = tail, 1 = nose
    const y = -6.5 + u * 12.9
    let r
    if (u < 0.12) r = 0.2 + (u / 0.12) * 0.16 // BLUNT tail cone (APU exhaust)
    else if (u < 0.28) r = 0.36 + ((u - 0.12) / 0.16) * 0.2 // rear taper
    else if (u < 0.75) r = 0.56 + ((u - 0.28) / 0.47) * 0.18 // barrel
    else if (u < 0.9) r = 0.74 - ((u - 0.75) / 0.15) * 0.3 // nose taper
    else r = 0.44 * (1 - (u - 0.9) / 0.1) + 0.02 // pointed nose tip
    fusProfile.push([r, y])
  }
  const fus = new THREE.Mesh(
    new THREE.LatheGeometry(fusProfile.map(([x, y]) => new THREE.Vector2(x, y)), 128),
    M.paint,
  )
  fus.name = 'fuselage'
  g.add(fus)

  // cockpit canopy — squashed hemisphere dome pointing up (builder -Z)
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.glass)
  canopy.rotation.x = -Math.PI / 2 // dome +Y -> -Z
  canopy.scale.set(0.85, 0.5, 1.15)
  canopy.position.set(0, 0.4, -0.66)
  canopy.name = 'canopy'
  g.add(canopy)

  // wings — builder X-Y plane (span X, chord Y), thickness Z
  for (const side of [1, -1]) {
    const profiles = [
      { span: side * 0.3, chordPos: -0.2, chord: 2.3, thickness: 0.13 },
      { span: side * 3.0, chordPos: -1.3, chord: 1.75, thickness: 0.11 },
      { span: side * 5.4, chordPos: -2.6, chord: 0.9, thickness: 0.09 },
    ]
    const wing = loftWingXY(profiles, 14, M.paint, `wing${side === 1 ? 'R' : 'L'}`)
    wing.position.set(0, 0.05, 0.02)
    g.add(wing)
  }

  // engine nacelles — lathe along Y, intake at -Y (world forward -Z)
  const nacProfile = [
    [0.28, -2.1], [0.4, -1.9], [0.43, -1.3], [0.44, -0.1], [0.43, 1.2], [0.36, 2.0], [0.24, 2.5], [0.1, 2.75], [0.03, 2.85],
  ]
  const nacGeo = new THREE.LatheGeometry(nacProfile.map(([x, y]) => new THREE.Vector2(x, y)), 64)
  for (const [sx, sy] of [[-2.6, -0.35], [2.6, -0.35], [-1.8, -0.3], [1.8, -0.3]]) {
    const nac = new THREE.Mesh(nacGeo, M.panels)
    nac.position.set(sx, sy, -0.5)
    nac.name = 'nacelle'
    g.add(nac)
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.3, 64), M.dark)
    fan.rotation.x = Math.PI / 2 // face builder -Y (forward)
    fan.position.set(sx, sy - 2.05, -0.5)
    fan.name = 'fan'
    g.add(fan)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.8, 32), M.dark)
    cone.position.set(sx, sy + 2.5, -0.5) // cone +Y = rear
    cone.name = 'exhaustCone'
    g.add(cone)
  }

  // vertical fin — spans builder Z (becomes world Y), chord along Y
  const fin = loftFinZY(
    [
      { z: -0.1, chordPos: -5.6, chord: 2.0, thickness: 0.1 },
      { z: 1.6, chordPos: -6.5, chord: 1.35, thickness: 0.08 },
      { z: 2.7, chordPos: -7.4, chord: 0.7, thickness: 0.06 },
    ],
    M.panels,
    'tailFin',
  )
  g.add(fin)

  // horizontal stabilizers — builder X-Y plane
  for (const side of [1, -1]) {
    const stab = loftWingXY(
      [
        { span: side * 0.2, chordPos: -5.4, chord: 1.15, thickness: 0.07 },
        { span: side * 2.1, chordPos: -6.2, chord: 0.6, thickness: 0.05 },
      ],
      8,
      M.panels,
      `stab${side === 1 ? 'R' : 'L'}`,
    )
    stab.position.set(0, 0, -0.55)
    g.add(stab)
  }

  // belly fairings (radial bumps along the fuselage)
  for (const y of [1.0, -1.8]) {
    const f = new THREE.Mesh(
      new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.22, 0.18], [0.22, 0.5], [0, 0.55]].map(([x, yy]) => new THREE.Vector2(x, yy)), 32),
      M.dark,
    )
    f.position.set(0, y, -0.72)
    f.name = 'fairing'
    g.add(f)
  }

  // antenna — vertical in world = builder -Z
  const ant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), M.dark)
  ant.position.set(0, -3.2, -1.45)
  ant.name = 'antenna'
  g.add(ant)

  // nav lights at the wingtips (red port, green starboard)
  g.add(mesh(new THREE.SphereGeometry(0.08, 12, 10), M.navRed, -5.35, -2.0, 0.05, 0, 0, 0, 'navRed'))
  g.add(mesh(new THREE.SphereGeometry(0.08, 12, 10), M.navGreen, 5.35, -2.0, 0.05, 0, 0, 0, 'navGreen'))
  g.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), M.light, 0, -6.6, 2.75, 0, 0, 0, 'strobe'))

  return g
}

/** Horizontal surface in the builder X-Y plane: span X, chord Y, thickness Z. */
function loftWingXY(profiles, chordSamples = 12, mat, name) {
  const positions = []
  const uvs = []
  const indices = []
  const n = profiles.length
  const airfoil = (t, th) => {
    const camber = 0.32 * t * (1 - t)
    const yt = th * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t)
    return { camber, yt }
  }
  for (let sIdx = 0; sIdx < n; sIdx++) {
    const p = profiles[sIdx]
    for (let c = 0; c < chordSamples; c++) {
      const t = c / (chordSamples - 1)
      const { camber, yt } = airfoil(t, p.thickness)
      const yy = p.chordPos + t * p.chord
      for (const side of [1, -1]) {
        const zz = (camber + side * yt) * p.chord * 4
        positions.push(p.span, yy, zz)
        uvs.push(t, sIdx / (n - 1))
      }
    }
  }
  for (let sIdx = 0; sIdx < n - 1; sIdx++) {
    for (let c = 0; c < chordSamples - 1; c++) {
      const a0 = sIdx * chordSamples * 2 + c * 2
      const b0 = a0 + 2
      const a1 = (sIdx + 1) * chordSamples * 2 + c * 2
      const b1 = a1 + 2
      indices.push(a0, a1, b0, b0, a1, b1)
      indices.push(a0 + 1, b0 + 1, a1 + 1, a1 + 1, b0 + 1, b1 + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  return m
}

/** Vertical fin in the builder Y-Z plane: span Z, chord Y, thickness X. */
function loftFinZY(profiles, mat, name) {
  const positions = []
  const indices = []
  const n = profiles.length
  const airfoil = (t, th) => ({
    yt: th * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t),
  })
  for (let sIdx = 0; sIdx < n; sIdx++) {
    const p = profiles[sIdx]
    for (let c = 0; c < 8; c++) {
      const t = c / 7
      const { yt } = airfoil(t, p.thickness)
      const yy = p.chordPos + t * p.chord
      for (const side of [1, -1]) {
        positions.push(side * yt * p.chord * 4, yy, p.z)
      }
    }
  }
  for (let sIdx = 0; sIdx < n - 1; sIdx++) {
    for (let c = 0; c < 7; c++) {
      const a0 = sIdx * 16 + c * 2
      const b0 = a0 + 2
      const a1 = (sIdx + 1) * 16 + c * 2
      const b1 = a1 + 2
      indices.push(a0, a1, b0, b0, a1, b1)
      indices.push(a0 + 1, b0 + 1, a1 + 1, a1 + 1, b0 + 1, b1 + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  return m
}

/* ------------------------------------------------------------------ */
/*  PAYLOAD — original fictional cinematic prop                        */
/* ------------------------------------------------------------------ */

function buildPayload() {
  const g = new THREE.Group()
  g.name = 'payload'

  const body = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0.0, 0.92], [0.1, 0.86], [0.2, 0.72], [0.26, 0.52], [0.29, 0.3], [0.3, 0.05],
       [0.3, -0.55], [0.3, -0.95], [0.28, -1.2], [0.25, -1.42], [0.19, -1.6], [0.1, -1.72], [0.03, -1.76]].map(([x, y]) => new THREE.Vector2(x, y)),
      96,
    ),
    M.body,
  )
  body.name = 'body'
  g.add(body)

  const seam = new THREE.Mesh(
    new THREE.LatheGeometry([[0.27, -0.1], [0.27, -0.42]].map(([x, y]) => new THREE.Vector2(x, y)), 64),
    M.bodyPanels,
  )
  seam.name = 'seam'
  g.add(seam)

  const finShape = new THREE.Shape()
  finShape.moveTo(0, 0)
  finShape.lineTo(0.72, 0.1)
  finShape.lineTo(0.72, -0.4)
  finShape.lineTo(0, -0.5)
  finShape.closePath()
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 }), M.bodyPanels)
    fin.geometry.translate(0, 0, -0.0175)
    const a = (i * Math.PI) / 2
    fin.position.set(Math.cos(a) * 0.19, -1.12, Math.sin(a) * 0.19)
    fin.rotation.y = -a
    fin.name = `fin${i}`
    g.add(fin)
  }

  const aft = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0.17, -1.42], [0.21, -1.4], [0.23, -1.35], [0.23, -1.28], [0.21, -1.23], [0.17, -1.21]].map(([x, y]) => new THREE.Vector2(x, y)),
      64,
    ),
    M.dark,
  )
  aft.name = 'aftRing'
  g.add(aft)

  g.add(mesh(new THREE.BoxGeometry(0.12, 0.05, 0.3), M.dark, 0, 0.4, 0, 0, 0, 0, 'lug'))
  g.add(mesh(new THREE.SphereGeometry(0.045, 12, 10), M.light, 0, -0.6, 0.27, 0, 0, 0, 'statusLight'))

  return g
}

/* ------------------------------------------------------------------ */
/*  CITY HEROES — 4 building archetypes                                */
/* ------------------------------------------------------------------ */

const box = (w, h, d, mat, x, y, z, name) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.name = name
  return m
}

function buildHeroes(facadeMat) {
  const g = new THREE.Group()
  g.name = 'city-heroes'

  const heroA = new THREE.Group()
  heroA.name = 'heroA'
  heroA.add(box(5, 36, 5, facadeMat, 0, 18, 0, 'aBase'))
  heroA.add(box(4, 8, 4, facadeMat, 0, 40, 0, 'aMid'))
  heroA.add(box(3, 6, 3, facadeMat, 0, 47, 0, 'aTop'))
  heroA.add(box(0.16, 22, 0.16, M.dark, 0, 61, 0, 'aSpire'))
  heroA.add(box(1.4, 0.7, 1.4, M.dark, 0.9, 50.3, 0.6, 'aAC'))
  g.add(heroA)

  const heroB = new THREE.Group()
  heroB.name = 'heroB'
  for (const sx of [-2.6, 2.6]) heroB.add(box(3, 44, 3, facadeMat, sx, 22, 0, 'bTower'))
  heroB.add(box(6.4, 3.4, 3, facadeMat, 0, 37, 0, 'bBridge'))
  heroB.add(box(0.12, 16, 0.12, M.dark, 0, 55, 0, 'bAntenna'))
  g.add(heroB)

  const heroC = new THREE.Group()
  heroC.name = 'heroC'
  heroC.add(box(9, 22, 9, facadeMat, 0, 11, 0, 'cBase'))
  heroC.add(box(6.4, 4, 6.4, facadeMat, 0, 24, 0, 'cCrown'))
  heroC.add(box(1.8, 1.2, 1.8, M.dark, 2, 26.6, 0, 'cUnit1'))
  heroC.add(box(1.8, 1.2, 1.8, M.dark, -2.2, 26.6, 1.6, 'cUnit2'))
  g.add(heroC)

  const heroD = new THREE.Group()
  heroD.name = 'heroD'
  heroD.add(box(4.4, 26, 4.4, facadeMat, 0, 13, 0, 'dBase'))
  heroD.add(box(3.4, 8, 3.4, facadeMat, 0, 30, 0, 'dMid'))
  heroD.add(box(2.4, 7, 2.4, facadeMat, 0, 37.5, 0, 'dTop'))
  heroD.add(box(1.4, 6, 1.4, facadeMat, 0, 44, 0, 'dTip'))
  heroD.add(box(0.1, 18, 0.1, M.dark, 0, 56, 0, 'dSpire'))
  g.add(heroD)

  return g
}

/* ------------------------------------------------------------------ */
/*  window textures (PNG via raw pixels)                               */
/* ------------------------------------------------------------------ */

async function buildWindowTextures() {
  const { default: pngjs } = await import('pngjs')
  const W = 256
  const H = 512
  const albedo = new pngjs.PNG({ width: W, height: H })
  const emissive = new pngjs.PNG({ width: W, height: H })
  let seed = 987654
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const cols = 12
  const rows = 26
  const cw = W / cols
  const ch = H / rows
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const col = Math.floor(x / cw) % 2 === 0 ? 30 : 26
      const n = (rnd() - 0.5) * 8
      albedo.data[i] = Math.max(12, col + n)
      albedo.data[i + 1] = Math.max(10, col - 2 + n)
      albedo.data[i + 2] = Math.max(8, col - 6 + n)
      albedo.data[i + 3] = 255
      emissive.data[i] = 0
      emissive.data[i + 1] = 0
      emissive.data[i + 2] = 0
      emissive.data[i + 3] = 255
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rnd() < 0.22) continue
      const x0 = Math.floor(c * cw + cw * 0.18)
      const y0 = Math.floor(r * ch + ch * 0.3)
      const w = Math.floor(cw * 0.62)
      const h = Math.floor(ch * 0.4)
      const lit = rnd()
      for (let y = y0; y < y0 + h && y < H; y++) {
        for (let x = x0; x < x0 + w && x < W; x++) {
          const i = (y * W + x) * 4
          albedo.data[i] = 16
          albedo.data[i + 1] = 20
          albedo.data[i + 2] = 24
          const b = Math.floor(60 + lit * 195)
          emissive.data[i] = Math.min(255, b + 20)
          emissive.data[i + 1] = Math.min(255, Math.floor(b * 0.78))
          emissive.data[i + 2] = Math.min(255, Math.floor(b * 0.45))
          emissive.data[i + 3] = 255
        }
      }
    }
  }
  fs.writeFileSync(OUT('public/textures/windows-albedo.png'), pngjs.PNG.sync.write(albedo))
  fs.writeFileSync(OUT('public/textures/windows-emissive.png'), pngjs.PNG.sync.write(emissive))
  console.log('wrote windows-albedo.png / windows-emissive.png')
}

/* ------------------------------------------------------------------ */
/*  export                                                             */
/* ------------------------------------------------------------------ */

const exporter = new GLTFExporter()
async function exportGLB(scene, name) {
  const buf = await exporter.parseAsync(scene, { binary: true })
  const out = OUT(`public/models/${name}.glb`)
  fs.writeFileSync(out, Buffer.from(buf))
  let tris = 0
  scene.traverse((o) => {
    if (o.isMesh) tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3
  })
  console.log(`wrote ${name}.glb  (${Math.round(tris)} tris, ${(buf.byteLength / 1024).toFixed(0)} KB)`)
}

await buildPanelTexture()
await buildWindowTextures()
await exportGLB(buildAircraft(), 'aircraft')
await exportGLB(buildPayload(), 'payload')
await exportGLB(buildHeroes(std('Facade', 0x20242a, 0.25, 0.85)), 'city-heroes')
console.log('done')
