// The three.js side of the viewer: renderer, sky, lights, ground, model and camera.
//
// Lighting is physical: lights in lux, sky in cd/m². One exposure, chosen like a camera's
// (or an eye's), is applied to every light and to the sky before rendering ("pre-exposure"),
// so a 100,000 lux noon and a 0.2 lux full-moon night use the same pipeline and precision.
import * as THREE from 'three/webgpu';
import { float, mx_noise_float, pass, positionWorld, vec3 } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  type RGB, type SkyState, type ViewMode,
  MOONLIGHT_TINT, adaptEv, displayEv, exposureFromEv100, luminance, transmittanceToSpace,
} from '@temples/sky';
import { NightVision } from './night-vision.ts';
import { SUN_SOLID_ANGLE, SkyDome, makeSkyTexture, writeSkyTexture } from './sky-dome.ts';
import { neutralToneMap } from './tone-map.ts';

export type QualityTier = 'low' | 'medium' | 'high';

const TIERS: Record<QualityTier, { maxPixelRatio: number; shadowMapSize: number; samples: number }> = {
  low: { maxPixelRatio: 1, shadowMapSize: 1024, samples: 0 },
  medium: { maxPixelRatio: 1.5, shadowMapSize: 2048, samples: 4 },
  high: { maxPixelRatio: 2, shadowMapSize: 2048, samples: 4 },
};

/** A first guess from the device; the frame-time monitor corrects it at run time. */
export function detectTier(): QualityTier {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (coarse && (cores <= 4 || memory <= 3)) return 'low';
  if (coarse) return 'medium';
  return 'high';
}

/** Vertical field of view of the canvas, degrees. */
const FOV = 42;
const TAN_HALF_FOV = Math.tan((FOV / 2) * THREE.MathUtils.DEG2RAD);

/** Typical full-moon surface luminance at the centre of the disc, cd/m². */
const FULL_MOON_LUMINANCE = 2500;
/** Dry earth, linear albedo. */
const GROUND_COLOR = new THREE.Color().setRGB(0.3, 0.24, 0.18, THREE.LinearSRGBColorSpace);

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
}

export interface SceneOptions {
  tier?: QualityTier;
  forceWebGL?: boolean;
}

export class TempleScene {
  readonly renderer: THREE.WebGPURenderer;
  readonly backend: 'WebGPU' | 'WebGL 2';
  readonly tier: QualityTier;
  readonly camera: THREE.PerspectiveCamera;
  /** Called when the user moves the camera. */
  onCameraChange?: () => void;
  /** Called every animation frame while the loop runs; return true to keep it running. */
  onTick?: (dtSeconds: number) => boolean;
  /** Called if the GPU device or context is lost; the scene cannot draw any more. */
  onDeviceLost?: () => void;
  /** True once the device has been lost (possibly before onDeviceLost was set). */
  isLost = false;

  private readonly scene = new THREE.Scene();
  private readonly controls: OrbitControls;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly sky: SkyDome;
  private readonly nightVision = new NightVision();
  private readonly keyLight = new THREE.DirectionalLight(0xffffff, 0);
  private readonly hemiLight = new THREE.HemisphereLight(0xffffff, 0xffffff, 0);
  private readonly fog = new THREE.FogExp2(0x000000, 0.00035);
  private readonly skyTextures = new Map<string, THREE.DataTexture>();
  private readonly center = new THREE.Vector3(0, 8, 0);
  private radius = 30;
  private state: SkyState | null = null;
  private mode: ViewMode = 'eye';
  private compensation = 0;
  private currentEv = Number.NaN;
  private pixelRatio: number;
  private looping = false;
  private dirty = true;
  private lastTime = 0;
  private frameTimes: number[] = [];
  private width = 1;
  private height = 1;
  private insetTop = 0;
  private insetBottom = 0;
  private modelBox = new THREE.Box3(new THREE.Vector3(-20, 0, -15), new THREE.Vector3(20, 30, 15));
  /** Once the visitor has moved the camera, layout changes no longer re-frame the model. */
  private userMoved = false;

