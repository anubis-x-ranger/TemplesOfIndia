// <temple-viewer>: a self-contained, embeddable temple viewer.
//
//   <temple-viewer src="/assets/test-temple/manifest.json" lat="19.887" lon="86.095"
//                  site-name="Konark" controls url-state></temple-viewer>
//
// Attributes
//   src         URL of an asset manifest.json (see pipeline/).
//   lat, lon    Where the sun and moon are computed for. Degrees.
//   site-name   Shown in the panel.
//   utc-offset  Minutes; default 330 (IST).
//   date, time  Initial local date (YYYY-MM-DD) and time (HH:MM). Default: now.
//   mode        "eye" (default) or "camera".
//   controls    Show the time and light controls.
//   url-state   Keep date, time, mode and camera in the page URL (#…), for sharing.
//   force-webgl Use the WebGL 2 backend even where WebGPU is available.
import {
  type PresetId, type Site, type SkyState, type ViewMode,
  IST_OFFSET_MINUTES, PRESETS, computeSky, fromLocal, presetTime, sunState, toLocal,
} from '@temples/sky';
import type { CameraState, TempleScene } from './scene.ts';
import { STYLES, TEMPLATE, formatInfo, formatTime, timelineGradient } from './ui.ts';

interface Manifest {
  id: string;
  notice?: string;
  lods: { file: string; bytes: number; triangles: number }[];
}

const DRAFT = { mapWidth: 48, mapHeight: 24, samples: 12 };
const FULL = { mapWidth: 96, mapHeight: 48, samples: 24 };
/** Sky time that passes per real second while playing: one hour. */
const PLAY_MINUTES_PER_SECOND = 60;

export class TempleViewerElement extends HTMLElement {
  static observedAttributes = ['lat', 'lon', 'site-name', 'utc-offset', 'mode', 'src'];

