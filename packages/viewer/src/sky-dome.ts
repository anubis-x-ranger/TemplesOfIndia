// The sky dome: samples the CPU-computed sky radiance map and draws the sun and moon discs.
// Output is "pre-exposed": physical radiance (cd/m²) × exposure, so it shares one exposure
// with the lights and stays inside half-float range.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, asin, atan, cameraPosition, clamp, dot, float, fract, max, min, normalize,
  positionWorld, select, sign, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';

/** True angular radii, radians. The moon is drawn larger so it reads on a phone screen. */
const SUN_RADIUS = 0.00465;
const MOON_RADIUS = 0.0045;
const MOON_DRAW_SCALE = 2.2;
const SUN_DRAW_SCALE = 1.6;
/** Brightest value written to the half-float buffer (max 65504). */
const MAX_PRE_EXPOSED = 60000;

export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly exposure = uniform(1);
  readonly sunDirection = uniform(new THREE.Vector3(0, 1, 0));
  /** Disc radiance at the centre, linear RGB cd/m² (before exposure). */
  readonly sunRadiance = uniform(new THREE.Vector3(0, 0, 0));
  readonly moonDirection = uniform(new THREE.Vector3(0, -1, 0));
  readonly moonRight = uniform(new THREE.Vector3(1, 0, 0));
  readonly moonUp = uniform(new THREE.Vector3(0, 1, 0));
  readonly moonRadiance = uniform(new THREE.Vector3(0, 0, 0));
  private readonly skyTexture: ReturnType<typeof texture>;

  constructor(initial: THREE.DataTexture) {
    this.skyTexture = texture(initial);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    material.colorNode = this.colorNode();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material);
    this.mesh.name = 'sky';
    this.mesh.renderOrder = -1;
    this.mesh.frustumCulled = false;
  }

  setTexture(tex: THREE.DataTexture): void {
    this.skyTexture.value = tex;
  }

  private colorNode() {
    return Fn(() => {
      const dir = normalize(positionWorld.sub(cameraPosition)).toVar();

      // Same mapping as @temples/sky: u = azimuth from north (clockwise), v concentrates rows near the horizon.
      const elevation = asin(clamp(dir.y, -1, 1));
      const s = sign(elevation).mul(sqrt(abs(elevation).div(Math.PI / 2)));
      const v = s.mul(0.5).add(0.5);
      const azimuth = atan(dir.x, dir.z.negate());
      const u = fract(azimuth.div(2 * Math.PI).add(1));
      const sky = (this.skyTexture.sample(vec2(u, v)) as unknown as THREE.Node<'vec4'>).rgb.toVar();

      // Sun disc with limb darkening. Angle from the centre via the small-angle form of 1 − cos.
      const sunR = float(SUN_RADIUS * SUN_DRAW_SCALE);
      const sunAngle = sqrt(max(float(0), float(2).mul(float(1).sub(dot(dir, this.sunDirection)))));
      const sunT = clamp(sunAngle.div(sunR), 0, 1);
      const limb = float(1).sub(float(0.6).mul(float(1).sub(sqrt(max(float(0), float(1).sub(sunT.mul(sunT)))))));
      const sunMask = smoothstep(sunR, sunR.mul(0.85), sunAngle).mul(select(dir.y.greaterThan(-0.01), 1, 0));
      sky.addAssign(this.sunRadiance.mul(sunMask).mul(limb));

      // Moon disc, shaded by the real sun direction (Lommel–Seeliger law: a full moon is evenly bright).
      const moonR = float(MOON_RADIUS * MOON_DRAW_SCALE);
      const cosMoon = dot(dir, this.moonDirection);
      const off = dir.sub(this.moonDirection.mul(cosMoon));
      const px = dot(off, this.moonRight).div(moonR);
      const py = dot(off, this.moonUp).div(moonR);
      const r2 = px.mul(px).add(py.mul(py));
      const pz = sqrt(max(float(0), float(1).sub(r2)));
      const n = this.moonRight.mul(px).add(this.moonUp.mul(py)).sub(this.moonDirection.mul(pz));
      const mu0 = max(float(0), dot(n, this.sunDirection));
      const lit = mu0.div(mu0.add(pz).add(1e-4)).mul(2);
      const inDisc = smoothstep(float(1), float(0.92), r2).mul(select(cosMoon.greaterThan(0), 1, 0));
      // Faint earthshine on the dark part, so a crescent's full disc is just visible.
      const earthshine = float(0.004);
      sky.addAssign(this.moonRadiance.mul(inDisc).mul(lit.add(earthshine)));

      return vec4(min(sky.mul(this.exposure), vec3(MAX_PRE_EXPOSED)), 1);
    })();
  }
}

/** Convert a float RGBA sky map into a filterable half-float texture. */
export function makeSkyTexture(width: number, height: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint16Array(width * height * 4), width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  return tex;
}

export function writeSkyTexture(tex: THREE.DataTexture, data: Float32Array): void {
  const out = tex.image.data as Uint16Array;
  for (let i = 0; i < data.length; i++) out[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 65000));
  tex.needsUpdate = true;
}

export const SUN_SOLID_ANGLE = Math.PI * SUN_RADIUS * SUN_RADIUS;
