// Sun and moon positions, moon phase, tithi and named moments for a place and time.
// All astronomy comes from Astronomy Engine (MIT), which stays accurate over many centuries.
import * as Astronomy from 'astronomy-engine';

const { Body } = Astronomy;

/** Where the observer stands. */
export interface Site {
  /** Degrees north. */
  lat: number;
  /** Degrees east. */
  lon: number;
  /** Metres above sea level. */
  elevation?: number;
  /** Local civil time offset from UTC. Defaults to IST (+5:30). */
  utcOffsetMinutes?: number;
}

export const IST_OFFSET_MINUTES = 330;

export type Vec3 = [number, number, number];

/**
 * Scene coordinates used everywhere in this project (and required of every model):
 * +X = east, +Y = up, −Z = true north, 1 unit = 1 metre.
 */
export function directionFromAltAz(altitudeDeg: number, azimuthDeg: number): Vec3 {
  const alt = altitudeDeg * DEG;
  const az = azimuthDeg * DEG;
  return [Math.cos(alt) * Math.sin(az), Math.sin(alt), -Math.cos(alt) * Math.cos(az)];
}

export interface BodyState {
  /** Apparent altitude in degrees, including atmospheric refraction. */
  altitude: number;
  /** Degrees clockwise from true north (east = 90). */
  azimuth: number;
  /** Unit vector towards the body in scene coordinates. */
  direction: Vec3;
  distanceKm: number;
  /** Visual magnitude. */
  magnitude: number;
  /** Illuminance at the top of the atmosphere on a surface facing the body, in lux. */
  illuminanceTOA: number;
}

export type PhaseName =
  | 'new' | 'waxing-crescent' | 'first-quarter' | 'waxing-gibbous'
  | 'full' | 'waning-gibbous' | 'last-quarter' | 'waning-crescent';

export interface MoonState extends BodyState {
  /** Sun–Moon–Earth angle in degrees: 0 = full, 180 = new. */
  phaseAngle: number;
  /** Fraction of the disc that is lit, 0–1. */
  illuminatedFraction: number;
  /** Moon's ecliptic longitude minus the Sun's, 0–360: 0 new, 90 first quarter, 180 full. */
  elongation: number;
  phaseName: PhaseName;
  waxing: boolean;
}

export interface Tithi {
  /** 1–30: 1–15 in the bright fortnight (Shukla), 16–30 in the dark fortnight (Krishna). */
  index: number;
  paksha: 'shukla' | 'krishna';
  /** e.g. "Ekadashi", "Purnima", "Amavasya". */
  name: string;
}

const DEG = Math.PI / 180;
const AU_KM = 149_597_870.7;

/** Illuminance in lux from a source of the given visual magnitude (m = −26.74 gives about 126,000 lux). */
export function illuminanceFromMagnitude(magnitude: number): number {
  return 10 ** (-0.4 * (magnitude + 13.99));
}

function observerFor(site: Site): Astronomy.Observer {
  return new Astronomy.Observer(site.lat, site.lon, site.elevation ?? 0);
}

function bodyState(body: Astronomy.Body, date: Date, observer: Astronomy.Observer): BodyState {
  const eq = Astronomy.Equator(body, date, observer, true, true);
  const geometric = Astronomy.Horizon(date, observer, eq.ra, eq.dec);
  const refracted = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  // Refraction lifts a body near the horizon by up to ~0.6°. Astronomy Engine keeps that lift
  // for bodies far below the horizon too, which would distort twilight, so fade it out
  // between 1° and 2° below the horizon.
  const w = Math.min(1, Math.max(0, geometric.altitude + 2));
  const altitude = geometric.altitude + (refracted.altitude - geometric.altitude) * w;
  const illum = Astronomy.Illumination(body, date);
  return {
    altitude,
    azimuth: geometric.azimuth,
    direction: directionFromAltAz(altitude, geometric.azimuth),
    distanceKm: eq.dist * AU_KM,
    magnitude: illum.mag,
    illuminanceTOA: illuminanceFromMagnitude(illum.mag),
  };
}

export function sunState(date: Date, site: Site): BodyState {
  return bodyState(Body.Sun, date, observerFor(site));
}

export function moonState(date: Date, site: Site): MoonState {
  const observer = observerFor(site);
  const base = bodyState(Body.Moon, date, observer);
  const illum = Astronomy.Illumination(Body.Moon, date);
  const elongation = Astronomy.MoonPhase(date);
  return {
    ...base,
    phaseAngle: illum.phase_angle,
    illuminatedFraction: illum.phase_fraction,
    elongation,
    phaseName: phaseNameFromElongation(elongation),
    waxing: elongation < 180,
  };
}

export function phaseNameFromElongation(elongation: number): PhaseName {
  const e = ((elongation % 360) + 360) % 360;
  const near = (target: number) => Math.abs(((e - target + 540) % 360) - 180) < 7.5;
  if (near(0)) return 'new';
  if (near(90)) return 'first-quarter';
  if (near(180)) return 'full';
  if (near(270)) return 'last-quarter';
  if (e < 90) return 'waxing-crescent';
  if (e < 180) return 'waxing-gibbous';
  if (e < 270) return 'waning-gibbous';
  return 'waning-crescent';
}

const TITHI_NAMES = [
  'Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami',
  'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi',
];

/**
 * A tithi is each 12° step of the Moon's elongation from the Sun. It depends only on the
 * difference of the two longitudes, so it is the same in sidereal and tropical reckoning.
 */
