// A small physically based atmosphere, evaluated on the CPU.
//
// Single scattering by air molecules (Rayleigh) and aerosols (Mie), with ozone absorption
// and the Earth's shadow, following Bruneton & Neyret (2008) and Hillaire (2020).
// Everything is in photometric units: illuminance in lux, radiance in cd/m², colours in
// linear sRGB primaries whose Rec. 709 luminance equals the photometric value.
//
// It produces a low-resolution sky radiance map (the sky is smooth, so 96×48 is plenty),
// the light reaching the ground from the sun and moon, and the sky's irradiance. Rendering
// only samples the map, so a phone does no atmospheric maths per pixel.

import type { Vec3 } from './ephemeris.ts';

export type RGB = [number, number, number];

export function luminance(c: RGB): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const R_GROUND = 6_360_000;
const R_TOP = 6_420_000;
const H_TOP = R_TOP - R_GROUND;
/**
 * The three channels are evaluated at the dominant wavelengths of the sRGB primaries rather
 * than the usual 680/550/440 nm. At 615 nm the red channel sits in ozone's Chappuis band,
 * which is what turns the twilight sky blue; at 680 nm it misses it and twilight goes purple.
 */
const WAVELENGTH_NM: RGB = [615, 550, 465];
/** Sea-level Rayleigh scattering, per metre: 13.558e-6 at 550 nm, scaled by λ⁻⁴. */
const RAYLEIGH_SCATTERING = WAVELENGTH_NM.map((l) => 13.558e-6 * (550 / l) ** 4) as RGB;
const RAYLEIGH_SCALE_HEIGHT = 8000;
const MIE_SCALE_HEIGHT = 1200;
/**
 * Ozone absorption at the peak of the layer, per metre: cross-sections of about 4.5, 3.3 and
 * 0.3 × 10⁻²¹ cm² (Serdyuchenko et al. 2014), for a 300 Dobson-unit column.
 */
const OZONE_ABSORPTION: RGB = [2.56e-6, 1.881e-6, 0.17e-6];

export interface AtmosphereOptions {
  /** Aerosol optical depth at 550 nm. 0.05 is very clear air; 0.2 a clear day in India; 0.5+ hazy. */
  aerosolOpticalDepth: number;
  /** Ångström exponent: how much more aerosols scatter blue than red. */
  angstromExponent: number;
  /** Fraction of aerosol extinction that is scattering rather than absorption. */
  aerosolAlbedo: number;
  /** Aerosol phase function asymmetry (forward scattering). */
  mieG: number;
  /** Average reflectance of the surrounding ground. */
  groundAlbedo: number;
  /** Observer height above the ground in metres. */
  observerHeight: number;
}

export const DEFAULT_ATMOSPHERE: AtmosphereOptions = {
  aerosolOpticalDepth: 0.15,
  angstromExponent: 0.8,
  aerosolAlbedo: 0.9,
  mieG: 0.76,
  groundAlbedo: 0.2,
  observerHeight: 2,
};

/** Natural night-sky glow (airglow + starlight) in cd/m², roughly 21.5 mag/arcsec². */
export const NIGHT_SKY_RADIANCE: RGB = [1.5e-4, 1.8e-4, 2.4e-4];

interface Coefficients {
  rayleigh: RGB;
  mieScattering: RGB;
  mieExtinction: RGB;
  ozone: RGB;
  mieG: number;
}

function coefficients(o: AtmosphereOptions): Coefficients {
  const ext550 = o.aerosolOpticalDepth / MIE_SCALE_HEIGHT;
  const mieExtinction = WAVELENGTH_NM.map((l) => ext550 * (l / 550) ** -o.angstromExponent) as RGB;
  return {
    rayleigh: RAYLEIGH_SCATTERING,
    mieExtinction,
    mieScattering: mieExtinction.map((e) => e * o.aerosolAlbedo) as RGB,
    ozone: OZONE_ABSORPTION,
    mieG: o.mieG,
  };
}