  private constructor(canvas: HTMLCanvasElement, renderer: THREE.WebGPURenderer, tier: QualityTier) {
    this.renderer = renderer;
    this.tier = tier;
    const backend = (renderer as unknown as { backend: { isWebGPUBackend?: boolean } }).backend;
    this.backend = backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    const t = TIERS[tier];
    this.pixelRatio = Math.min(devicePixelRatio || 1, t.maxPixelRatio);
    renderer.setPixelRatio(this.pixelRatio);
    // Tone mapping happens in the render pipeline (see tone-map.ts); the renderer only
    // converts the result to sRGB.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 20000);
    this.camera.position.set(60, 20, 45);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.addEventListener('start', () => {
      this.userMoved = true;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
      this.onCameraChange?.();
    });

    const initialSky = this.skyTexture(4, 2);
    this.sky = new SkyDome(initialSky);
    this.scene.add(this.sky.mesh);
    this.scene.fog = this.fog;

    const groundMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
    const xz = positionWorld.xz;
    const variation = float(0.86)
      .add(mx_noise_float(xz.mul(0.045)).mul(0.1))
      .add(mx_noise_float(xz.mul(0.7)).mul(0.04));
    groundMaterial.colorNode = vec3(GROUND_COLOR.r, GROUND_COLOR.g, GROUND_COLOR.b).mul(variation);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(4000, 96).rotateX(-Math.PI / 2), groundMaterial);
    ground.name = 'ground';
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.setScalar(t.shadowMapSize);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.04;
    this.scene.add(this.keyLight, this.keyLight.target, this.hemiLight);