  private readonly root: ShadowRoot;
  private scene: TempleScene | null = null;
  private localDate = '';
  private minutes = 0;
  private mode: ViewMode = 'eye';
  private playing = false;
  private sky: SkyState | null = null;
  private fullSkyTimer = 0;
  private urlTimer = 0;
  private resizeObserver: ResizeObserver | null = null;
  private started = false;
  /** Set after a lost GPU device: WebGPU is not trusted again on this page. */
  private forceWebGL = false;
  private recoveries = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>${STYLES}</style>${TEMPLATE}`;
  }

  // -------------------------------------------------------------------------------------------
  // Lifecycle

  connectedCallback(): void {
    if (this.started) return;
    this.started = true;
    const now = toLocal(new Date(), this.site());
    this.localDate = this.getAttribute('date') ?? now.date;
    this.minutes = parseTime(this.getAttribute('time')) ?? Math.round(now.minutes);
    this.mode = this.getAttribute('mode') === 'camera' ? 'camera' : 'eye';
    const fromUrl = this.hasAttribute('url-state') ? readHash() : null;
    if (fromUrl?.get('date')) this.localDate = fromUrl.get('date')!;
    if (fromUrl?.get('t')) this.minutes = Number(fromUrl.get('t'));
    if (fromUrl?.get('mode') === 'camera' || fromUrl?.get('mode') === 'eye') this.mode = fromUrl.get('mode') as ViewMode;

    this.root.querySelector<HTMLElement>('.panel')!.hidden = !this.hasAttribute('controls');
    this.bindControls();
    this.syncControls();
    void this.start(fromUrl?.get('cam') ?? null);
  }

  disconnectedCallback(): void {
    this.resizeObserver?.disconnect();
    this.scene?.dispose();
    this.scene = null;
    this.started = false;
  }

  attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    if (!this.started || oldValue === value) return;
    if (name === 'mode') this.setMode(value === 'camera' ? 'camera' : 'eye');
    if (name === 'lat' || name === 'lon' || name === 'utc-offset' || name === 'site-name') {
      this.syncControls();
      this.updateSky(false);
    }
  }

  private async start(cameraParam: string | null): Promise<void> {
    const canvas = this.root.querySelector('canvas')!;
    this.setStatus('Starting 3D…');
    try {
      const { TempleScene } = await import('./scene.ts');
      this.scene = await TempleScene.create(canvas, { forceWebGL: this.forceWebGL || this.hasAttribute('force-webgl') });
    } catch (err) {
      this.setStatus('This browser cannot show 3D here. Try a recent Chrome, Edge, Safari or Firefox.', true);
      console.error(err);
      return;
    }
    const scene = this.scene;
    scene.onDeviceLost = () => this.recover();
    if (scene.isLost) {
      this.recover();
      return;
    }
    this.root.querySelector('.backend')!.textContent = scene.backend;
    this.dataset.backend = scene.backend;
    scene.setMode(this.mode);
    scene.onCameraChange = () => this.scheduleUrlUpdate();
    scene.onTick = (dt) => this.tick(dt);

    const stage = this.$<HTMLElement>('.stage');
    const panel = this.$<HTMLElement>('.panel');
    this.resizeObserver = new ResizeObserver(() => {
      scene.resize(Math.round(stage.clientWidth), Math.round(stage.clientHeight));
      // Keep the temple in the part of the canvas the panel does not cover.
      const covered = panel.hidden ? 0 : stage.getBoundingClientRect().bottom - panel.getBoundingClientRect().top;
      scene.setInsets(40, Math.max(0, covered));
    });
    this.resizeObserver.observe(stage);
    this.resizeObserver.observe(panel);
    this.updateSky(false);

    const src = this.getAttribute('src');
    if (src) await this.loadManifest(src);
    if (this.scene !== scene) return; // the device was lost while loading; recover() took over
    if (cameraParam) {
      const v = cameraParam.split(',').map(Number);
      if (v.length === 6 && v.every(Number.isFinite)) {
        scene.setCameraState({ position: [v[0], v[1], v[2]], target: [v[3], v[4], v[5]] });
      }
    }
    this.dataset.ready = 'true';
    this.dispatchEvent(new CustomEvent('ready', { detail: { backend: scene.backend } }));
  }

  /**
   * The GPU went away: a driver reset, the tab in the background too long on a phone, or
   * WebGPU failing on this device. Start again on a fresh canvas with WebGL 2, keeping the view.
   */
  private recover(): void {
    const old = this.scene;
    if (!old) return;
    if (this.recoveries >= 2) {
      this.setStatus('The graphics device stopped responding. Reload the page to try again.', true);
      return;
    }
    this.recoveries++;
    const camera = old.getCameraState();
    this.resizeObserver?.disconnect();
    this.scene = null;
    old.dispose();
    // A canvas keeps the kind of context it was first given, so WebGL 2 needs a new one.
    const canvas = this.root.querySelector('canvas')!;
    canvas.replaceWith(canvas.cloneNode(false));
    this.forceWebGL = true;
    delete this.dataset.ready;
    void this.start([...camera.position, ...camera.target].join(','));
  }

  private async loadManifest(src: string): Promise<void> {
    const scene = this.scene!;
    try {
      this.setStatus('Loading model…');
      const manifestUrl = new URL(src, location.href);
      const manifest = (await (await fetch(manifestUrl)).json()) as Manifest;
      const lod = manifest.lods[0];
      const notice = this.root.querySelector<HTMLElement>('.notice')!;
      notice.textContent = manifest.notice ?? '';
      notice.hidden = !manifest.notice;
      const sizeMb = (lod.bytes / 1_048_576).toFixed(1);
      const { triangles } = await scene.loadModel(new URL(lod.file, manifestUrl).href, (f) => {
        this.setStatus(Number.isFinite(f) ? `Loading model… ${Math.round(f * 100)}% of ${sizeMb} MB` : 'Loading model…');
      });
      if (this.scene !== scene) return;
      this.dataset.triangles = String(triangles);
      this.setStatus('');
    } catch (err) {
      if (this.scene !== scene) return; // lost the device mid-load; recover() is starting again
      this.setStatus('The model could not be loaded.', true);
      console.error(err);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Time and sky

  private site(): Site {
    return {
      lat: Number(this.getAttribute('lat') ?? 19.887444),
      lon: Number(this.getAttribute('lon') ?? 86.094596),
      utcOffsetMinutes: Number(this.getAttribute('utc-offset') ?? IST_OFFSET_MINUTES),
    };
  }

  /** The instant currently shown. */
  get date(): Date {
    return fromLocal(this.localDate, this.minutes, this.site());
  }

  /** Show a given local date and time. */
  setTime(localDate: string, minutes: number, draft = false): void {
    this.localDate = localDate;
    this.minutes = ((minutes % 1440) + 1440) % 1440;
    this.syncControls();
    this.updateSky(draft);
  }

  setInstant(date: Date): void {
    const l = toLocal(date, this.site());
    this.setTime(l.date, Math.round(l.minutes));
  }

  applyPreset(id: PresetId | 'now'): void {
    this.playing = false;
    if (id === 'now') return this.setInstant(new Date());
    const t = presetTime(id, this.localDate, this.site());
    if (t) this.setInstant(t);
  }

  setMode(mode: ViewMode): void {
    this.mode = mode;
    this.scene?.setMode(mode);
    this.syncControls();
    this.scheduleUrlUpdate();
  }

  /**
   * Recompute the sky. While something is being dragged or played, a coarse sky (a few ms)
   * keeps up with the pointer; the full-resolution sky follows once the motion stops.
   */
  private updateSky(draft: boolean): void {
    clearTimeout(this.fullSkyTimer);
    this.sky = computeSky(this.date, this.site(), draft ? DRAFT : FULL);
    this.scene?.setSky(this.sky);
    this.renderInfo();
    this.scheduleUrlUpdate();
    if (draft) this.fullSkyTimer = window.setTimeout(() => this.updateSky(false), 180);
  }

  private tick(dt: number): boolean {
    if (!this.playing) return false;
    let minutes = this.minutes + dt * PLAY_MINUTES_PER_SECOND;
    let date = this.localDate;
    if (minutes >= 1440) {
      minutes -= 1440;
      date = toLocal(fromLocal(date, 36 * 60, this.site()), this.site()).date;
      this.renderTimeline();
    }
    this.localDate = date;
    this.minutes = minutes;
    this.syncControls();
    this.updateSky(true);
    return true;
  }

  // -------------------------------------------------------------------------------------------
  // Controls

  private $<T extends Element>(selector: string): T {
    return this.root.querySelector<T>(selector)!;
  }

  private bindControls(): void {
    const slider = this.$<HTMLInputElement>('.time');
    slider.addEventListener('input', () => {
      this.playing = false;
      this.setTime(this.localDate, Number(slider.value), true);
    });
    slider.addEventListener('change', () => this.updateSky(false));
    const dateInput = this.$<HTMLInputElement>('.date');
    dateInput.addEventListener('change', () => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) this.setTime(dateInput.value, this.minutes);
    });
    this.$<HTMLButtonElement>('.play').addEventListener('click', () => {
      this.playing = !this.playing;
      this.syncControls();
      if (this.playing) this.scene?.requestRender();
      else this.updateSky(false);
    });
    for (const input of this.root.querySelectorAll<HTMLInputElement>('input[name="mode"]')) {
      input.addEventListener('change', () => this.setMode(input.value as ViewMode));
    }
    const presets = this.$<HTMLElement>('.presets');
    presets.innerHTML = [...PRESETS, { id: 'now', label: 'Now', description: 'The current time at the temple' }]
      .map((p) => `<button type="button" data-preset="${p.id}" title="${p.description}">${p.label}</button>`)
      .join('');
    presets.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-preset]');
      if (button) this.applyPreset(button.dataset.preset as PresetId | 'now');
    });
    this.$<HTMLButtonElement>('.collapse').addEventListener('click', () => {
      const panel = this.$<HTMLElement>('.panel');
      panel.classList.toggle('collapsed');
      this.$<HTMLButtonElement>('.collapse').setAttribute('aria-expanded', String(!panel.classList.contains('collapsed')));
    });
  }

  private lastTimelineKey = '';

  private syncControls(): void {
    this.$<HTMLInputElement>('.time').value = String(Math.round(this.minutes));
    this.$<HTMLInputElement>('.date').value = this.localDate;
    this.$<HTMLOutputElement>('.clock').textContent = `${formatTime(this.minutes)} IST`;
    this.$<HTMLElement>('.site-name').textContent = this.getAttribute('site-name') ?? '';
    const play = this.$<HTMLButtonElement>('.play');
    play.textContent = this.playing ? 'Pause' : 'Play';
    play.setAttribute('aria-pressed', String(this.playing));
    for (const input of this.root.querySelectorAll<HTMLInputElement>('input[name="mode"]')) input.checked = input.value === this.mode;
    this.renderTimeline();
  }

  /** Colour the time slider by what the sky does through the day: night, twilight, golden hour, day. */
  private renderTimeline(): void {
    const site = this.site();
    const key = `${this.localDate}|${site.lat}|${site.lon}`;
    if (key === this.lastTimelineKey) return;
    this.lastTimelineKey = key;
    const altitudes: number[] = [];
    for (let m = 0; m <= 1440; m += 20) altitudes.push(sunState(fromLocal(this.localDate, m, site), site).altitude);
    this.$<HTMLInputElement>('.time').style.setProperty('--timeline', timelineGradient(altitudes));
  }

  private renderInfo(): void {
    if (!this.sky) return;
    this.$<HTMLElement>('.info').innerHTML = formatInfo(this.sky);
  }

  private setStatus(text: string, error = false): void {
    const status = this.$<HTMLElement>('.status');
    status.textContent = text;
    status.hidden = text === '';
    status.classList.toggle('error', error);
  }

  // -------------------------------------------------------------------------------------------
  // Shareable URL

  private scheduleUrlUpdate(): void {
    if (!this.hasAttribute('url-state')) return;
    clearTimeout(this.urlTimer);
    this.urlTimer = window.setTimeout(() => {
      const params = readHash();
      params.set('date', this.localDate);
      params.set('t', String(Math.round(this.minutes)));
      params.set('mode', this.mode);
      const cam: CameraState | undefined = this.scene?.getCameraState();
      if (cam) params.set('cam', [...cam.position, ...cam.target].join(','));
      history.replaceState(null, '', `#${params.toString()}`);
    }, 300);
  }
}

function readHash(): URLSearchParams {
  return new URLSearchParams(location.hash.replace(/^#/, ''));
}

function parseTime(value: string | null): number | null {
  const m = value?.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