function ozoneDensity(h: number): number {
  return Math.max(0, 1 - Math.abs(h - 25_000) / 15_000);
}

function muHorizon(r: number): number {
  return -Math.sqrt(Math.max(0, 1 - (R_GROUND / r) ** 2));
}

function distanceToTop(r: number, mu: number): number {
  const disc = r * r * (mu * mu - 1) + R_TOP * R_TOP;
  return Math.max(0, -r * mu + Math.sqrt(Math.max(0, disc)));
}

// ---------------------------------------------------------------------------------------------
// Optical-depth lookup table: column densities (Rayleigh, Mie, ozone) from a point at radius r
// along direction cosine mu to the top of the atmosphere. Independent of the haze settings, so
// it is built once. Rows are spaced by sqrt(height); columns by sqrt of the angle above the
// local horizon, which puts resolution where light paths change fastest.

const LUT_ROWS = 32;
const LUT_COLS = 128;
let lut: Float32Array | null = null;

function buildLut(): Float32Array {
  const table = new Float32Array(LUT_ROWS * LUT_COLS * 3);
  const steps = 96;
  for (let i = 0; i < LUT_ROWS; i++) {
    const r = R_GROUND + H_TOP * (i / (LUT_ROWS - 1)) ** 2;
    const muH = muHorizon(r);
    for (let j = 0; j < LUT_COLS; j++) {
      const u = j / (LUT_COLS - 1);
      const mu = muH + (1 - muH) * u * u;
      const d = distanceToTop(r, mu);
      const dt = d / steps;
      let cR = 0, cM = 0, cO = 0;
      for (let k = 0; k <= steps; k++) {
        const t = k * dt;
        const h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - R_GROUND;
        const w = k === 0 || k === steps ? 0.5 : 1;
        cR += w * Math.exp(-h / RAYLEIGH_SCALE_HEIGHT);
        cM += w * Math.exp(-h / MIE_SCALE_HEIGHT);
        cO += w * ozoneDensity(h);
      }
      const o = (i * LUT_COLS + j) * 3;
      table[o] = cR * dt;
      table[o + 1] = cM * dt;
      table[o + 2] = cO * dt;
    }
  }
  return table;
}

/**
 * Column densities to space from radius r in direction mu, written to out.
 * Returns false when the ray hits the ground (the point is in the Earth's shadow).
 */
function columnsToSpace(r: number, mu: number, out: RGB): boolean {
  const table = lut ?? (lut = buildLut());
  const muH = muHorizon(r);
  if (mu < muH) return false;
  const x = Math.min(LUT_ROWS - 1, (LUT_ROWS - 1) * Math.sqrt(Math.max(0, (r - R_GROUND) / H_TOP)));
  const y = (LUT_COLS - 1) * Math.sqrt(Math.min(1, Math.max(0, (mu - muH) / (1 - muH))));
  const i0 = Math.min(LUT_ROWS - 2, Math.floor(x));
  const j0 = Math.min(LUT_COLS - 2, Math.floor(y));
  const fx = x - i0;
  const fy = y - j0;
  const a = (i0 * LUT_COLS + j0) * 3;
  const b = a + 3;
  const c = a + LUT_COLS * 3;
  const d = c + 3;
  for (let k = 0; k < 3; k++) {
    const top = table[a + k] * (1 - fy) + table[b + k] * fy;
    const bottom = table[c + k] * (1 - fy) + table[d + k] * fy;
    out[k] = top * (1 - fx) + bottom * fx;
  }
  return true;
}

const tmpColumns: RGB = [0, 0, 0];

/** Fraction of light (per channel) that survives the path from space down to the observer. */
export function transmittanceToSpace(
  directionUp: number,
  options: AtmosphereOptions = DEFAULT_ATMOSPHERE,
): RGB {
  const k = coefficients(options);
  const r = R_GROUND + options.observerHeight;
  if (!columnsToSpace(r, directionUp, tmpColumns)) return [0, 0, 0];
  const [cR, cM, cO] = tmpColumns;
  return [0, 1, 2].map((i) => Math.exp(-(k.rayleigh[i] * cR + k.mieExtinction[i] * cM + k.ozone[i] * cO))) as RGB;
}

