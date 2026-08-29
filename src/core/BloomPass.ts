import * as THREE from 'three'

/**
 * Minimal, fully-controlled bloom: bright-pass -> separable 9-tap gaussian
 * -> additive composite. Replaces UnrealBloomPass, whose r185 internal
 * mip chain was washing out bright daylight scenes regardless of
 * threshold. Threshold operates on linear luminance of the HDR input.
 */
export class BloomPass {
  readonly brightTarget: THREE.WebGLRenderTarget
  readonly blurTarget: THREE.WebGLRenderTarget

  readonly brightMat: THREE.ShaderMaterial
  readonly blurMat: THREE.ShaderMaterial
  readonly compositeMat: THREE.ShaderMaterial

  strength = 1
  radius = 1
  threshold = 0.5
  enabled = true

  private _width = 1
  private _height = 1

  constructor() {
    const RT = (): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
      })
    this.brightTarget = RT()
    this.blurTarget = RT()

    const VERT = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tInput;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tInput, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float knee = uThreshold * 0.6;
          float w = clamp((l - knee) / max(0.0001, uThreshold - knee), 0.0, 1.0);
          gl_FragColor = vec4(c * w, 1.0);
        }
      `,
      uniforms: { tInput: { value: null }, uThreshold: { value: 0.5 } },
      depthTest: false,
      depthWrite: false,
    })

    const BLUR_FRAG = /* glsl */ `
      uniform sampler2D tInput;
      uniform vec2 uDir;
      varying vec2 vUv;
      void main() {
        vec2 px = uDir;
        vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
        sum += texture2D(tInput, vUv + px * 1.3846).rgb * 0.3162162;
        sum += texture2D(tInput, vUv - px * 1.3846).rgb * 0.3162162;
        sum += texture2D(tInput, vUv + px * 3.2307).rgb * 0.0702702;
        sum += texture2D(tInput, vUv - px * 3.2307).rgb * 0.0702702;
        gl_FragColor = vec4(sum, 1.0);
      }
    `
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: { tInput: { value: null }, uDir: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    })

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform sampler2D tBloom;
        uniform float uStrength;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          vec3 scene = texture2D(tScene, vUv).rgb;
          // vertical blur of the horizontal pass, then add
          vec3 sum = texture2D(tBloom, vUv).rgb * 0.227027;
          sum += texture2D(tBloom, vUv + uDir * 1.3846).rgb * 0.3162162;
          sum += texture2D(tBloom, vUv - uDir * 1.3846).rgb * 0.3162162;
          sum += texture2D(tBloom, vUv + uDir * 3.2307).rgb * 0.0702702;
          sum += texture2D(tBloom, vUv - uDir * 3.2307).rgb * 0.0702702;
          gl_FragColor = vec4(scene + sum * uStrength, 1.0);
        }
      `,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uStrength: { value: 1 },
        uDir: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
    })

  }

  setSize(w: number, h: number): void {
    if (w === this._width && h === this._height) return
    this._width = w
    this._height = h
    this.brightTarget.setSize(w, h)
    this.blurTarget.setSize(w, h)
  }

  dispose(): void {
    this.brightTarget.dispose()
    this.blurTarget.dispose()
    this.brightMat.dispose()
    this.blurMat.dispose()
    this.compositeMat.dispose()
  }
}
