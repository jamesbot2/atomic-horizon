import * as THREE from 'three'
import shockVert from '../shaders/shock.vert?raw'
import shockFrag from '../shaders/shock.frag?raw'
import { shockRadius, smooth } from '../core/Curves'
import { mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from './Particles'

function shockMaterial(color: number, mode: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: shockVert,
    fragmentShader: shockFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0 },
      uMode: { value: mode },
    },
  })
}

/**
 * Cinematic shockwave: bright leading ground ring + smoke ring + faint
 * refraction dome + expanding dust front.
 */
export class Shockwave {
  readonly group = new THREE.Group()

  private brightRing: THREE.Mesh
  private brightMat: THREE.ShaderMaterial
  private smokeRing: THREE.Mesh
  private smokeMat: THREE.ShaderMaterial
  private dome: THREE.Mesh
  private domeMat: THREE.ShaderMaterial
  readonly dust: Particles

  private ringGeo: THREE.RingGeometry

  constructor(textures: GeneratedTextures) {
    this.ringGeo = new THREE.RingGeometry(0.985, 1.015, 128)

    this.brightMat = shockMaterial(0xfff2d0, 0)
    this.brightRing = new THREE.Mesh(this.ringGeo, this.brightMat)
    this.brightRing.rotation.x = -Math.PI / 2
    this.brightRing.position.y = 0.25
    this.brightRing.visible = false
    this.group.add(this.brightRing)

    this.smokeMat = shockMaterial(0x4a2c16, 0)
    this.smokeRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.1, 128), this.smokeMat)
    this.smokeRing.rotation.x = -Math.PI / 2
    this.smokeRing.position.y = 0.6
    this.smokeRing.visible = false
    this.group.add(this.smokeRing)

    this.domeMat = shockMaterial(0xffc98a, 1)
    const domeGeo = new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2)
    this.dome = new THREE.Mesh(domeGeo, this.domeMat)
    this.dome.visible = false
    this.group.add(this.dome)

    this.dust = new Particles(240, textures, { blending: THREE.NormalBlending })
    this.dust.setGlobalAlpha(0.8)
    this.group.add(this.dust.points)
  }

  get pointsCount(): number {
    return this.dust.count
  }

  onSeek(): void {
    this.dust.clear()
  }

  update(dt: number, t: number): void {
    const r = shockRadius(t)
    const f = t - 30
    const active = r > 0.5 && f > 0
    this.brightRing.visible = active
    this.smokeRing.visible = active
    this.dome.visible = active

    if (!active) {
      this.dust.update(dt)
      return
    }

    this.brightRing.scale.setScalar(r)
    this.smokeRing.scale.setScalar(r * 0.96)
    this.dome.scale.setScalar(r * 0.9)
    this.dome.position.y = 0.1

    // leading flash ring fades fast, smoke ring lingers
    this.brightMat.uniforms.uOpacity.value = smooth(f / 0.3) * 1.0 * Math.exp(-f / 1.4)
    this.smokeMat.uniforms.uOpacity.value = smooth(f / 1.1) * 0.55 * Math.exp(-f / 7)
    this.domeMat.uniforms.uOpacity.value = smooth(f / 0.3) * 0.26 * Math.exp(-f / 2.4)

    // dust front particles ride the leading edge, biased toward the city
    const rnd = mulberry32(Math.floor(f * 8) + 5)
    const rate = active ? 42 * Math.exp(-f / 6) + 5 : 0
    let acc = rate * dt
    const v = new THREE.Vector3()
    while (acc >= 1) {
      acc -= 1
      // 60% of the front moves toward the horizon (city side)
      const ang = rnd() < 0.6 ? -Math.PI / 2 + (rnd() - 0.5) * 1.9 : rnd() * Math.PI * 2
      const rr = r * (0.92 + rnd() * 0.08)
      v.set(Math.cos(ang) * rr, 0.25 + rnd() * 1.1, Math.sin(ang) * rr)
      this.dust.spawn({
        pos: v,
        vel: new THREE.Vector3(Math.cos(ang) * (2.5 + rnd() * 3.5), 0.5 + rnd() * 1.6, Math.sin(ang) * (2.5 + rnd() * 3.5)),
        life: 2.6 + rnd() * 3.4,
        size0: 1.8 + rnd() * 1.8,
        size1: 2.6 + rnd() * 2.2,
        tint: 0.12 + rnd() * 0.3,
        grav: 0.15,
        drag: 0.3,
      })
    }
    this.dust.update(dt)
  }

  dispose(): void {
    this.ringGeo.dispose()
    this.smokeRing.geometry.dispose()
    this.dome.geometry.dispose()
    this.brightMat.dispose()
    this.smokeMat.dispose()
    this.domeMat.dispose()
    this.dust.dispose()
  }
}