// ---------------------------------------------------------------------------------------------
// Single scattering along one view ray.

const RAYLEIGH_PHASE_K = 3 / (16 * Math.PI);

function miePhase(cosTheta: number, g: number): number {
  const g2 = g * g;
  return (3 / (8 * Math.PI)) * ((1 - g2) * (1 + cosTheta * cosTheta)) /
    ((2 + g2) * (1 + g2 - 2 * g * cosTheta) ** 1.5);
}

const lightColumns: RGB = [0, 0, 0];

/**
 * Radiance (cd/m² per lux of light arriving at the top of the atmosphere) scattered towards
 * the observer along `view`, lit from `light`. Adds the result to `out`. If `viewScatter`
 * is given, also adds ∫ T(observer→x) σs(x) dx along the ray: how much of an isotropic
 * light field the ray would collect, used for the multiple-scattering estimate.
 */
function scatterAlongRay(view: Vec3, light: Vec3 | null, rObs: number, k: Coefficients, samples: number, out: RGB, viewScatter?: RGB): void {
  const mu = view[1];
  const b = rObs * mu;
  const groundDisc = b * b - (rObs * rObs - R_GROUND * R_GROUND);
  const hitsGround = mu < 0 && groundDisc >= 0;
  const tMax = hitsGround ? -b - Math.sqrt(groundDisc) : -b + Math.sqrt(b * b - (rObs * rObs - R_TOP * R_TOP));
  if (tMax <= 0) return;

  const cosTheta = light ? view[0] * light[0] + view[1] * light[1] + view[2] * light[2] : 0;
  const pR = RAYLEIGH_PHASE_K * (1 + cosTheta * cosTheta);
  const pM = miePhase(cosTheta, k.mieG);

  let vR = 0, vM = 0, vO = 0; // column densities from the observer
  let sR = 0, sG = 0, sB = 0;
  let prev = 0;
  for (let i = 1; i <= samples; i++) {
    const tEnd = tMax * (i / samples) ** 2;
    const dt = tEnd - prev;
    const t = prev + dt * 0.5;
    prev = tEnd;
    const px = view[0] * t;
    const py = rObs + view[1] * t;
    const pz = view[2] * t;
    const r = Math.sqrt(px * px + py * py + pz * pz);
    const h = r - R_GROUND;
    const dR = Math.exp(-h / RAYLEIGH_SCALE_HEIGHT);
    const dM = Math.exp(-h / MIE_SCALE_HEIGHT);
    const dO = ozoneDensity(h);
    vR += dR * dt * 0.5; vM += dM * dt * 0.5; vO += dO * dt * 0.5;
    if (viewScatter) {
      for (let c = 0; c < 3; c++) {
        const tv = Math.exp(-(k.rayleigh[c] * vR + k.mieExtinction[c] * vM + k.ozone[c] * vO));
        viewScatter[c] += tv * (k.rayleigh[c] * dR + k.mieScattering[c] * dM) * dt;
      }
    }
    const muLight = light ? (px * light[0] + py * light[1] + pz * light[2]) / r : -2;
    if (light && columnsToSpace(r, muLight, lightColumns)) {
      const cR = vR + lightColumns[0];
      const cM = vM + lightColumns[1];
      const cO = vO + lightColumns[2];
      const tr = Math.exp(-(k.rayleigh[0] * cR + k.mieExtinction[0] * cM + k.ozone[0] * cO));
      const tg = Math.exp(-(k.rayleigh[1] * cR + k.mieExtinction[1] * cM + k.ozone[1] * cO));
      const tb = Math.exp(-(k.rayleigh[2] * cR + k.mieExtinction[2] * cM + k.ozone[2] * cO));
      sR += tr * (k.rayleigh[0] * dR * pR + k.mieScattering[0] * dM * pM) * dt;
      sG += tg * (k.rayleigh[1] * dR * pR + k.mieScattering[1] * dM * pM) * dt;
      sB += tb * (k.rayleigh[2] * dR * pR + k.mieScattering[2] * dM * pM) * dt;
    }
    vR += dR * dt * 0.5; vM += dM * dt * 0.5; vO += dO * dt * 0.5;
  }
  out[0] += sR;
  out[1] += sG;
  out[2] += sB;
}

