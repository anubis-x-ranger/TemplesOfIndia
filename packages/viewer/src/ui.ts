// Markup, styles and text formatting for the viewer's control panel.
import type { SkyState } from '@temples/sky';

export const TEMPLATE = /* html */ `
<div class="stage"><canvas aria-label="3D view of the temple. Drag to orbit, scroll or pinch to zoom, right-drag or two-finger drag to pan."></canvas></div>
<div class="badges"><span class="notice" hidden></span><span class="backend" title="Graphics backend in use"></span></div>
<div class="status" role="status" aria-live="polite" hidden></div>
<section class="panel" aria-label="Time and light">
  <div class="row head">
    <strong class="site-name"></strong>
    <output class="clock" aria-live="off"></output>
    <button class="collapse" type="button" aria-expanded="true" title="Hide or show the controls">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span class="sr">Toggle controls</span>
    </button>
  </div>
  <div class="body">
    <label class="slider"><span class="sr">Time of day</span><input class="time" type="range" min="0" max="1439" step="1"></label>
    <div class="ticks" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
    <div class="row">
      <label class="date-label"><span class="sr">Date</span><input class="date" type="date" min="0001-01-01" max="2999-12-31"></label>
      <button class="play" type="button" aria-pressed="false">Play</button>
      <fieldset class="modes">
        <legend class="sr">How to show the night</legend>
        <label title="What a person standing there would see: night stays dark and colourless"><input type="radio" name="mode" value="eye"><span>Eye</span></label>
        <label title="A long-exposure photograph: night looks bright and colourful"><input type="radio" name="mode" value="camera"><span>Camera</span></label>
      </fieldset>
    </div>
    <div class="presets" role="group" aria-label="Moments"></div>
    <p class="info"></p>
  </div>
</section>`;

export const STYLES = /* css */ `
:host { display: block; position: relative; overflow: hidden; background: #0b0d12; color: #f3efe6;
  font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif; color-scheme: dark; min-height: 320px; }
.stage { position: absolute; inset: 0; }
canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.badges { position: absolute; top: 10px; left: 10px; display: flex; gap: 6px; flex-wrap: wrap; pointer-events: none; }
.badges span { background: rgba(12, 14, 20, 0.66); backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,0.12);
  padding: 3px 9px; border-radius: 999px; font-size: 12px; }
.notice { color: #ffd59a; }
.backend:empty { display: none; }
.status { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(12,14,20,0.8);
  padding: 10px 16px; border-radius: 10px; font-size: 14px; text-align: center; max-width: 80%; }
.status.error { color: #ffb4a8; }
.panel { position: absolute; left: 12px; right: 12px; bottom: 12px; margin: 0 auto; max-width: 760px; box-sizing: border-box;
  background: rgba(14, 16, 23, 0.74); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 10px 14px 12px; }
.panel[hidden] { display: none; }
.row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.head { justify-content: space-between; }
.head .clock { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 15px; }
.site-name { font-weight: 600; }
.collapse { background: none; border: 0; color: inherit; padding: 4px; border-radius: 6px; cursor: pointer; display: grid; }
.collapsed .collapse svg { transform: rotate(180deg); }
.collapsed .body { display: none; }
.body { margin-top: 6px; }
.slider { display: block; }
.time { -webkit-appearance: none; appearance: none; width: 100%; height: 14px; margin: 6px 0 0; border-radius: 7px;
  background: var(--timeline, linear-gradient(90deg, #0c1024, #8fc6ec, #0c1024)); cursor: pointer; }
.time::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; border-radius: 50%; background: #fff;
  border: 3px solid #f0b35a; box-shadow: 0 1px 4px rgba(0,0,0,0.5); }
.time::-moz-range-thumb { width: 18px; height: 18px; border-radius: 50%; background: #fff; border: 3px solid #f0b35a; }
.ticks { display: flex; justify-content: space-between; font-size: 10.5px; opacity: 0.55; margin: 2px 2px 8px; font-variant-numeric: tabular-nums; }
input.date { background: rgba(255,255,255,0.08); color: inherit; border: 1px solid rgba(255,255,255,0.16); border-radius: 8px;
  padding: 5px 8px; font: inherit; }
button.play, .presets button { background: rgba(255,255,255,0.08); color: inherit; border: 1px solid rgba(255,255,255,0.16);
  border-radius: 999px; padding: 6px 13px; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
button.play[aria-pressed="true"] { background: #f0b35a; color: #1b1407; border-color: #f0b35a; }
button:hover { background: rgba(255,255,255,0.16); }
button:focus-visible, input:focus-visible, .modes label:focus-within { outline: 2px solid #f0b35a; outline-offset: 2px; }
.modes { display: inline-flex; border: 1px solid rgba(255,255,255,0.16); border-radius: 999px; padding: 2px; margin: 0; }
.modes label { position: relative; cursor: pointer; }
.modes input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
.modes span { display: block; padding: 4px 12px; border-radius: 999px; font-size: 13px; }
.modes input:checked + span { background: #f3efe6; color: #121418; }
.presets { display: flex; gap: 6px; margin-top: 10px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
.presets::-webkit-scrollbar { display: none; }
.info { margin: 10px 0 0; font-size: 12.5px; opacity: 0.86; font-variant-numeric: tabular-nums; }
.info b { font-weight: 600; }
@media (max-width: 540px) {
  .panel { left: 8px; right: 8px; bottom: 8px; padding: 8px 10px 10px; }
  .info { font-size: 12px; }
}
@media (prefers-reduced-transparency: reduce) { .panel, .badges span { backdrop-filter: none; background: #12141b; } }
`;

