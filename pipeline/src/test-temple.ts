// A procedurally generated stand-in temple for testing the viewer and the asset pipeline.
//
// It is NOT a model of any real building. It borrows the general massing of an Odishan
// (Kalinga) temple: a curvilinear sanctum tower (rekha deul) with projecting offsets (rathas),
// a stepped pyramidal hall (pidha deul), a raised platform (jagati) and four corner shrines,
// so that light and shadow behave like they would on real stone: deep horizontal mouldings,
// vertical offsets, and a tall tower that casts long shadows.
//
// Coordinates follow the project convention: +X east, +Y up, −Z north, metres.
// The temple faces east, as many temples do.

export type V3 = [number, number, number];
type V2 = [number, number]; // (x, z)

export interface MeshData {
  name: string;
  material: MaterialName;
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

export type MaterialName = 'sandstone' | 'laterite' | 'void';

/**
 * Linear-RGB base colours and roughness, stored on the glTF materials. Vertex colours (COLOR_0)
 * only multiply these, by 0.6–1, so the colour can be changed in one place in Blender.
 */
export const MATERIALS: Record<MaterialName, { color: V3; roughness: number }> = {
  sandstone: { color: [0.4, 0.293, 0.194], roughness: 0.88 },
  laterite: { color: [0.275, 0.152, 0.095], roughness: 0.92 },
  void: { color: [0.02, 0.018, 0.016], roughness: 1 },
};

// Deterministic pseudo-random numbers, so every build produces identical bytes.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

class MeshBuilder {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  private readonly name: string;
  private readonly material: MaterialName;

  constructor(name: string, material: MaterialName) {
    this.name = name;
    this.material = material;
  }

  private vertex(p: V3, n: V3, c: V3): number {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.colors.push(c[0], c[1], c[2]);
    return this.positions.length / 3 - 1;
  }

  /** A flat quad a-b-c-d (in loop order), wound so its face points along `outward`. */
  quad(a: V3, b: V3, c: V3, d: V3, outward: V3, color: V3): void {
    let n = cross(sub(c, a), sub(d, b));
    if (Math.hypot(n[0], n[1], n[2]) < 1e-9) return;
    if (dot(n, outward) < 0) {
      [b, d] = [d, b];
      n = [-n[0], -n[1], -n[2]];
    }
    n = normalize(n);
    const i = this.vertex(a, n, color);
    this.vertex(b, n, color);
    this.vertex(c, n, color);
    this.vertex(d, n, color);
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  box(min: V3, max: V3, color: V3): void {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], color);
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], color);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color);
    this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], color);
  }

  /**
   * A shared-vertex grid with smooth normals, for round parts. grid[row][col], cols wrap.
   * `outward(row, col)` gives the rough direction the face between rows row..row+1 faces.
   */
  smoothGrid(grid: V3[][], color: V3, outward: (row: number, col: number) => V3): void {
    const rows = grid.length;
    const cols = grid[0].length;
    const acc: V3[][] = grid.map((r) => r.map(() => [0, 0, 0] as V3));
    const faces: [number, number, number, number][] = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols; c++) faces.push([r, c, r + 1, (c + 1) % cols]);
    }
    const orient: boolean[] = [];
    for (const [r, c, r1, c1] of faces) {
      const a = grid[r][c], b = grid[r][c1], cc = grid[r1][c1], d = grid[r1][c];
      const n = cross(sub(cc, a), sub(d, b));
      const flip = dot(n, outward(r, c)) < 0;
      orient.push(flip);
      const nn: V3 = flip ? [-n[0], -n[1], -n[2]] : n;
      for (const [rr, cc2] of [[r, c], [r, c1], [r1, c1], [r1, c]] as const) {
        acc[rr][cc2][0] += nn[0]; acc[rr][cc2][1] += nn[1]; acc[rr][cc2][2] += nn[2];
      }
    }
    const index: number[][] = grid.map((row, r) => row.map((p, c) => this.vertex(p, normalize(acc[r][c]), color)));
    faces.forEach(([r, c, r1, c1], f) => {
      const a = index[r][c], b = index[r][c1], cc = index[r1][c1], d = index[r1][c];
      if (orient[f]) this.indices.push(a, d, cc, a, cc, b);
      else this.indices.push(a, b, cc, a, cc, d);
    });
  }

  build(): MeshData {
    return {
      name: this.name, material: this.material,
      positions: this.positions, normals: this.normals, colors: this.colors, indices: this.indices,
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Plans and profiles

/**
 * Square plan with projecting offsets (rathas) on every side, counter-clockwise in (x, z).
 * `segments` run from the corner towards the middle of a side: [length, projection].
 */
function rathaPlan(half: number, segments: [number, number][]): V2[] {
  // One half-side from corner to centre, as (t along side, depth) breakpoints.
  const halfSide: [number, number][] = [];
  let t = half;
  for (const [len, depth] of segments) {
    halfSide.push([t, depth], [t - len, depth]);
    t -= len;
  }
  // Full side from t = -half to +half.
  const side: [number, number][] = [
    ...halfSide.map(([tt, d]) => [-tt, d] as [number, number]),
    ...halfSide.slice().reverse().map(([tt, d]) => [tt, d] as [number, number]),
  ];
  const sides: [V2, V2][] = [
    [[1, 0], [0, 1]],
    [[0, 1], [-1, 0]],
    [[-1, 0], [0, -1]],
    [[0, -1], [1, 0]],
  ];
  const pts: V2[] = [];
  for (const [n, tan] of sides) {
    side.forEach(([tt, d], i) => {
      if (i === 0) return; // shared with the previous side's last point
      pts.push([n[0] * (half + d) + tan[0] * tt, n[1] * (half + d) + tan[1] * tt]);
    });
  }
  // Remove consecutive duplicates.
  return pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9;
  });
}