// ---------------------------------------------------------------------------------------------
// Sky radiance map.

export interface SkyMap {
  width: number;
  height: number;
  /** RGBA float radiance in cd/m². Row 0 is straight down, the last row straight up. */
  data: Float32Array;
}

/** Elevation (radians) at texture coordinate v ∈ [0, 1]; resolution is concentrated near the horizon. */
export function elevationFromV(v: number): number {
  const s = 2 * v - 1;
  return Math.sign(s) * s * s * (Math.PI / 2);
}

export function vFromElevation(elevation: number): number {
  const s = Math.sign(elevation) * Math.sqrt(Math.abs(elevation) / (Math.PI / 2));
  return 0.5 + 0.5 * s;
}

export interface LightSource {
  /** Unit vector towards the source, scene coordinates. */
  direction: Vec3;
  /** Linear RGB illuminance at the top of the atmosphere, lux. */
  illuminance: RGB;
}

export interface SkyResult {
  map: SkyMap;
  /** Light from the sky (not the sun or moon discs) on a horizontal surface, lux. */
  skyIrradiance: RGB;
  /** Average radiance at the horizon, cd/m²: the colour distant objects fade into. */
  horizonRadiance: RGB;
}

const LOWEST_COMPUTED_ELEVATION = -12 * (Math.PI / 180);

/**
 * Compute the sky lit by the given sources (sun, moon), plus the natural night glow.
 * `directGround` is the direct light on a horizontal surface, used for the ground seen
 * below the horizon.
 */
