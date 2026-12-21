import * as Astronomy from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import {
  computeSky, dayEvents, directionFromAltAz, displayEv, ev100FromIlluminance, exposureFromEv100,
  fromLocal, luminance, moonState, nextMoonPhase, phaseNameFromElongation, presetTime, sunState,
  tithiAt, tithiFromElongation, toLocal, transmittanceToSpace, vFromElevation, elevationFromV,
} from '../src/index.ts';

const konark = { lat: 19.887444, lon: 86.094596 };
const hours = (d: Date, site = konark) => toLocal(d, site).minutes / 60;

describe('scene coordinates', () => {
  it('maps azimuth and altitude to +X east, +Y up, -Z north', () => {
    const close = (v: number[], w: number[]) => v.forEach((x, i) => expect(x).toBeCloseTo(w[i], 6));
    close(directionFromAltAz(0, 0), [0, 0, -1]);
    close(directionFromAltAz(0, 90), [1, 0, 0]);
    close(directionFromAltAz(0, 180), [0, 0, 1]);
    close(directionFromAltAz(90, 0), [0, 1, 0]);
  });
});

describe('local time', () => {
  it('round-trips IST', () => {
    const d = fromLocal('2027-03-21', 6 * 60 + 30, konark);
    expect(d.toISOString()).toBe('2027-03-21T01:00:00.000Z');
    expect(toLocal(d, konark)).toEqual({ date: '2027-03-21', minutes: 390 });
  });
});

describe('sun', () => {
  it('rises in the east near 6 am IST at Konark on the March equinox', () => {
    const { sunrise, sunset } = dayEvents('2027-03-21', konark);
    expect(hours(sunrise!)).toBeGreaterThan(5.6);
    expect(hours(sunrise!)).toBeLessThan(6.2);
    expect(hours(sunset!)).toBeGreaterThan(17.6);
    expect(hours(sunset!)).toBeLessThan(18.2);
    const s = sunState(sunrise!, konark);
    expect(s.azimuth).toBeGreaterThan(85);
    expect(s.azimuth).toBeLessThan(95);
    expect(s.direction[0]).toBeGreaterThan(0.99);
  });

  it('culminates at 90° − latitude at the equinox', () => {
    const noon = presetTime('noon', '2027-03-21', konark)!;
    expect(sunState(noon, konark).altitude).toBeCloseTo(90 - konark.lat, 0);
  });

  it('gives about 126,000 lux at the top of the atmosphere', () => {
    const e = sunState(new Date('2027-03-21T06:00:00Z'), konark).illuminanceTOA;
    expect(e).toBeGreaterThan(115_000);
    expect(e).toBeLessThan(135_000);
  });
});

describe('moon', () => {
  it('finds a known full moon (13 January 2025, 22:27 UTC)', () => {
    const t = nextMoonPhase('full', new Date('2025-01-10T00:00:00Z'))!;
    expect(Math.abs(t.getTime() - Date.parse('2025-01-13T22:27:00Z'))).toBeLessThan(15 * 60_000);
  });

  it('is about a quarter lux when full, and a half moon gives ~10% of that, not 50%', () => {
    const full = nextMoonPhase('full', new Date('2027-01-01T00:00:00Z'))!;
    const fullMoon = moonState(full, konark);
    expect(fullMoon.illuminanceTOA).toBeGreaterThan(0.15);
    expect(fullMoon.illuminanceTOA).toBeLessThan(0.4);
    expect(fullMoon.phaseName).toBe('full');
    const firstQuarter = Astronomy.SearchMoonPhase(90, new Date(full.getTime() - 10 * 86_400_000), 10)!.date;
    const quarter = moonState(firstQuarter, konark);
    expect(quarter.phaseName).toBe('first-quarter');
    const ratio = quarter.illuminanceTOA / fullMoon.illuminanceTOA;
    expect(ratio).toBeGreaterThan(0.05);
    expect(ratio).toBeLessThan(0.2);
  });

  it('names phases from elongation', () => {
    expect(phaseNameFromElongation(2)).toBe('new');
    expect(phaseNameFromElongation(45)).toBe('waxing-crescent');
    expect(phaseNameFromElongation(135)).toBe('waxing-gibbous');
    expect(phaseNameFromElongation(225)).toBe('waning-gibbous');
    expect(phaseNameFromElongation(359)).toBe('new');
  });
});

describe('tithi', () => {
  it('counts 12° steps of elongation', () => {
    expect(tithiFromElongation(0.5)).toEqual({ index: 1, paksha: 'shukla', name: 'Pratipada' });
    expect(tithiFromElongation(125)).toEqual({ index: 11, paksha: 'shukla', name: 'Ekadashi' });
    expect(tithiFromElongation(179)).toEqual({ index: 15, paksha: 'shukla', name: 'Purnima' });
    expect(tithiFromElongation(181)).toEqual({ index: 16, paksha: 'krishna', name: 'Pratipada' });
    expect(tithiFromElongation(359)).toEqual({ index: 30, paksha: 'krishna', name: 'Amavasya' });
  });

  it('changes from Purnima to Krishna Pratipada at the moment of full moon', () => {
    const full = nextMoonPhase('full', new Date('2027-01-01T00:00:00Z'))!;
    expect(tithiAt(new Date(full.getTime() - 3_600_000)).name).toBe('Purnima');
    expect(tithiAt(new Date(full.getTime() + 3_600_000))).toMatchObject({ paksha: 'krishna', name: 'Pratipada' });
  });
});

