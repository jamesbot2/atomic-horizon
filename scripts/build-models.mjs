/**
 * Procedural hero-model builder.
 *
 * Generates clean, coherent GLB assets from smooth lathe/extrude profiles
 * (no intersecting primitives at runtime):
 *   public/models/aircraft.glb      — fictional high-altitude delivery aircraft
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
  readAsBinaryString(blob) {
    blob.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf)
      let bin = ''
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
      this.result = bin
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
  paint: std('Paint', 0x2c3236, 0.62, 0.48),
  panels: std('Panels', 0x1e2327, 0.55, 0.55),
  dark: std('DarkTrim', 0x12161a, 0.5, 0.6),
  glass: std('Glass', 0x0b141d, 0.92, 0.12),
  navRed: new THREE.MeshStandardMaterial({ name: 'NavRed', color: 0x300000, emissive: 0xff3020, emissiveIntensity: 2.4 }),
  navGreen: new THREE.MeshStandardMaterial({ name: 'NavGreen', color: 0x002000, emissive: 0x20ff40, emissiveIntensity: 2.4 }),
  body: std('Body', 0x24282d, 0.7, 0.4),
  bodyPanels: std('BodyPanels', 0x1a1e22, 0.65, 0.5),
  light: new THREE.MeshStandardMaterial({ name: 'Light', color: 0x200800, emissive: 0xffa030, emissiveIntensity: 3 }),
}

const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, name = '') => {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  if (name) m.name = name
  return m
}

const lathe = (pts, segs, mat, name) => {
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs)
  const m = new THREE.Mesh(g, mat)
  m.name = name
  return m
}

/* ------------------------------------------------------------------ */
/*  AIRCRAFT — original fictional high-altitude delivery platform      */
/* ------------------------------------------------------------------ */