export function tithiFromElongation(elongation: number): Tithi {
  const e = ((elongation % 360) + 360) % 360;
  const index = Math.min(30, Math.floor(e / 12) + 1);
  const paksha = index <= 15 ? 'shukla' : 'krishna';
  const n = index <= 15 ? index : index - 15;
  const name = n === 15 ? (paksha === 'shukla' ? 'Purnima' : 'Amavasya') : TITHI_NAMES[n - 1];
  return { index, paksha, name };
}

export function tithiAt(date: Date): Tithi {
  return tithiFromElongation(Astronomy.MoonPhase(date));
}

// ---------------------------------------------------------------------------------------------
// Local time and named moments

/** UTC instant of local midnight at the start of `localDate` (YYYY-MM-DD) at the site. */
export function startOfLocalDay(localDate: string, site: Site): Date {
  const [y, m, d] = localDate.split('-').map(Number);
  const offset = site.utcOffsetMinutes ?? IST_OFFSET_MINUTES;
  return new Date(Date.UTC(y, m - 1, d) - offset * 60_000);
}

/** Local date (YYYY-MM-DD) and minutes after local midnight for an instant. */
export function toLocal(date: Date, site: Site): { date: string; minutes: number } {
  const offset = site.utcOffsetMinutes ?? IST_OFFSET_MINUTES;
  const shifted = new Date(date.getTime() + offset * 60_000);
  const iso = shifted.toISOString();
  return {
    date: iso.slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() + shifted.getUTCSeconds() / 60,
  };
}

export function fromLocal(localDate: string, minutes: number, site: Site): Date {
  return new Date(startOfLocalDay(localDate, site).getTime() + minutes * 60_000);
}

export type PresetId =
  | 'sunrise' | 'noon' | 'golden-hour' | 'sunset' | 'blue-hour' | 'full-moon-night' | 'new-moon-night';

export const PRESETS: { id: PresetId; label: string; description: string }[] = [
  { id: 'sunrise', label: 'Sunrise', description: 'Sun 1° above the eastern horizon' },
  { id: 'noon', label: 'Noon', description: 'Sun at its highest (local solar noon)' },
  { id: 'golden-hour', label: 'Golden hour', description: 'Evening sun 5° above the horizon' },
  { id: 'sunset', label: 'Sunset', description: 'Sun 1° above the western horizon' },
  { id: 'blue-hour', label: 'Blue hour', description: 'Sun 5° below the horizon after sunset' },
  { id: 'full-moon-night', label: 'Full-moon night', description: 'Next Purnima, with the Moon at its highest' },
  { id: 'new-moon-night', label: 'New-moon night', description: 'Next Amavasya, 9 pm, no Moon' },
];

/**
 * The instant for a named moment on (or, for moon nights, after the start of) a local date.
 * Returns null if it does not happen, which can only occur for sun events at polar latitudes.
 */
export function presetTime(preset: PresetId, localDate: string, site: Site): Date | null {
  const observer = observerFor(site);
  const dayStart = startOfLocalDay(localDate, site);
  const toDate = (t: Astronomy.AstroTime | null) => (t ? t.date : null);
  switch (preset) {
    case 'sunrise':
      return toDate(Astronomy.SearchAltitude(Body.Sun, observer, +1, dayStart, 1, 1));
    case 'noon':
      return Astronomy.SearchHourAngle(Body.Sun, observer, 0, dayStart, +1).time.date;
    case 'golden-hour':
      return toDate(Astronomy.SearchAltitude(Body.Sun, observer, -1, dayStart, 1, 5));
    case 'sunset':
      return toDate(Astronomy.SearchAltitude(Body.Sun, observer, -1, dayStart, 1, 1));
    case 'blue-hour':
      return toDate(Astronomy.SearchAltitude(Body.Sun, observer, -1, dayStart, 1, -5));
    case 'full-moon-night': {
      const full = Astronomy.SearchMoonPhase(180, dayStart, 35);
      if (!full) return null;
      // The Moon's highest point closest to the moment of full moon (around local midnight).
      return Astronomy.SearchHourAngle(Body.Moon, observer, 0, full.AddDays(-0.5), +1).time.date;
    }
    case 'new-moon-night': {
      const nm = Astronomy.SearchMoonPhase(0, dayStart, 35);
      if (!nm) return null;
      return fromLocal(toLocal(nm.date, site).date, 21 * 60, site);
    }
  }
}

export interface DayEvents {
  sunrise: Date | null;
  sunset: Date | null;
  solarNoon: Date;
  moonrise: Date | null;
  moonset: Date | null;
}

/** Standard rise and set times (upper limb on the horizon, with refraction) for a local date. */
export function dayEvents(localDate: string, site: Site): DayEvents {
  const observer = observerFor(site);
  const dayStart = startOfLocalDay(localDate, site);
  const at = (t: Astronomy.AstroTime | null) => (t ? t.date : null);
  return {
    sunrise: at(Astronomy.SearchRiseSet(Body.Sun, observer, +1, dayStart, 1)),
    sunset: at(Astronomy.SearchRiseSet(Body.Sun, observer, -1, dayStart, 1)),
    solarNoon: Astronomy.SearchHourAngle(Body.Sun, observer, 0, dayStart, +1).time.date,
    moonrise: at(Astronomy.SearchRiseSet(Body.Moon, observer, +1, dayStart, 1)),
    moonset: at(Astronomy.SearchRiseSet(Body.Moon, observer, -1, dayStart, 1)),
  };
}

/** Next exact full or new moon after an instant. */
export function nextMoonPhase(kind: 'full' | 'new', after: Date): Date | null {
  const t = Astronomy.SearchMoonPhase(kind === 'full' ? 180 : 0, after, 35);
  return t ? t.date : null;
}