export function formatTime(minutes: number): string {
  const m = Math.round(minutes) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function formatLux(lux: number): string {
  if (lux >= 100) return Math.round(lux).toLocaleString('en-IN');
  if (lux >= 1) return lux.toFixed(1);
  return lux.toPrecision(2);
}

const PHASE_WORDS: Record<string, string> = {
  'new': 'new moon', 'waxing-crescent': 'waxing crescent', 'first-quarter': 'first quarter',
  'waxing-gibbous': 'waxing gibbous', 'full': 'full moon', 'waning-gibbous': 'waning gibbous',
  'last-quarter': 'last quarter', 'waning-crescent': 'waning crescent',
};

export function formatInfo(sky: SkyState): string {
  const { sun, moon, tithi } = sky;
  const sunText = sun.altitude > -0.8
    ? `Sun <b>${sun.altitude.toFixed(0)}°</b> high, bearing ${sun.azimuth.toFixed(0)}°`
    : `Sun ${Math.abs(sun.altitude).toFixed(0)}° below the horizon`;
  const lit = `${Math.round(moon.illuminatedFraction * 100)}% lit`;
  const moonText = moon.altitude > 0
    ? `Moon <b>${lit}</b>, ${PHASE_WORDS[moon.phaseName]}, ${moon.altitude.toFixed(0)}° high`
    : `Moon below the horizon (${lit}, ${PHASE_WORDS[moon.phaseName]})`;
  const paksha = tithi.paksha === 'shukla' ? 'Shukla' : 'Krishna';
  return `${sunText} · ${moonText} · <b>${paksha} ${tithi.name}</b> · ${formatLux(sky.horizontalIlluminance)} lux on the ground`;
}

const TIMELINE_ANCHORS: [number, [number, number, number]][] = [
  [-18, [12, 16, 36]], [-12, [26, 33, 71]], [-6, [52, 64, 122]], [-2, [138, 90, 143]],
  [1, [233, 138, 79]], [5, [240, 179, 90]], [12, [143, 198, 236]], [90, [159, 208, 242]],
];

function skyColour(altitude: number): string {
  const a = Math.max(-18, Math.min(90, altitude));
  for (let i = 0; i < TIMELINE_ANCHORS.length - 1; i++) {
    const [a0, c0] = TIMELINE_ANCHORS[i];
    const [a1, c1] = TIMELINE_ANCHORS[i + 1];
    if (a <= a1) {
      const t = (a - a0) / (a1 - a0);
      return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * t)).join(' ')})`;
    }
  }
  return 'rgb(159 208 242)';
}

/** CSS gradient for the time slider from sun altitudes sampled evenly over the day. */
export function timelineGradient(altitudes: number[]): string {
  const stops = altitudes.map((alt, i) => `${skyColour(alt)} ${((i / (altitudes.length - 1)) * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
