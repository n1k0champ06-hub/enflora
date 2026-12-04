import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { CelestialMonarchSystem } from './celestialMonarch'

export type StudioViewPreset =
  | 'hero_sanctuary'
  | 'hero_ascent'
  | 'dorsal_plan'
  | 'clay_wings'
  | 'closeup_body'
  | 'closeup_optical'

interface PresetConfig {
  camPos: [number, number, number]
  target: [number, number, number]
  fov: number
  foreFlap: number
  hindFlap: number
  lag: number
  twist: number
  charge: number
  impact: number
  legsFolded: number
  clay: boolean
  rotEuler: [number, number, number]
}

const PRESETS: Record<StudioViewPreset, PresetConfig> = {
  hero_sanctuary: {
    camPos: [-1.42, 0.68, 1.44],
    target: [0.02, 0.16, 0.02],
    fov: 32,
    foreFlap: 0.78,
    hindFlap: 0.56,
    lag: -0.06,
    twist: 0.07,
    charge: 0.64,
    impact: 0.08,
    legsFolded: 0.20,
    clay: false,
    rotEuler: [0.14, 0.54, -0.06],
  },
  hero_ascent: {
    camPos: [-1.32, 1.08, 1.48],
    target: [0.02, 0.12, -0.02],
    fov: 34,
    foreFlap: 0.72,
    hindFlap: 0.40,
    lag: -0.14,
    twist: 0.11,
    charge: 0.86,
    impact: 0.12,
    legsFolded: 0.96,
    clay: false,
    rotEuler: [-0.18, 0.56, 0.16],
  },
  dorsal_plan: {
    camPos: [0.0, 2.02, -0.48],
    target: [0.0, 0.02, 0.0],
    fov: 34,
    foreFlap: 0.16,
    hindFlap: 0.05,
    lag: -0.04,
    twist: 0.04,
    charge: 0.55,
    impact: 0.0,
    legsFolded: 0.96,
    clay: false,
    rotEuler: [0.0, 0.0, 0.0],
  },
  clay_wings: {
    camPos: [-0.62, 1.05, 0.88],
    target: [0.06, 0.10, -0.04],
    fov: 32,
    foreFlap: 0.24,
    hindFlap: 0.10,
    lag: -0.04,
    twist: 0.04,
    charge: 0.0,
    impact: 0.0,
    legsFolded: 0.25,
    clay: true,
    rotEuler: [0.08, 0.42, 0.04],
  },
  closeup_body: {
    camPos: [-0.46, 0.42, 0.52],
    target: [0.0, 0.04, 0.05],
    fov: 30,
    foreFlap: 0.42,
    hindFlap: 0.20,
    lag: 0,
    twist: 0,
    charge: 0.48,
    impact: 0.0,
    legsFolded: 0.2,
    clay: false,
    rotEuler: [0.05, 0.25, 0.0],
  },
  closeup_optical: {
    camPos: [-0.72, 0.46, 0.78],
    target: [-0.28, 0.15, 0.0],
    fov: 28,
    foreFlap: 0.46,
    hindFlap: 0.24,
    lag: -0.08,
    twist: 0.06,
    charge: 0.78,
    impact: 0.15,
    legsFolded: 0.95,
    clay: false,
    rotEuler: [0.10, 0.42, 0.12],
  },
}

/**
 * Isolated High-Jewelry Beauty Studio Renderer for inspecting Celestial Monarch geometry,
 * venation, optical sapphire depth, body chitin, and WebGL2 frame telemetry before scene integration.
 */