function buildAircraft() {
  const g = new THREE.Group()
  g.name = 'aircraft'

  // fuselage — single smooth lathe profile, no intersections
  g.add(lathe(
    [[0.0, 6.4], [0.22, 6.0], [0.46, 5.4], [0.62, 4.6], [0.7, 3.4], [0.74, 1.0],
     [0.75, -1.0], [0.75, -3.0], [0.68, -4.2], [0.52, -5.2], [0.32, -5.9], [0.1, -6.35], [0.02, -6.5]],
    44, M.paint, 'fuselage',
  ))
  // cockpit canopy (glass dome)
  const canopy = lathe(
    [[0.0, 2.75], [0.34, 2.62], [0.52, 2.3], [0.55, 1.95], [0.42, 1.7], [0.0, 1.62]],
    28, M.glass, 'canopy',
  )
  canopy.position.y = 0.7
  g.add(canopy)
  // spine fairing
  g.add(lathe([[0, 0], [0.16, 0], [0.16, -2.6], [0.06, -3.4], [0, -3.4]], 20, M.panels, 'spine'))
  // nose sensor plate
  g.add(lathe([[0, 5.6], [0.24, 5.6], [0.24, 4.9], [0, 4.9]], 24, M.dark, 'nosePlate'))

  // wings — one-piece tapered extruded planform per side, slight dihedral
  const wingShape = [[0, 1.25], [5.2, -0.25], [5.2, -1.7], [0, -2.5]]
  for (const side of [1, -1]) {
    const w = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShapeToShape(wingShape), { depth: 0.15, bevelEnabled: false }), M.paint)
    w.geometry.translate(0, 0, -0.075)
    w.position.set(0, 0.1, 0.3)
    w.rotation.z = side * 0.055 // dihedral
    w.scale.x = side
    w.name = side === 1 ? 'wingR' : 'wingL'
    g.add(w)
    // winglet
    const wl = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShapeToShape([[0, 0], [0.55, 0.75], [0.55, 0.1], [0, -0.05]]), { depth: 0.1, bevelEnabled: false }), M.panels)
    wl.geometry.translate(0, 0, -0.05)
    wl.position.set(side * 5.2, 0.05, 0.3)
    wl.rotation.set(0, 0, side * 0.12)
    wl.name = side === 1 ? 'wingletR' : 'wingletL'
    g.add(wl)
  }

  // engine nacelles — lathe profile, clean
  const nacelle = lathe(
    [[0.26, 1.05], [0.32, 0.92], [0.34, 0.55], [0.36, -0.4], [0.34, -1.15], [0.26, -1.7], [0.14, -2.05], [0.05, -2.15]],
    28, M.panels, 'nacelle',
  )
  nacelle.rotation.x = -Math.PI / 2 // point forward (-z)
  const intake = lathe([[0.32, 0], [0.33, 0.12], [0.32, 0.24], [0.26, 0.24], [0.26, 0]], 24, M.dark, 'intake')
  intake.rotation.x = -Math.PI / 2
  for (const [sx, sz] of [[-2.7, 0.7], [2.7, 0.7], [-1.9, 0.75], [1.9, 0.75]]) {
    const n = nacelle.clone()
    n.position.set(sx, -0.42, sz)
    g.add(n)
    const it = intake.clone()
    it.position.set(sx, -0.42, sz - 1.05)
    g.add(it)
  }

  // tail fin (swept, in the XZ plane)
  const finShape = [[0.1, 0.05], [0.42, 2.55], [0.85, 2.6], [2.5, 0.75], [0.1, 0.75]]
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShapeToShape(finShape), { depth: 0.12, bevelEnabled: false }), M.panels)
  fin.geometry.translate(0, 0, -0.06)
  fin.position.set(0, 0.55, -6.15)
  fin.name = 'tailFin'
  g.add(fin)

  // stabilizers
  const stabShape = [[0, 0], [2.3, 0.4], [2.3, -0.12], [0, -0.62]]
  for (const side of [1, -1]) {
    const s = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShapeToShape(stabShape), { depth: 0.1, bevelEnabled: false }), M.panels)
    s.geometry.translate(0, 0, -0.05)
    s.position.set(side * 1.15, 0.55, -6.1)
    s.scale.x = side
    s.name = side === 1 ? 'stabR' : 'stabL'
    g.add(s)
  }

  // gear fairings (belly)
  for (const z of [1.6, -1.2]) {
    const fairing = lathe([[0, 0], [0.16, 0], [0.2, 0.18], [0.2, 0.5], [0, 0.55]], 20, M.dark, 'fairing')
    fairing.position.set(0, -0.72, z)
    g.add(fairing)
  }

  // nav lights (emissive)
  g.add(mesh(new THREE.SphereGeometry(0.07, 12, 10), M.navRed, 5.25, -0.1, -0.1, 0, 0, 0, 'navRed'))
  g.add(mesh(new THREE.SphereGeometry(0.07, 12, 10), M.navGreen, -5.25, -0.1, -0.1, 0, 0, 0, 'navGreen'))
  g.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), M.light, 0, 2.75, -6.1, 0, 0, 0, 'strobe'))

  return g
}

function wingShapeToShape(pts) {
  const s = new THREE.Shape()
  s.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1])
  s.closePath()
  return s
}

/* ------------------------------------------------------------------ */
/*  PAYLOAD — original fictional cinematic prop                        */
/* ------------------------------------------------------------------ */