function circlePlan(n: number, ribs = 0, ribDepth = 0): V2[] {
  const pts: V2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + (ribs ? ribDepth * Math.cos(ribs * a) : 0);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

/** A vertical profile as (scale, height) points, built from mouldings. */
class Profile {
  readonly pts: [number, number][] = [];
  y: number;
  s: number;
  constructor(s: number, y = 0) {
    this.s = s;
    this.y = y;
    this.pts.push([s, y]);
  }
  /** Step horizontally to a new scale, then rise vertically. */
  band(s: number, h: number): this {
    if (s !== this.s) this.pts.push([s, this.y]);
    this.s = s;
    this.y += h;
    this.pts.push([s, this.y]);
    return this;
  }
  bands(list: [number, number][]): this {
    for (const [s, h] of list) this.band(s, h);
    return this;
  }
  /** A sloped segment. */
  slope(s: number, h: number): this {
    this.s = s;
    this.y += h;
    this.pts.push([s, this.y]);
    return this;
  }
}

/** A per-course vertex colour: a multiplier of the material colour, never above 1. */
function tint(rand: () => number, shade = 1): V3 {
  const j = (1 - rand() * 0.12) * shade;
  const warm = rand() * 0.05;
  return [j, j * (1 - warm / 2), j * (1 - warm)];
}

/**
 * Extrude a plan along a profile with flat faces. Each course of the profile gets its own
 * slight colour variation; recessed courses and undersides are darkened a little, a cheap
 * stand-in for the ambient occlusion a real scan bake would provide.
 */
function latheFlat(
  mesh: MeshBuilder, plan: V2[], profile: [number, number][], at: V3,
  rand: () => number, mode: 'scale' | 'offset' = 'scale',
): void {
  const place = (p: V2, v: number, y: number): V3 => mode === 'scale'
    ? [at[0] + p[0] * v, at[1] + y, at[2] + p[1] * v]
    : [at[0] + p[0] + Math.sign(p[0]) * v, at[1] + y, at[2] + p[1] + Math.sign(p[1]) * v];
  const vertical = profile.map((p, k) => k > 0 && profile[k - 1][0] === p[0] && profile[k - 1][1] !== p[1]);
  for (let k = 0; k < profile.length - 1; k++) {
    const [s0, y0] = profile[k];
    const [s1, y1] = profile[k + 1];
    const dy = y1 - y0;
    const ds = s1 - s0;
    if (Math.abs(dy) < 1e-9 && Math.abs(ds) < 1e-9) continue;
    // Shade: recessed vertical courses (narrower than their neighbours) and undersides.
    let shade = 1;
    if (vertical[k + 1]) {
      const prevS = profile.slice(0, k).reverse().find((p) => p[0] !== s0)?.[0] ?? s0;
      const nextS = profile.slice(k + 2).find((p) => p[0] !== s0)?.[0] ?? s0;
      if (s0 < prevS && s0 < nextS) shade = 0.8;
    }
    if (Math.abs(dy) < 1e-9 && ds > 0) shade = 0.7;
    const color = tint(rand, shade);
    for (let i = 0; i < plan.length; i++) {
      const o0 = plan[i];
      const o1 = plan[(i + 1) % plan.length];
      const e: V2 = [o1[0] - o0[0], o1[1] - o0[1]];
      const out2 = normalize([e[1], 0, -e[0]]);
      const r = Math.hypot((o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2);
      const outward: V3 = normalize([out2[0] * dy, -ds * r, out2[2] * dy]);
      mesh.quad(place(o0, s0, y0), place(o1, s0, y0), place(o1, s1, y1), place(o0, s1, y1), outward, color);
    }
  }
}

function latheSmooth(mesh: MeshBuilder, plan: V2[], profile: [number, number][], at: V3, radius: number, color: V3): void {
  const grid = profile.map(([s, y]) => plan.map(([x, z]) => [at[0] + x * s * radius, at[1] + y, at[2] + z * s * radius] as V3));
  mesh.smoothGrid(grid, color, (row, col) => {
    const [s0, y0] = profile[row];
    const [s1, y1] = profile[row + 1];
    const [x, z] = plan[col];
    const len = Math.hypot(x, z) || 1;
    return [(x / len) * (y1 - y0), -(s1 - s0) * radius, (z / len) * (y1 - y0)];
  });
}

// ---------------------------------------------------------------------------------------------
// Temple parts

/** Amalaka (ribbed crowning disc), kalasha (pot finial) and a short spike, from height y. */
function crown(mesh: MeshBuilder, at: V3, radius: number, color: V3): number {
  let y = at[1];
  const amalaka: [number, number][] = [];
  const h = radius * 0.62;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    amalaka.push([0.25 + 0.75 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)), y + t * h]);
  }
  latheSmooth(mesh, circlePlan(96, 24, 0.07), amalaka, [at[0], 0, at[2]], radius, color);
  y += h;
  const k = radius * 0.42;
  const kalasha: [number, number][] = [
    [0.55, y], [0.45, y + 0.1 * k], [0.6, y + 0.3 * k], [0.75, y + 0.55 * k], [0.6, y + 0.85 * k],
    [0.32, y + 1.05 * k], [0.28, y + 1.25 * k], [0.45, y + 1.35 * k], [0.12, y + 1.6 * k], [0.06, y + 2.4 * k], [0, y + 2.6 * k],
  ];
  latheSmooth(mesh, circlePlan(32), kalasha, [at[0], 0, at[2]], radius * 0.5, color);
  return y + 2.6 * k;
}

