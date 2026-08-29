import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { BloomPass } from './BloomPass'

/**
 * Film grain + chromatic aberration + vignette, combined in one pass.
 * uCA scales with distance from screen centre (classic lens aberration).
 */
const FILM_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrain: { value: 0.045 },
    uCA: { value: 0.0035 },
    uVignette: { value: 0.55 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uCA;
    uniform float uVignette;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 dir = uv - 0.5;
      float ca = uCA * (0.35 + 2.4 * dot(dir, dir));

      float r = texture2D(tDiffuse, uv + dir * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - dir * ca).b;
      vec3 col = vec3(r, g, b);

      float grain = (hash(uv * vec2(1920.0, 1080.0) + fract(uTime * 61.7) * 87.0) - 0.5) * uGrain;
      col += grain;

      float vig = smoothstep(1.4, 0.5, length(dir) * 1.9);
      col *= mix(1.0, vig, uVignette);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
}

/** Adapter that wires the custom BloomPass into the EffectComposer chain. */
class BloomAdapterPass extends Pass {
  constructor(
    private bloom: BloomPass,
    private copyMat: THREE.ShaderMaterial,
    private quad: THREE.Mesh,
    private quadScene: THREE.Scene,
    private quadCam: THREE.OrthographicCamera,
  ) {
    super()
    this.needsSwap = false
  }

  setSize(w: number, h: number): void {
    this.bloom.setSize(w, h)
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget | null, readBuffer: THREE.WebGLRenderTarget): void {
    if (!this.bloom.enabled) {
      // disabled -> straight copy so the chain stays intact
      this.copyMat.uniforms.tDiffuse.value = readBuffer.texture
      this.quad.material = this.copyMat
      renderer.setRenderTarget(writeBuffer)
      renderer.render(this.quadScene, this.quadCam)
      return
    }
    const w = Math.max(1, readBuffer.width)
    const h = Math.max(1, readBuffer.height)
    const px = this.bloom.radius / w
    const py = this.bloom.radius / h

    // 1. bright pass
    this.bloom.brightMat.uniforms.tInput.value = readBuffer.texture
    this.bloom.brightMat.uniforms.uThreshold.value = this.bloom.threshold
    this.quad.material = this.bloom.brightMat
    renderer.setRenderTarget(this.bloom.brightTarget)
    renderer.render(this.quadScene, this.quadCam)

    // 2. horizontal blur
    this.bloom.blurMat.uniforms.tInput.value = this.bloom.brightTarget.texture
    this.bloom.blurMat.uniforms.uDir.value.set(px, 0)
    this.quad.material = this.bloom.blurMat
    renderer.setRenderTarget(this.bloom.blurTarget)
    renderer.render(this.quadScene, this.quadCam)

    // 3. vertical blur + additive composite over the scene
    this.bloom.compositeMat.uniforms.tScene.value = readBuffer.texture
    this.bloom.compositeMat.uniforms.tBloom.value = this.bloom.blurTarget.texture
    this.bloom.compositeMat.uniforms.uStrength.value = this.bloom.strength
    this.bloom.compositeMat.uniforms.uDir.value.set(0, py)
    this.quad.material = this.bloom.compositeMat
    renderer.setRenderTarget(writeBuffer)
    renderer.render(this.quadScene, this.quadCam)
  }
}

export class Renderer {
  readonly renderer: THREE.WebGLRenderer
  readonly domElement: HTMLCanvasElement

  private composer: EffectComposer
  private renderPass: RenderPass
  private bloom: BloomPass
  private film: ShaderPass
  private container: HTMLElement
  private resizeObserver: ResizeObserver
  private time = 0

  width = 1
  height = 1

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.setClearColor(0x020304, 1)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.domElement = this.renderer.domElement
    container.appendChild(this.domElement)

    this.composer = new EffectComposer(this.renderer)
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera())
    this.composer.addPass(this.renderPass)

    // custom bloom (r185 UnrealBloomPass was washing out daylight scenes)
    this.bloom = new BloomPass()
    this.bloom.strength = 0.9
    this.bloom.radius = 1.6
    this.bloom.threshold = 0.18
    this.composer.addPass(
      new BloomAdapterPass(
        this.bloom,
        this.makeCopyMat(),
        new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial()),
        this.makeQuadScene(),
        new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      ),
    )

    this.film = new ShaderPass(FILM_SHADER)
    this.composer.addPass(this.film)
    this.composer.addPass(new OutputPass())

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()
  }

  private makeCopyMat(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        void main() { gl_FragColor = texture2D(tDiffuse, vUv); }
      `,
      depthTest: false,
      depthWrite: false,
    })
  }

  private makeQuadScene(): THREE.Scene {
    const s = new THREE.Scene()
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial())
    q.frustumCulled = false
    s.add(q)
    return s
  }

  setBloom(strength: number, threshold = 0.18): void {
    this.bloom.strength = strength
    this.bloom.threshold = threshold
  }

  setExposure(v: number): void {
    this.renderer.toneMappingExposure = v
  }

  setFilm(grain: number, ca: number, vignette: number): void {
    this.film.uniforms.uGrain.value = grain
    this.film.uniforms.uCA.value = ca
    this.film.uniforms.uVignette.value = vignette
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number): void {
    this.time += dt
    this.renderPass.scene = scene
    this.renderPass.camera = camera
    this.film.uniforms.uTime.value = this.time
    this.composer.render()
  }

  /** Render without postprocessing (debug). */
  renderDirect(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.renderer.render(scene, camera)
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.width = w
    this.height = h
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.composer.setSize(w, h)
    this.bloom.setSize(w, h)
  }

  dispose(): void {
    this.resizeObserver.disconnect()
    this.bloom.dispose()
    this.composer.dispose()
    this.renderer.dispose()
    this.domElement.remove()
  }
}