function buildPayload() {
  const g = new THREE.Group()
  g.name = 'payload'

  // smooth ogive body
  g.add(lathe(
    [[0.0, 0.92], [0.1, 0.86], [0.2, 0.72], [0.26, 0.52], [0.29, 0.3], [0.3, 0.05],
     [0.3, -0.55], [0.3, -0.95], [0.28, -1.2], [0.25, -1.42], [0.19, -1.6], [0.1, -1.72], [0.03, -1.76]],
    40, M.body, 'body',
  ))

  // panel seam band (inset look via slightly narrower lathe ring)
  g.add(lathe([[0.27, -0.1], [0.27, -0.42]], 32, M.bodyPanels, 'seam'))

  // four swept fins
  const finShape = [[0, 0], [0.72, 0.1], [0.72, -0.4], [0, -0.5]]
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShapeToShape(finShape), { depth: 0.035, bevelEnabled: false }), M.bodyPanels)
    fin.geometry.translate(0, 0, -0.0175)
    const a = (i * Math.PI) / 2
    fin.position.set(Math.cos(a) * 0.19, -1.12, Math.sin(a) * 0.19)
    fin.rotation.y = -a
    fin.name = `fin${i}`
    g.add(fin)
  }

  // aft ring (lathe profile)
  g.add(lathe(
    [[0.17, -1.42], [0.21, -1.4], [0.23, -1.35], [0.23, -1.28], [0.21, -1.23], [0.17, -1.21]],
    28, M.dark, 'aftRing',
  ))

  // attachment lug
  g.add(mesh(new THREE.BoxGeometry(0.12, 0.05, 0.3), M.dark, 0, 0.4, 0, 0, 0, 0, 'lug'))
  // status light
  g.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), M.light, 0, -0.6, 0.27, 0, 0, 0, 'statusLight'))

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
  heroA.name = 'heroA' // stepped monolith + spire
  heroA.add(box(5, 36, 5, facadeMat, 0, 18, 0, 'aBase'))
  heroA.add(box(4, 8, 4, facadeMat, 0, 40, 0, 'aMid'))
  heroA.add(box(3, 6, 3, facadeMat, 0, 47, 0, 'aTop'))
  heroA.add(box(0.16, 22, 0.16, M.dark, 0, 61, 0, 'aSpire'))
  heroA.add(box(1.4, 0.7, 1.4, M.dark, 0.9, 50.3, 0.6, 'aAC'))
  g.add(heroA)

  const heroB = new THREE.Group()
  heroB.name = 'heroB' // twin towers + bridge
  for (const sx of [-2.6, 2.6]) heroB.add(box(3, 44, 3, facadeMat, sx, 22, 0, 'bTower'))
  heroB.add(box(6.4, 3.4, 3, facadeMat, 0, 37, 0, 'bBridge'))
  heroB.add(box(0.12, 16, 0.12, M.dark, 0, 55, 0, 'bAntenna'))
  g.add(heroB)

  const heroC = new THREE.Group()
  heroC.name = 'heroC' // wide slab + roof crown
  heroC.add(box(9, 22, 9, facadeMat, 0, 11, 0, 'cBase'))
  heroC.add(box(6.4, 4, 6.4, facadeMat, 0, 24, 0, 'cCrown'))
  heroC.add(box(1.8, 1.2, 1.8, M.dark, 2, 26.6, 0, 'cUnit1'))
  heroC.add(box(1.8, 1.2, 1.8, M.dark, -2.2, 26.6, 1.6, 'cUnit2'))
  g.add(heroC)

  const heroD = new THREE.Group()
  heroD.name = 'heroD' // tapered spire stack (clean steps)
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

  // seeded window layout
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
      // facade base: dark concrete with subtle vertical mullion stripes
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
  // windows
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rnd() < 0.22) continue // facade variation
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
          // warm window glow, varied brightness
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
  // report stats
  let tris = 0
  scene.traverse((o) => {
    if (o.isMesh) tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3
  })
  console.log(`wrote ${name}.glb  (${Math.round(tris)} tris, ${(buf.byteLength / 1024).toFixed(0)} KB)`)
}

await buildWindowTextures()
await exportGLB(buildAircraft(), 'aircraft')
await exportGLB(buildPayload(), 'payload')

// heroes need the facade material with texture maps (assigned at runtime
// by name; here we just export with the standard material)
await exportGLB(buildHeroes(std('Facade', 0x20242a, 0.25, 0.85)), 'city-heroes')
console.log('done')