const PABHAGA: [number, number][] = [[1.1, 0.45], [1.04, 0.25], [1.08, 0.3], [1.02, 0.2], [1.06, 0.4]];

/** Rekha deul: a sanctum with a curvilinear tower. Returns the top height. */
function rekhaDeul(mesh: MeshBuilder, at: V3, half: number, height: number, rand: () => number): number {
  const k = half / 5.5; // all mouldings scale with the shrine
  const plan = rathaPlan(half, [
    [half * 0.26, 0], [0.12 * k, -0.15 * k], [half * 0.26, 0.35 * k], [0.12 * k, -0.15 * k], [half * 0.36, 0.7 * k],
  ].map(([l, d]) => [l, d] as [number, number]).filter(([l]) => l > 0));

  const p = new Profile(PABHAGA[0][0])
    .bands(PABHAGA.map(([s, h]) => [s, h * k]))
    .band(1.0, 3.2 * k)
    .bands([[1.04, 0.15 * k], [1.0, 0.15 * k], [1.04, 0.15 * k], [1.0, 0.15 * k]])
    .band(1.0, 2.4 * k)
    .bands([[1.05, 0.25 * k], [1.08, 0.3 * k], [1.03, 0.25 * k]]);

  // Gandi: the curving tower, in courses of stone.
  const gandiStart = p.y;
  const gandiEnd = height - 4.2 * k;
  const course = Math.max(0.5 * k, 0.32);
  const courses = Math.max(4, Math.round((gandiEnd - gandiStart) / course));
  for (let i = 0; i < courses; i++) {
    const t = i / courses;
    const s = 1 - 0.44 * t ** 2.1;
    const h = (gandiEnd - gandiStart) / courses;
    if (i % 5 === 4) p.bands([[s * 1.05, h * 0.55], [s * 0.96, h * 0.45]]);
    else p.bands([[s * 1.015, h * 0.76], [s * 0.985, h * 0.24]]);
  }
  // Beki: the recessed neck under the amalaka.
  p.bands([[0.5, 0.25 * k], [0.42, 0.7 * k]]);
  latheFlat(mesh, plan, p.pts, at, rand);
  return crown(mesh, [at[0], at[1] + p.y, at[2]], half * 0.66, tint(rand));
}

