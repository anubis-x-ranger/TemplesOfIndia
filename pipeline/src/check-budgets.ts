// Performance budgets (docs/PLAN.md §6.1), checked after every build. Exits 1 if any is over.
//
//   node src/check-budgets.ts        reads apps/web/dist, so run it after `pnpm build`
//
// Sizes are gzip at the default level: the closest stand-in for what Cloudflare sends.
// Brotli, which most browsers get, is smaller, so these numbers err on the safe side.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { findRepoRoot } from '@temples/schema/loader';

const KB = 1024;
const MB = 1024 * 1024;

const BUDGETS = {
  /** A temple page before any 3D: HTML with its inline CSS, plus eagerly loaded CSS and JS. */
  templePage: 150 * KB,
  /** All viewer JavaScript, including the lazily imported three.js chunk. */
  viewerJs: 400 * KB,
  /** The first level of detail a visitor downloads. */
  firstView: 3 * MB,
  /** Every level of detail of one temple together. */
  fullDetail: 40 * MB,
  /** Triangles in any one level of detail. */
  triangles: 1_500_000,
};

interface Result {
  what: string;
  value: number;
  budget: number;
  unit: 'bytes' | 'triangles';
  note?: string;
}

const results: Result[] = [];
const problems: string[] = [];

const root = findRepoRoot();
const dist = join(root, 'apps', 'web', 'dist');
const gz = (data: Buffer | string) => gzipSync(data).length;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** A root-relative URL in the built site, as a file path, or null if it points elsewhere. */
function siteFile(url: string, from: string): string | null {
  if (/^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:')) return null;
  const path = url.startsWith('/') ? join(dist, url) : resolve(dirname(from), url);
  return existsSync(path) ? path : null;
}

/** Scripts and stylesheets a page loads before anything is clicked. */
function eagerAssets(htmlPath: string): string[] {
  const html = readFileSync(htmlPath, 'utf8');
  const urls = [
    ...html.matchAll(/<script[^>]*\stype="module"[^>]*\ssrc="([^"]+)"/g),
    ...html.matchAll(/<link[^>]*\srel="(?:stylesheet|modulepreload)"[^>]*\shref="([^"]+)"/g),
  ].map((m) => m[1]);
  return urls.map((u) => siteFile(u, htmlPath)).filter((p): p is string => p !== null);
}

/** A JavaScript file and everything it imports, statically or dynamically. */
function jsGraph(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file) || !file.endsWith('.js')) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    // Bundlers quote with ", ' or ` (rolldown writes dynamic imports as import(`./x.js`)).
    for (const m of code.matchAll(/(?:\bimport\s*\(\s*|\bfrom\s*|\bimport\s*)["'`]([^"'`]+\.js)["'`]/g)) {
      const dep = siteFile(m[1], file);
      if (dep) queue.push(dep);
    }
  }
  return seen;
}

function checkSite(): void {
  if (!existsSync(dist)) {
    problems.push(`No built site at ${relative(root, dist)}. Run \`pnpm build\` first.`);
    return;
  }
  const html = walk(dist).filter((f) => f.endsWith('.html'));

  // Temple pages: everything that loads before the visitor opens the viewer.
  for (const page of html.filter((f) => relative(dist, f).startsWith('temples/'))) {
    const assets = eagerAssets(page);
    const bytes = gz(readFileSync(page)) + assets.reduce((sum, a) => sum + gz(readFileSync(a)), 0);
    results.push({ what: `page /${relative(dist, dirname(page))}/`, value: bytes, budget: BUDGETS.templePage, unit: 'bytes' });
  }

  // Viewer code: the largest script graph of any page that embeds the viewer.
  let viewer: { page: string; bytes: number; files: number } | null = null;
  for (const page of html) {
    const graph = jsGraph(eagerAssets(page));
    const bytes = [...graph].reduce((sum, f) => sum + gz(readFileSync(f)), 0);
    if (!viewer || bytes > viewer.bytes) viewer = { page, bytes, files: graph.size };
  }
  if (viewer && viewer.bytes > 0) {
    results.push({
      what: 'viewer JavaScript', value: viewer.bytes, budget: BUDGETS.viewerJs, unit: 'bytes',
      note: `${viewer.files} files, from /${relative(dist, dirname(viewer.page))}/`,
    });
  }
}

interface Manifest {
  id: string;
  lods: { file: string; bytes: number; sha256: string; triangles: number }[];
}

function checkAssets(): void {
  const assets = join(root, 'apps', 'web', 'public', 'assets');
  if (!existsSync(assets)) {
    problems.push('No generated assets. Run `pnpm assets` first.');
    return;
  }
  for (const manifestPath of walk(assets).filter((f) => f.endsWith('manifest.json'))) {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
    let total = 0;
    manifest.lods.forEach((lod, i) => {
      const file = join(dirname(manifestPath), lod.file);
      if (!existsSync(file)) {
        problems.push(`${manifest.id}: ${lod.file} is in the manifest but missing`);
        return;
      }
      const data = readFileSync(file);
      if (data.length !== lod.bytes) problems.push(`${manifest.id}: ${lod.file} is ${data.length} bytes, manifest says ${lod.bytes}`);
      if (createHash('sha256').update(data).digest('hex') !== lod.sha256) problems.push(`${manifest.id}: ${lod.file} does not match its sha256`);
      total += data.length;
      if (i === 0) results.push({ what: `${manifest.id} first view`, value: data.length, budget: BUDGETS.firstView, unit: 'bytes' });
      results.push({ what: `${manifest.id} LOD ${i} triangles`, value: lod.triangles, budget: BUDGETS.triangles, unit: 'triangles' });
    });
    results.push({ what: `${manifest.id} all detail`, value: total, budget: BUDGETS.fullDetail, unit: 'bytes' });
  }
}

function format(n: number, unit: Result['unit']): string {
  if (unit === 'triangles') return n.toLocaleString('en');
  return n >= MB ? `${(n / MB).toFixed(2)} MB` : `${(n / KB).toFixed(1)} KB`;
}

checkAssets();
checkSite();

const width = Math.max(...results.map((r) => r.what.length));
for (const r of results) {
  const ok = r.value <= r.budget;
  const pct = Math.round((r.value / r.budget) * 100);
  console.log(`${ok ? '✓' : '✗'} ${r.what.padEnd(width)}  ${format(r.value, r.unit).padStart(10)} of ${format(r.budget, r.unit).padEnd(9)} ${String(pct).padStart(3)}%${r.note ? `  (${r.note})` : ''}`);
  if (!ok) problems.push(`${r.what} is over budget`);
}
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('\nAll budgets met.');