    const scenePass = pass(this.scene, this.camera, { samples: t.samples });
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputNode = neutralToneMap(this.nightVision.apply(scenePass));
    this.frameModel(this.modelBox);
  }

  static async create(canvas: HTMLCanvasElement, options: SceneOptions = {}): Promise<TempleScene> {
    const tier = options.tier ?? detectTier();
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: options.forceWebGL ?? false });
    // Registered before init: a device can be lost while it is being set up.
    let scene: TempleScene | null = null;
    let lostEarly = false;
    renderer.onDeviceLost = (info) => {
      console.warn(`Temple viewer: ${info.api} device lost (${info.message})`);
      if (scene) scene.handleDeviceLost();
      else lostEarly = true;
    };
    await renderer.init();
    scene = new TempleScene(canvas, renderer, tier);
    if (lostEarly) scene.isLost = true;
    return scene;
  }

  private handleDeviceLost(): void {
    if (this.isLost) return;
    this.isLost = true;
    this.looping = false;
    this.onDeviceLost?.();
  }

  async loadModel(url: string, onProgress?: (fraction: number) => void): Promise<{ triangles: number }> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url, (e) => onProgress?.(e.total ? e.loaded / e.total : Number.NaN));
    let triangles = 0;
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const index = mesh.geometry.index;
      triangles += (index ? index.count : mesh.geometry.attributes.position.count) / 3;
    });
    this.scene.add(gltf.scene);
    this.modelBox = new THREE.Box3().setFromObject(gltf.scene);
    this.frameModel(this.modelBox);
    // Compile shaders before the first visible frame, so it does not stutter.
    await this.renderer.compileAsync(this.scene, this.camera);
    this.requestRender();
    return { triangles };
  }

  /** Look at the model from the south-east, a little above it, filling the uncovered canvas. */
  private frameModel(box: THREE.Box3): void {
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    this.radius = sphere.radius;
    this.center.set(sphere.center.x, box.min.y + (box.max.y - box.min.y) * 0.36, sphere.center.z);
    this.controls.target.copy(this.center);
    this.controls.minDistance = this.radius * 0.35;
    this.controls.maxDistance = this.radius * 8;
    const uncovered = Math.max(0.4, (this.height - this.insetTop - this.insetBottom) / this.height);
    // 0.75 rather than 1: a temple's bounding sphere is loose, so this fills the view better.
    const distance = (0.75 * this.radius) / (TAN_HALF_FOV * uncovered);
    const dir = new THREE.Vector3(0.72, 0.25, 0.62).normalize();
    this.camera.position.copy(this.center).addScaledVector(dir, distance);
    this.controls.update();
    const cam = this.keyLight.shadow.camera;
    cam.left = -this.radius * 1.05;
    cam.right = this.radius * 1.05;
    cam.top = this.radius * 1.05;
    cam.bottom = -this.radius * 1.05;
    cam.updateProjectionMatrix();
  }

  setSky(state: SkyState): void {
    this.state = state;
    const tex = this.skyTexture(state.map.width, state.map.height);
    writeSkyTexture(tex, state.map.data);
    this.sky.setTexture(tex);

    const { sun, moon } = state;
    this.sky.sunDirection.value.set(...sun.direction);
    this.sky.sunRadiance.value.set(...(sun.directRGB.map((c) => c / SUN_SOLID_ANGLE) as RGB));

    const m = new THREE.Vector3(...moon.direction);
    const helper = Math.abs(m.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(m, helper).normalize();
    this.sky.moonDirection.value.copy(m);
    this.sky.moonRight.value.copy(right);
    this.sky.moonUp.value.crossVectors(right, m).normalize();
    const t = moon.altitude > -1 ? transmittanceToSpace(moon.direction[1]) : [0, 0, 0];
    const k = FULL_MOON_LUMINANCE;
    this.sky.moonRadiance.value.set(k * t[0] * MOONLIGHT_TINT[0], k * t[1] * MOONLIGHT_TINT[1], k * t[2] * MOONLIGHT_TINT[2]);
    this.requestRender();
  }

  setMode(mode: ViewMode): void {
    this.mode = mode;
    this.nightVision.strength.value = mode === 'eye' ? 1 : 0;
    this.requestRender();
  }

  setCompensation(ev: number): void {
    this.compensation = ev;
    this.requestRender();
  }

  /** The EV the display is adapting towards, and where it is now. */
  exposureInfo(): { target: number; current: number } {
    return { target: this.targetEv(), current: this.currentEv };
  }

  private targetEv(): number {
    return this.state ? displayEv(this.state.meteredEv100, this.mode, this.compensation) : 10;
  }

  /** Apply the current exposure to sky, lights and fog. Returns true while still adapting. */
  private applyLighting(dt: number): boolean {
    if (!this.state) return false;
    const target = this.targetEv();
    this.currentEv = adaptEv(this.currentEv, target, dt);
    if (Math.abs(this.currentEv - target) < 0.01) this.currentEv = target;
    const exposure = exposureFromEv100(this.currentEv);
    this.sky.exposure.value = exposure;
    this.nightVision.inverseExposure.value = 1 / exposure;

    const { sun, moon } = this.state;
    const key = sun.direct >= moon.direct ? sun : moon;
    const keyLum = luminance(key.directRGB);
    if (keyLum > 0) this.keyLight.color.setRGB(key.directRGB[0] / keyLum, key.directRGB[1] / keyLum, key.directRGB[2] / keyLum, THREE.LinearSRGBColorSpace);
    this.keyLight.intensity = keyLum * exposure;
    const d = new THREE.Vector3(...key.direction);
    const dist = this.radius + 20;
    this.keyLight.position.copy(this.center).addScaledVector(d, dist);
    this.keyLight.target.position.copy(this.center);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = Math.min(3000, dist + (this.radius * 2) / Math.max(0.04, d.y));
    this.keyLight.shadow.camera.updateProjectionMatrix();

    const skyLum = luminance(this.state.skyIrradianceRGB);
    if (skyLum > 0) {
      const [r, g, b] = this.state.skyIrradianceRGB;
      const [gr, gg, gb] = this.state.groundBounceRGB;
      this.hemiLight.color.setRGB(r / skyLum, g / skyLum, b / skyLum, THREE.LinearSRGBColorSpace);
      this.hemiLight.groundColor.setRGB(gr / skyLum, gg / skyLum, gb / skyLum, THREE.LinearSRGBColorSpace);
    }
    this.hemiLight.intensity = skyLum * exposure;

    const [hr, hg, hb] = this.state.horizonRadianceRGB;
    this.fog.color.setRGB(hr * exposure, hg * exposure, hb * exposure, THREE.LinearSRGBColorSpace);
    return this.currentEv !== target;
  }

  private skyTexture(width: number, height: number): THREE.DataTexture {
    const key = `${width}x${height}`;
    let tex = this.skyTextures.get(key);
    if (!tex) {
      tex = makeSkyTexture(width, height);
      this.skyTextures.set(key, tex);
    }
    return tex;
  }

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.updateProjection();
  }

  /**
   * Screen space covered by overlays (the control panel, badges), in CSS pixels. The view is
   * shifted so the orbit target sits in the middle of the part of the canvas left uncovered.
   */
  setInsets(top: number, bottom: number): void {
    this.insetTop = top;
    this.insetBottom = bottom;
    this.updateProjection();
    if (!this.userMoved) this.frameModel(this.modelBox);
  }

  private updateProjection(): void {
    const { width: w, height: h } = this;
    this.camera.aspect = w / h;
    const shift = Math.max(-0.3 * h, Math.min(0.3 * h, (this.insetBottom - this.insetTop) / 2));
    if (Math.abs(shift) < 1) {
      this.camera.fov = FOV;
      this.camera.clearViewOffset();
    } else {
      // A taller virtual image, of which the canvas shows the top (or bottom) part. Its field of
      // view grows with it, so things keep the same size on screen.
      const full = h + 2 * Math.abs(shift);
      this.camera.fov = 2 * Math.atan((TAN_HALF_FOV * full) / h) * THREE.MathUtils.RAD2DEG;
      this.camera.setViewOffset(w, full, 0, shift > 0 ? 2 * shift : 0, w, h);
    }
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  getCameraState(): CameraState {
    const p = this.camera.position;
    const t = this.controls.target;
    const r = (v: number) => Math.round(v * 10) / 10;
    return { position: [r(p.x), r(p.y), r(p.z)], target: [r(t.x), r(t.y), r(t.z)] };
  }

  setCameraState(state: CameraState): void {
    this.userMoved = true;
    this.camera.position.set(...state.position);
    this.controls.target.set(...state.target);
    this.controls.update();
    this.requestRender();
  }

  /** Render on demand: nothing is drawn while nothing changes, which saves phone batteries. */
  requestRender(): void {
    this.dirty = true;
    if (this.looping) return;
    this.looping = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    if (this.isLost) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    let keepGoing = this.controls.update();
    if (this.onTick?.(dt)) keepGoing = true;
    if (this.applyLighting(dt)) keepGoing = true;
    if (this.dirty || keepGoing) {
      this.pipeline.render();
      this.dirty = false;
      this.trackFrameTime(dt);
    }
    if (keepGoing) requestAnimationFrame(this.frame);
    else {
      this.looping = false;
      this.frameTimes.length = 0;
    }
  };

  /** Lower the resolution when frames are slow, raise it again when there is headroom. */
  private trackFrameTime(dt: number): void {
    if (dt <= 0) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 45) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    const max = Math.min(devicePixelRatio || 1, TIERS[this.tier].maxPixelRatio);
    let next = this.pixelRatio;
    if (avg > 1 / 28 && this.pixelRatio > 0.6) next = Math.max(0.6, this.pixelRatio - 0.25);
    else if (avg < 1 / 55 && this.pixelRatio < max) next = Math.min(max, this.pixelRatio + 0.25);
    if (next !== this.pixelRatio) {
      this.pixelRatio = next;
      this.renderer.setPixelRatio(next);
    }
  }

  dispose(): void {
    this.isLost = true;
    this.controls.dispose();
    for (const tex of this.skyTextures.values()) tex.dispose();
    try {
      this.renderer.dispose();
    } catch {
      // A renderer whose device is already gone can fail to clean up; nothing is left to free.
    }
  }
}