describe('presets', () => {
  it('put the sun where each preset says (geometric altitude; refraction lifts it ~0.4° near the horizon)', () => {
    const day = '2027-03-21';
    expect(sunState(presetTime('sunrise', day, konark)!, konark).altitude).toBeCloseTo(1, 0);
    expect(sunState(presetTime('golden-hour', day, konark)!, konark).altitude).toBeCloseTo(5, 0);
    expect(sunState(presetTime('blue-hour', day, konark)!, konark).altitude).toBeCloseTo(-5, 0);
    expect(hours(presetTime('sunset', day, konark)!)).toBeGreaterThan(17);
  });

  it('full-moon night has the full moon high in a dark sky', () => {
    const t = presetTime('full-moon-night', '2027-03-01', konark)!;
    expect(moonState(t, konark).altitude).toBeGreaterThan(40);
    expect(sunState(t, konark).altitude).toBeLessThan(-18);
    expect(moonState(t, konark).illuminatedFraction).toBeGreaterThan(0.97);
  });

  it('new-moon night has neither sun nor moon', () => {
    const t = presetTime('new-moon-night', '2027-03-01', konark)!;
    expect(sunState(t, konark).altitude).toBeLessThan(-18);
    expect(moonState(t, konark).altitude).toBeLessThan(0);
  });
});

describe('atmosphere', () => {
  it('lets most light through at the zenith and almost none at the horizon', () => {
    const zenith = transmittanceToSpace(1);
    expect(luminance(zenith)).toBeGreaterThan(0.7);
    expect(luminance(zenith)).toBeLessThan(0.9);
    expect(luminance(transmittanceToSpace(0.0))).toBeLessThan(0.01);
    expect(transmittanceToSpace(-0.1)).toEqual([0, 0, 0]);
  });

  it('reddens low sunlight', () => {
    const t = transmittanceToSpace(Math.sin(5 * Math.PI / 180));
    expect(t[0] / t[2]).toBeGreaterThan(3);
  });

  it('maps elevation to texture rows and back', () => {
    for (const e of [-1.2, -0.1, 0, 0.05, 0.7, 1.5]) expect(elevationFromV(vFromElevation(e))).toBeCloseTo(e, 9);
  });
});

describe('computeSky', () => {
  const noon = computeSky(presetTime('noon', '2027-03-21', konark)!, konark);
  const fullMoon = computeSky(presetTime('full-moon-night', '2027-03-01', konark)!, konark);
  const newMoon = computeSky(presetTime('new-moon-night', '2027-03-01', konark)!, konark);
  const twilight = computeSky(presetTime('blue-hour', '2027-03-21', konark)!, konark);

  it('gives a realistic clear noon: ~100 klux, 10–30% of it from the sky', () => {
    expect(noon.horizontalIlluminance).toBeGreaterThan(80_000);
    expect(noon.horizontalIlluminance).toBeLessThan(130_000);
    const skyShare = luminance(noon.skyIrradianceRGB) / noon.horizontalIlluminance;
    expect(skyShare).toBeGreaterThan(0.1);
    expect(skyShare).toBeLessThan(0.3);
    expect(noon.meteredEv100).toBeGreaterThan(14.5);
    expect(noon.meteredEv100).toBeLessThan(16);
  });

  it('has a blue noon sky', () => {
    const { width, height, data } = noon.map;
    const o = ((height - 1) * width) * 4;
    expect(data[o + 2]).toBeGreaterThan(data[o]);
  });

  it('gives about 0.1–0.3 lux under a full moon and far less on a new-moon night', () => {
    expect(fullMoon.horizontalIlluminance).toBeGreaterThan(0.1);
    expect(fullMoon.horizontalIlluminance).toBeLessThan(0.35);
    expect(fullMoon.meteredEv100).toBeCloseTo(-3.4, 0);
    expect(newMoon.horizontalIlluminance).toBeLessThan(0.005);
  });

  it('keeps twilight between night and day', () => {
    expect(twilight.horizontalIlluminance).toBeGreaterThan(1);
    expect(twilight.horizontalIlluminance).toBeLessThan(200);
    expect(twilight.sun.direct).toBe(0);
  });

  it('produces a finite, non-negative sky map', () => {
    for (const s of [noon, fullMoon, newMoon, twilight]) {
      for (const v of s.map.data) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('exposure', () => {
  it('meters 100 klux at about EV 15.3', () => {
    expect(ev100FromIlluminance(100_000)).toBeCloseTo(15.29, 1);
    expect(exposureFromEv100(0)).toBeCloseTo(1 / 1.2, 6);
  });

  it('renders a grey card in daylight at 18%, as a camera would', () => {
    const lux = 100_000;
    const greyCard = (0.18 * lux) / Math.PI;
    for (const mode of ['eye', 'camera'] as const) {
      expect(greyCard * exposureFromEv100(displayEv(ev100FromIlluminance(lux), mode))).toBeCloseTo(0.18, 3);
    }
  });

  it('keeps night darker for the eye than for the camera', () => {
    expect(displayEv(15, 'eye')).toBe(displayEv(15, 'camera'));
    expect(displayEv(-3.4, 'eye')).toBeGreaterThan(displayEv(-3.4, 'camera'));
  });
});