export class MonarchBeautyStudio {
  private canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private composer: EffectComposer
  private lensPass: ShaderPass
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 0.02, 50)
  private monarch: CelestialMonarchSystem
  private pedestalGroup = new THREE.Group()
  private skyMesh: THREE.Mesh
  private rimLight: THREE.DirectionalLight
  private keyLight: THREE.DirectionalLight
  private backLight: THREE.DirectionalLight
  private fillLight: THREE.DirectionalLight
  private hemiLight: THREE.HemisphereLight

  private activePreset: StudioViewPreset = 'hero_sanctuary'
  private orbitYaw = 0
  private orbitPitch = 0
  private orbitDistScale = 1
  private rafId = 0
  private disposed = false
  private time = 0
  private lastT = performance.now()
  private avgFrameMs = 16.6

  private targetVec = new THREE.Vector3()
  private camPosVec = new THREE.Vector3()
  private disposables: Array<{ dispose: () => void }> = []

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const w = Math.max(1, canvas.clientWidth || window.innerWidth)
    const h = Math.max(1, canvas.clientHeight || window.innerHeight)

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.info.autoReset = false
    this.renderer = renderer

    // Midnight studio sky dome with deep radial sapphire sanctuary glow behind subject
    const skyGeo = new THREE.SphereGeometry(28, 32, 20)
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uClay: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uClay;
        varying vec3 vDir;
        void main() {
          if (uClay > 0.5) {
            vec3 c = mix(vec3(0.08, 0.09, 0.11), vec3(0.16, 0.17, 0.20), clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0));
            gl_FragColor = vec4(c, 1.0);
            return;
          }
          float g = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 deep = vec3(0.004, 0.010, 0.030);
          vec3 mid = vec3(0.012, 0.032, 0.088);
          float aura = exp(-length(vDir.xy - vec2(0.04, 0.06)) * 2.2) * 0.62;
          vec3 col = mix(deep, mid, pow(g, 0.7)) + vec3(0.025, 0.095, 0.28) * aura;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat)
    this.scene.add(this.skyMesh)
    this.disposables.push(skyGeo, skyMat)

    // Seamless faded obsidian studio surface plane (zero cylinder radial polygon artifacts!)
    const pedGeo = new THREE.PlaneGeometry(8, 8)
    pedGeo.rotateX(-Math.PI * 0.5)
    pedGeo.translate(0, -0.105, 0)
    const pedMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vXZ; void main() { vXZ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vXZ;
        void main() {
          float r = length(vXZ);
          float glow = exp(-r * r * 1.15);
          float ripple = 0.5 + 0.5 * sin(r * 18.0);
          vec3 col = vec3(0.012, 0.042, 0.14) * glow + vec3(0.04, 0.16, 0.42) * exp(-r * r * 3.8) * (0.45 + 0.22 * ripple);
          float a = smoothstep(3.2, 0.25, r) * 0.72;
          gl_FragColor = vec4(col, a);
        }
      `,
    })
    const pedMesh = new THREE.Mesh(pedGeo, pedMat)
    this.pedestalGroup.add(pedMesh)
    this.scene.add(this.pedestalGroup)
    this.disposables.push(pedGeo, pedMat)

    // Balanced High-Jewelry 4-Light Studio Setup
    this.hemiLight = new THREE.HemisphereLight(0x5282c8, 0x050816, 0.35)
    this.keyLight = new THREE.DirectionalLight(0xf0f6ff, 2.55)
    this.keyLight.position.set(-4.2, 5.2, 2.4)
    this.backLight = new THREE.DirectionalLight(0x7ac4ff, 3.8)
    this.backLight.position.set(2.8, 3.6, -4.5)
    this.rimLight = new THREE.DirectionalLight(0xd4e8ff, 2.2)
    this.rimLight.position.set(3.8, 1.2, 2.2)
    this.fillLight = new THREE.DirectionalLight(0x285cb8, 0.9)
    this.fillLight.position.set(-3.2, -1.8, 3.0)
    this.scene.add(this.hemiLight, this.keyLight, this.backLight, this.rimLight, this.fillLight)

    // Hero Asset
    this.monarch = new CelestialMonarchSystem(false)
    this.scene.add(this.monarch.root)

    // Clean single-pass post composer (ACES/AgX passthrough + subtle selective jewelry bloom)
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 })
    const composer = new EffectComposer(renderer, rt)
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    composer.setSize(w, h)
    composer.addPass(new RenderPass(this.scene, this.camera))

    const lensMat = new THREE.RawShaderMaterial({
      toneMapped: false,
      uniforms: {
        tDiffuse: { value: null },
        uRes: { value: new THREE.Vector2(w, h) },
        uBloom: { value: 0.42 },
      },
      vertexShader: `
        precision highp float;
        uniform mat4 modelViewMatrix, projectionMatrix;
        attribute vec3 position;
        attribute vec2 uv;
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D tDiffuse;
        uniform vec2 uRes;
        uniform float uBloom;
        varying vec2 vUv;
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          vec3 col = base.rgb;
          if (uBloom > 0.005) {
            vec2 texel = 2.4 / max(uRes, vec2(1.0));
            vec3 thr = vec3(0.84);
            vec3 gSum =
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2( 1.0,  0.0) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2(-1.0,  0.0) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2( 0.0,  1.0) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2( 0.0, -1.0) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2( 1.5,  1.5) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2(-1.5,  1.5) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2( 1.5, -1.5) * texel).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, vUv + vec2(-1.5, -1.5) * texel).rgb - thr);
            col += gSum * 0.125 * uBloom;
          }
          // Subtle soft vignette framing
          float d = length(vUv - 0.5);
          col *= 1.0 - smoothstep(0.45, 0.95, d) * 0.24;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const lensPass = new ShaderPass(lensMat)
    composer.addPass(lensPass)
    this.composer = composer
    this.lensPass = lensPass
    this.disposables.push(rt, lensMat)

    // Pointer orbit interaction
    let dragging = false
    let px = 0
    let py = 0
    const onDown = (e: PointerEvent) => {
      dragging = true
      px = e.clientX
      py = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      this.orbitYaw += (e.clientX - px) * 0.008
      this.orbitPitch = Math.max(-0.85, Math.min(0.85, this.orbitPitch + (e.clientY - py) * 0.008))
      px = e.clientX
      py = e.clientY
    }
    const onUp = () => {
      dragging = false
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      this.orbitDistScale = Math.max(0.45, Math.min(2.2, this.orbitDistScale + e.deltaY * 0.001))
    }
    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    this.disposables.push({
      dispose: () => {
        canvas.removeEventListener('pointerdown', onDown)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('wheel', onWheel)
      },
    })

    this.applyPreset('hero_sanctuary')
    this.resize(w, h)
    this.loop()
  }

  public applyPreset(name: StudioViewPreset): void {
    this.activePreset = name
    this.orbitYaw = 0
    this.orbitPitch = 0
    this.orbitDistScale = 1
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
    this.composer.setSize(w, h)
    this.lensPass.uniforms.uRes.value.set(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio())
  }

  public getTelemetry() {
    const info = this.renderer.info
    return {
      preset: this.activePreset,
      buildMs: this.monarch.buildMs,
      calls: info.render.calls,
      tris: info.render.triangles,
      programs: info.programs?.length ?? 0,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      avgFrameMs: Math.round(this.avgFrameMs * 10) / 10,
      fps: Math.round(1000 / Math.max(1, this.avgFrameMs)),
    }
  }

  private loop = (): void => {
    if (this.disposed) return
    const now = performance.now()
    const dt = Math.min(0.05, (now - this.lastT) / 1000)
    const rawMs = now - this.lastT
    this.lastT = now
    if (rawMs > 0.5 && rawMs < 200) {
      this.avgFrameMs += (rawMs - this.avgFrameMs) * 0.12
    }
    this.time += dt

    const pr = PRESETS[this.activePreset]
    const breathe = Math.sin(this.time * 1.45) * 0.045
    this.monarch.root.rotation.set(pr.rotEuler[0], pr.rotEuler[1], pr.rotEuler[2])
    this.monarch.applyPose({
      foreFlap: pr.foreFlap + breathe,
      hindFlap: pr.hindFlap + breathe * 0.72,
      lag: pr.lag,
      twist: pr.twist,
      time: this.time,
      charge: pr.charge,
      impactPulse: pr.impact,
      legsFolded: pr.legsFolded,
      clay: pr.clay,
    })

    // Adjust studio lights cleanly between Clay & Shaded Optical look
    this.pedestalGroup.visible = this.activePreset === 'hero_sanctuary' && !pr.clay
    ;(this.skyMesh.material as THREE.ShaderMaterial).uniforms.uClay.value = pr.clay ? 1 : 0
    this.lensPass.uniforms.uBloom.value = pr.clay ? 0 : 0.42

    if (pr.clay) {
      this.hemiLight.intensity = 0.65
      this.keyLight.color.setHex(0xffffff)
      this.keyLight.intensity = 2.0
      this.backLight.color.setHex(0xe8eef8)
      this.backLight.intensity = 0.9
      this.rimLight.intensity = 0.5
      this.fillLight.intensity = 0.45
    } else {
      this.hemiLight.intensity = 0.35
      this.keyLight.color.setHex(0xf0f6ff)
      this.keyLight.intensity = 2.55
      this.backLight.color.setHex(0x7ac4ff)
      this.backLight.intensity = 3.8
      this.rimLight.intensity = 2.2
      this.fillLight.intensity = 0.9
    }

    this.targetVec.set(pr.target[0], pr.target[1], pr.target[2])
    this.camPosVec.set(pr.camPos[0], pr.camPos[1], pr.camPos[2])
    const off = this.camPosVec.clone().sub(this.targetVec).multiplyScalar(this.orbitDistScale)
    if (Math.abs(this.orbitYaw) > 1e-4 || Math.abs(this.orbitPitch) > 1e-4) {
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.orbitYaw)
      off.applyAxisAngle(new THREE.Vector3(1, 0, 0), this.orbitPitch)
    }
    this.camera.position.copy(this.targetVec).add(off)
    this.camera.fov = pr.fov
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(this.targetVec)

    this.renderer.info.reset()
    this.composer.render(dt)

    const c = this.canvas as HTMLCanvasElement & {
      __monarchStudio?: {
        setPreset: (name: StudioViewPreset) => void
        getTelemetry: () => ReturnType<MonarchBeautyStudio['getTelemetry']>
      }
    }
    c.__monarchStudio = {
      setPreset: (name: StudioViewPreset) => this.applyPreset(name),
      getTelemetry: () => this.getTelemetry(),
    }

    this.rafId = requestAnimationFrame(this.loop)
  }

  public dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.monarch.dispose()
    for (const d of this.disposables) d.dispose()
    this.disposables = []
    this.renderer.dispose()
  }
}