export function computeSkyMap(
  sources: LightSource[],
  directGround: RGB,
  options: AtmosphereOptions = DEFAULT_ATMOSPHERE,
  width = 96,
  height = 48,
  samples = 24,
): SkyResult {
  const k = coefficients(options);
  const rObs = R_GROUND + options.observerHeight;
  const data = new Float32Array(width * height * 4);
  const collect = new Float32Array(width * height * 3);
  const lit = sources.filter((s) => luminance(s.illuminance) > 0);
  const scatterTmp: RGB = [0, 0, 0];
  const radiance: RGB = [0, 0, 0];
  const unit: RGB = [0, 0, 0];
  const view: Vec3 = [0, 0, 0];

  const skyIrradiance: RGB = [0, 0, 0];
  let horizonRow = -1;

  for (let j = 0; j < height; j++) {
    const elevation = elevationFromV((j + 0.5) / height);
    if (elevation < LOWEST_COMPUTED_ELEVATION) continue;
    const cosE = Math.cos(elevation);
    const sinE = Math.sin(elevation);
    if (elevation >= 0 && horizonRow < 0) horizonRow = j;
    for (let i = 0; i < width; i++) {
      const azimuth = ((i + 0.5) / width) * 2 * Math.PI;
      view[0] = cosE * Math.sin(azimuth);
      view[1] = sinE;
      view[2] = -cosE * Math.cos(azimuth);
      radiance[0] = NIGHT_SKY_RADIANCE[0];
      radiance[1] = NIGHT_SKY_RADIANCE[1];
      radiance[2] = NIGHT_SKY_RADIANCE[2];
      if (elevation >= 0) {
        scatterTmp[0] = 0; scatterTmp[1] = 0; scatterTmp[2] = 0;
        if (lit.length === 0) scatterAlongRay(view, null, rObs, k, samples, unit, scatterTmp);
        lit.forEach((s, n) => {
          unit[0] = 0; unit[1] = 0; unit[2] = 0;
          scatterAlongRay(view, s.direction, rObs, k, samples, unit, n === 0 ? scatterTmp : undefined);
          radiance[0] += unit[0] * s.illuminance[0];
          radiance[1] += unit[1] * s.illuminance[1];
          radiance[2] += unit[2] * s.illuminance[2];
        });
        const q = (j * width + i) * 3;
        collect[q] = scatterTmp[0]; collect[q + 1] = scatterTmp[1]; collect[q + 2] = scatterTmp[2];
      }
      const o = (j * width + i) * 4;
      data[o] = radiance[0];
      data[o + 1] = radiance[1];
      data[o + 2] = radiance[2];
      data[o + 3] = 1;
    }
    if (elevation > 0) {
      // Irradiance on a horizontal surface: radiance × cos(zenith) × solid angle of the row.
      const v0 = j / height;
      const v1 = (j + 1) / height;
      const band = Math.sin(Math.max(0, elevationFromV(v1))) - Math.sin(Math.max(0, elevationFromV(v0)));
      const weight = band * (2 * Math.PI / width) * sinE;
      for (let i = 0; i < width; i++) {
        const o = (j * width + i) * 4;
        skyIrradiance[0] += data[o] * weight;
        skyIrradiance[1] += data[o + 1] * weight;
        skyIrradiance[2] += data[o + 2] * weight;
      }
    }
  }

  // Light scattered more than once. Single scattering leaves the sky too dark, and in
  // twilight too purple, because it ignores air lit by the rest of the sky. Treat the
  // light field around each point as isotropic, with the average radiance seen from the
  // ground (sky above, lit ground below), and let each view ray collect it.
  const isotropic = [0, 1, 2].map((c) =>
    0.5 * (skyIrradiance[c] / Math.PI + options.groundAlbedo * (skyIrradiance[c] + directGround[c]) / Math.PI)) as RGB;
  const secondOrder: RGB = [0, 0, 0];
  for (let j = 0; j < height; j++) {
    const elevation = elevationFromV((j + 0.5) / height);
    if (elevation < 0) continue;
    const v0 = j / height;
    const v1 = (j + 1) / height;
    const band = Math.sin(Math.max(0, elevationFromV(v1))) - Math.sin(Math.max(0, elevationFromV(v0)));
    const weight = band * (2 * Math.PI / width) * Math.sin(elevation);
    for (let i = 0; i < width; i++) {
      const o = (j * width + i) * 4;
      const q = (j * width + i) * 3;
      for (let c = 0; c < 3; c++) {
        const add = collect[q + c] * isotropic[c];
        data[o + c] += add;
        secondOrder[c] += add * weight;
      }
    }
  }
  for (let c = 0; c < 3; c++) skyIrradiance[c] += secondOrder[c];

  // Below the horizon: distant ground, fading from the horizon haze to lit ground.
  const groundRadiance = [0, 1, 2].map((c) =>
    (options.groundAlbedo / Math.PI) * (directGround[c] + skyIrradiance[c])) as RGB;
  const horizonRadiance: RGB = [0, 0, 0];
  for (let i = 0; i < width; i++) {
    const h = (horizonRow * width + i) * 4;
    for (let c = 0; c < 3; c++) horizonRadiance[c] += data[h + c] / width;
  }
  for (let j = 0; j < horizonRow; j++) {
    const elevation = elevationFromV((j + 0.5) / height);
    const t = Math.min(1, -elevation / -LOWEST_COMPUTED_ELEVATION);
    const w = t * t * (3 - 2 * t);
    for (let i = 0; i < width; i++) {
      const o = (j * width + i) * 4;
      const h = (horizonRow * width + i) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = data[h + c] * (1 - w) + groundRadiance[c] * w;
      data[o + 3] = 1;
    }
  }
  return { map: { width, height, data }, skyIrradiance, horizonRadiance };
}
