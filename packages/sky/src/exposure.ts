// Camera-style exposure: from scene light level to a display exposure, for two ways of seeing.

export type ViewMode = 'eye' | 'camera';

/** Incident-light EV at ISO 100 for an illuminance in lux (light meter constant C = 250). */
export function ev100FromIlluminance(lux: number): number {
  return Math.log2(Math.max(lux, 1e-9) * 100 / 250);
}

/**
 * Multiplier that maps scene luminance (cd/m²) to the renderer's working range, from the
 * Frostbite / Filament exposure model: the brightest unclipped luminance is 1.2 × 2^EV100.
 */
export function exposureFromEv100(ev100: number): number {
  return 1 / (1.2 * 2 ** ev100);
}

/** Light level below which vision is purely rod-based (cd/m²). */
export const SCOTOPIC_LUMINANCE = 0.005;
/** Light level above which vision is purely cone-based (cd/m²). */
export const PHOTOPIC_LUMINANCE = 5;

/**
 * Calibration, in EV, from the saturation-based model above to how cameras actually render:
 * metering incident light leaves an 18% grey card at 0.18 / (0.48π) ≈ 0.12 of the working range,
 * well below the 0.18 that standard-output-sensitivity cameras (and our eyes) put it at.
 */
export const MID_GREY_CALIBRATION_EV = Math.log2(0.48 * Math.PI);

/** Below this metered EV (about dusk) the two modes start to differ. */
const DIM_EV = 6;

/**
 * The EV the display uses for a metered EV.
 *
 * - camera: a long-exposure photograph. It meters almost fully, so a moonlit temple looks
 *   nearly like daylight, only slightly darker to keep a sense of night.
 * - eye: what a person standing there sees. Eyes adapt to the dark only part of the way,
 *   so night stays dark (each stop darker outside shows as 0.3 of a stop less adapted); the
 *   Purkinje shift (in the renderer) removes colour.
 */
export function displayEv(meteredEv: number, mode: ViewMode, compensation = 0): number {
  const dimness = Math.max(0, DIM_EV - meteredEv);
  const ev = mode === 'camera' ? meteredEv + dimness * 0.15 : meteredEv + dimness * 0.3;
  return ev - MID_GREY_CALIBRATION_EV - compensation;
}

/**
 * One step of smooth adaptation towards a target EV. `tau` is the time constant in seconds;
 * kept short so the view keeps up while someone drags the time slider.
 */
export function adaptEv(current: number, target: number, dtSeconds: number, tau = 0.35): number {
  if (!Number.isFinite(current)) return target;
  const a = 1 - Math.exp(-Math.max(0, dtSeconds) / tau);
  return current + (target - current) * a;
}
