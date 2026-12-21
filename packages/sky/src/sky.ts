// Everything a renderer needs to light a scene for one place and instant.
import {
  type BodyState, type MoonState, type Site, type Tithi,
  moonState, sunState, tithiFromElongation,
} from './ephemeris.ts';
import {
  type AtmosphereOptions, type RGB, type SkyMap,
  DEFAULT_ATMOSPHERE, computeSkyMap, luminance, transmittanceToSpace,
} from './atmosphere.ts';
import { ev100FromIlluminance } from './exposure.ts';

/** Moonlight is sunlight reflected by grey-brown rock: slightly redder than sunlight. */
export const MOONLIGHT_TINT: RGB = [1.06, 0.99, 0.88];

export interface LitBody {
  /** Linear RGB illuminance at the ground on a surface facing the body, lux. */
  directRGB: RGB;
  /** Photometric illuminance at the ground on a surface facing the body, lux. */
  direct: number;
}

export interface SkyState {
  date: Date;
  site: Site;
  sun: BodyState & LitBody;
  moon: MoonState & LitBody;
  tithi: Tithi;
  /** Light from the whole sky on a horizontal surface, lux. */
  skyIrradianceRGB: RGB;
  /** Light reflected up from the ground onto a downward-facing surface, lux. */
  groundBounceRGB: RGB;
  /** Average radiance at the horizon, cd/m². */
  horizonRadianceRGB: RGB;
  /** Total light on a horizontal surface (what a light meter on the ground reads), lux. */
  horizontalIlluminance: number;
  /** Incident-light EV100 for horizontalIlluminance. */
  meteredEv100: number;
  /** Sky radiance map, cd/m². */
  map: SkyMap;
}

export interface ComputeSkyOptions {
  atmosphere?: Partial<AtmosphereOptions>;
  mapWidth?: number;
  mapHeight?: number;
  samples?: number;
}

const scale = (c: RGB, s: number): RGB => [c[0] * s, c[1] * s, c[2] * s];

function directLight(body: BodyState, tint: RGB, atmosphere: AtmosphereOptions): RGB {
  const up = body.direction[1];
  if (body.altitude < -1) return [0, 0, 0];
  const t = transmittanceToSpace(up, atmosphere);
  return [0, 1, 2].map((i) => body.illuminanceTOA * tint[i] * t[i]) as RGB;
}

export function computeSky(date: Date, site: Site, options: ComputeSkyOptions = {}): SkyState {
  const atmosphere = { ...DEFAULT_ATMOSPHERE, ...options.atmosphere };
  const sunPos = sunState(date, site);
  const moonPos = moonState(date, site);

  const sunDirect = directLight(sunPos, [1, 1, 1], atmosphere);
  const moonDirect = directLight(moonPos, MOONLIGHT_TINT, atmosphere);

  const sources = [];
  // Below −18° the sun no longer lights any part of the sky above the observer.
  if (sunPos.altitude > -18) sources.push({ direction: sunPos.direction, illuminance: [sunPos.illuminanceTOA, sunPos.illuminanceTOA, sunPos.illuminanceTOA] as RGB });
  // Moonlit sky only matters once the sun's own twilight has faded.
  if (moonPos.altitude > -5 && sunPos.altitude < -8) sources.push({ direction: moonPos.direction, illuminance: scale(MOONLIGHT_TINT, moonPos.illuminanceTOA) });

  const directHorizontal: RGB = [0, 1, 2].map((i) =>
    sunDirect[i] * Math.max(0, sunPos.direction[1]) + moonDirect[i] * Math.max(0, moonPos.direction[1])) as RGB;

  const sky = computeSkyMap(sources, directHorizontal, atmosphere, options.mapWidth, options.mapHeight, options.samples);
  const totalHorizontal: RGB = [0, 1, 2].map((i) => directHorizontal[i] + sky.skyIrradiance[i]) as RGB;
  const horizontalIlluminance = luminance(totalHorizontal);

  return {
    date,
    site,
    sun: { ...sunPos, directRGB: sunDirect, direct: luminance(sunDirect) },
    moon: { ...moonPos, directRGB: moonDirect, direct: luminance(moonDirect) },
    tithi: tithiFromElongation(moonPos.elongation),
    skyIrradianceRGB: sky.skyIrradiance,
    groundBounceRGB: scale(totalHorizontal, atmosphere.groundAlbedo),
    horizonRadianceRGB: sky.horizonRadiance,
    horizontalIlluminance,
    meteredEv100: ev100FromIlluminance(horizontalIlluminance),
    map: sky.map,
  };
}
