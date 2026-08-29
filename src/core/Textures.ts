import * as THREE from 'three'
import { mulberry32 } from './Noise'

export interface GeneratedTextures {
  /** Lumpy cloud-puff alpha texture (used by point-cloud cells). */
  puff: THREE.Texture
  /** Soft radial glow texture (used by sprites / halos). */
  glow: THREE.Texture
}

/** Builds canvas-generated procedural textures at runtime (no external assets). */
export function generateTextures(): GeneratedTextures {
  return { puff: makePuff(), glow: makeGlow() }
}

function makePuff(): THREE.Texture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const rnd = mulberry32(90210)

  // ~46 overlapping soft blobs -> lumpy, asymmetrical puff
  for (let i = 0; i < 46; i++) {
    const cx = size * (0.3 + rnd() * 0.4)
    const cy = size * (0.3 + rnd() * 0.4)
    const r = size * (0.09 + rnd() * 0.2)
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    const a = 0.05 + rnd() * 0.1
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(0.7, `rgba(255,255,255,${a * 0.55})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }

  // core body
  const core = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.46)
  core.addColorStop(0, 'rgba(255,255,255,0.5)')
  core.addColorStop(0.55, 'rgba(255,255,255,0.28)')
  core.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = core
  ctx.fillRect(0, 0, size, size)

  // speckle noise
  for (let i = 0; i < 900; i++) {
    const x = rnd() * size
    const y = rnd() * size
    ctx.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.05})`
    ctx.fillRect(x, y, 1.4, 1.4)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeGlow(): THREE.Texture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.14)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