/** Pidha deul: a hall with a stepped pyramidal roof. Returns the top height. */
function pidhaDeul(mesh: MeshBuilder, at: V3, half: number, rand: () => number): number {
  const k = half / 6.5;
  const plan = rathaPlan(half, [[half * 0.35, 0], [0.12 * k, -0.12 * k], [half * 0.65 - 0.12 * k, 0.5 * k]]);
  const p = new Profile(PABHAGA[0][0])
    .bands(PABHAGA.map(([s, h]) => [s, h * k]))
    .band(1.0, 2.6 * k)
    .bands([[1.04, 0.15 * k], [1.0, 0.15 * k], [1.04, 0.15 * k]])
    .band(1.0, 1.95 * k)
    .bands([[1.06, 0.25 * k], [1.1, 0.35 * k]]);
  // Pidhas: projecting tiers in three groups (potalas) separated by recessed necks (kanthi).
  let s = 1.06;
  for (let group = 0; group < 3; group++) {
    for (let tier = 0; tier < 4 - group; tier++) {
      p.band(s, 0.42 * k).slope(s - 0.05, 0.14 * k).band(s - 0.09, 0.2 * k);
      s -= 0.085;
    }
    p.band(s - 0.12, 0.55 * k);
    s -= 0.05;
  }
  p.bands([[s * 0.8, 0.3 * k]]);
  latheFlat(mesh, plan, p.pts, at, rand);
  // Ghanta: the bell-shaped crown, then amalaka and kalasha.
  const y0 = at[1] + p.y;
  const r = half * s * 0.95;
  const bell: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    bell.push([0.28 + 0.72 * (1 - t) ** 1.4 * (1 + 0.25 * Math.sin(Math.PI * t)), y0 + t * 2.4 * k]);
  }
  latheSmooth(mesh, circlePlan(48), bell, [at[0], 0, at[2]], r, tint(rand));
  return crown(mesh, [at[0], y0 + 2.4 * k, at[2]], r * 0.55, tint(rand));
}

export interface TempleModel {
  meshes: MeshData[];
  /** Height of the tallest finial above the ground, metres. */
  height: number;
  /** Axis-aligned bounds, metres. */
  bounds: { min: V3; max: V3 };
}

export function buildTestTemple(seed = 1250): TempleModel {
  const rand = mulberry32(seed);
  const stone = new MeshBuilder('temple', 'sandstone');
  const platform = new MeshBuilder('jagati', 'laterite');
  const voids = new MeshBuilder('doorways', 'void');

  // Jagati: raised platform with mouldings, and steps on the east.
  const top = 1.8;
  const rect: V2[] = [[19, -12], [19, 12], [-19, 12], [-19, -12]]; // counter-clockwise in (x, z)
  const plinth = new Profile(0.35).bands([[0.35, 0.35], [0.1, 0.2], [0.2, 0.15], [0, 0.85], [0.18, 0.15], [0.08, 0.1]]);
  latheFlat(platform, rect, plinth.pts, [0, 0, 0], rand, 'offset');
  const lastOffset = plinth.pts[plinth.pts.length - 1][0];
  const e = 19 + lastOffset;
  const n = 12 + lastOffset;
  platform.quad([-e, top, -n], [-e, top, n], [e, top, n], [e, top, -n], [0, 1, 0], tint(rand));
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const front = 19 + (steps - i) * 0.75;
    platform.box([19, 0, -3], [front, top * (i + 1) / steps, 3], tint(rand));
  }

  // Sanctum (rekha deul) to the west, hall (pidha deul) to the east, joined by a vestibule.
  const sanctumTop = rekhaDeul(stone, [-9, top, 0], 5.5, 27, rand);
  stone.box([-3.4, top, -3.2], [-0.4, top + 8.2, 3.2], tint(rand));
  stone.box([-3.6, top + 8.2, -3.5], [-0.2, top + 8.7, 3.5], tint(rand));
  const hallTop = pidhaDeul(stone, [6.5, top, 0], 6.5, rand);

  // Doorway on the east face of the hall: a frame with a dark opening.
  const face = 6.5 + 6.5 + 0.5;
  stone.box([face - 0.05, top, -2.1], [face + 0.45, top + 4.6, -1.3], tint(rand));
  stone.box([face - 0.05, top, 1.3], [face + 0.45, top + 4.6, 2.1], tint(rand));
  stone.box([face - 0.05, top + 4.6, -2.3], [face + 0.55, top + 5.3, 2.3], tint(rand));
  voids.box([face - 0.2, top, -1.3], [face + 0.02, top + 4.6, 1.3], [1, 1, 1]);

  // Four corner shrines.
  for (const [x, z] of [[-16.2, -9.4], [-16.2, 9.4], [16.2, -9.4], [16.2, 9.4]]) {
    rekhaDeul(stone, [x, top, z], 1.35, 7.5, rand);
  }

  const meshes = [stone.build(), platform.build(), voids.build()];
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) {
    for (let i = 0; i < m.positions.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], m.positions[i + c]);
        max[c] = Math.max(max[c], m.positions[i + c]);
      }
    }
  }
  return { meshes, height: Math.max(sanctumTop, hallTop), bounds: { min, max } };
}
