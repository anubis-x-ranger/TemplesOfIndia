// Build the candidate list for the catalogue from Wikidata.
//
//   pnpm --filter @temples/pipeline catalogue            writes data/candidates/wikidata-temples.csv
//   pnpm --filter @temples/pipeline catalogue --dry-run  prints the counts only
//
// Candidates are not records: each one still needs a person to check its date and facts
// against sources before it becomes data/temples/<id>/temple.yaml. The list keeps:
//   - "dated":     temples whose earliest inception could fall on or before 1600 CE;
//   - "protected": undated temples with a heritage designation (most protected temples are old).
// Undated, unprotected items are counted but left out; there are too many modern temples among them.
//
// Wikidata is CC0, so the list can be committed and shared freely.
// (Behind a proxy, run Node with NODE_USE_ENV_PROXY=1: Node's fetch does not read HTTPS_PROXY otherwise.)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUTOFF_YEAR } from '@temples/schema';
import { findRepoRoot, loadTemples } from '@temples/schema/loader';

const ENDPOINT = 'https://query.wikidata.org/sparql';
// Wikimedia asks automated clients to identify themselves; a generic name is enough.
const USER_AGENT = 'temples-catalogue-script/0.1 (open archive of Indian temples)';

const RELIGION_BY_CLASS: Record<string, string> = {
  Q842402: 'hindu',
  Q2613100: 'jain',
  Q5393308: 'buddhist',
  Q41451865: 'cave temple',
};

/** Wikidata time precision: 6 millennium, 7 century, 8 decade, 9 year (or finer). */
type Precision = 6 | 7 | 8 | 9;
const PRECISION_NAMES: Record<Precision, string> = { 6: 'millennium', 7: 'century', 8: 'decade', 9: 'year' };

interface Binding {
  [key: string]: { type: string; value: string } | undefined;
}

interface Candidate {
  qid: string;
  name: string;
  religions: Set<string>;
  /** The earliest year each inception statement allows, with that statement's precision. */
  inceptions: { start: number; precision: Precision }[];
  lat?: number;
  lon?: number;
  heritage: Set<string>;
  article?: string;
}

const qidOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/**
 * The first year a Wikidata date could mean. Century and millennium dates are stored as a
 * year inside the period (the 12th century may be 1101, 1150 or 1200), so they are read as
 * "the century containing this year". Negative years are BCE.
 */
export function earliestYear(time: string, precision: number): number | null {
  const m = /^([+-]?)(\d+)-/.exec(time);
  if (!m) return null;
  const year = Number(m[2]) * (m[1] === '-' ? -1 : 1);
  if (precision >= 9) return year;
  if (precision === 8) return Math.floor(year / 10) * 10;
  if (precision === 7) return (Math.ceil(year / 100) - 1) * 100 + 1;
  if (precision === 6) return (Math.ceil(year / 1000) - 1) * 1000 + 1;
  return null; // coarser than a millennium tells us nothing useful
}

function parsePoint(wkt: string): { lat: number; lon: number } | null {
  const m = /Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i.exec(wkt);
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
}

async function runQuery(query: string): Promise<Binding[]> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Accept': 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({ query }),
  });
  if (!response.ok) throw new Error(`Wikidata query failed: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  const json = (await response.json()) as { results: { bindings: Binding[] } };
  return json.results.bindings;
}

function collect(rows: Binding[]): Map<string, Candidate> {
  const byQid = new Map<string, Candidate>();
  for (const row of rows) {
    const qid = qidOf(row.item!.value);
    let c = byQid.get(qid);
    if (!c) {
      c = { qid, name: row.itemLabel?.value ?? qid, religions: new Set(), inceptions: [], heritage: new Set() };
      byQid.set(qid, c);
    }
    const religion = RELIGION_BY_CLASS[qidOf(row.class!.value)];
    if (religion) c.religions.add(religion);
    if (row.inception && row.precision) {
      const precision = Math.min(9, Number(row.precision.value)) as Precision;
      const start = earliestYear(row.inception.value, precision);
      if (start !== null && !c.inceptions.some((i) => i.start === start && i.precision === precision)) {
        c.inceptions.push({ start, precision });
      }
    }
    if (row.coord && c.lat === undefined) {
      const p = parsePoint(row.coord.value);
      if (p) Object.assign(c, p);
    }
    if (row.heritageLabel) c.heritage.add(row.heritageLabel.value);
    if (row.article) c.article = row.article.value;
  }
  // A cave temple of a known religion is listed under that religion.
  for (const c of byQid.values()) {
    if (c.religions.size > 1) c.religions.delete('cave temple');
  }
  return byQid;
}

function csvField(value: string | number | undefined): string {
  if (value === undefined) return '';
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const here = dirname(fileURLToPath(import.meta.url));
  const query = readFileSync(join(here, 'wikidata-temples.rq'), 'utf8');

  console.log('Querying Wikidata…');
  const rows = await runQuery(query);
  const candidates = collect(rows);
  const inArchive = new Set(loadTemples().flatMap((t) => (t.wikidata ? [t.wikidata] : [])));

  const kept: { c: Candidate; status: 'dated' | 'protected'; earliest?: Candidate['inceptions'][number] }[] = [];
  let later = 0;
  let undatedUnprotected = 0;
  for (const c of candidates.values()) {
    const earliest = [...c.inceptions].sort((a, b) => a.start - b.start)[0];
    if (earliest) {
      if (earliest.start <= CUTOFF_YEAR) kept.push({ c, status: 'dated', earliest });
      else later++;
    } else if (c.heritage.size > 0) {
      kept.push({ c, status: 'protected' });
    } else {
      undatedUnprotected++;
    }
  }
  kept.sort((a, b) => a.status.localeCompare(b.status)
    || (a.earliest?.start ?? 0) - (b.earliest?.start ?? 0)
    || a.c.name.localeCompare(b.c.name));

  const dated = kept.filter((k) => k.status === 'dated').length;
  console.log(`${rows.length} rows, ${candidates.size} temples in India on Wikidata:`);
  console.log(`  ${dated} dated to ${CUTOFF_YEAR} or earlier`);
  console.log(`  ${kept.length - dated} undated but protected`);
  console.log(`  ${later} dated after ${CUTOFF_YEAR} (left out)`);
  console.log(`  ${undatedUnprotected} undated and unprotected (left out)`);
  console.log(`  ${kept.filter((k) => inArchive.has(k.c.qid)).length} already in data/temples`);
  if (dryRun) return;

  const header = ['wikidata', 'name', 'religion', 'status', 'earliest_year', 'date_precision', 'lat', 'lon', 'heritage', 'enwiki', 'in_archive'];
  const lines = kept.map(({ c, status, earliest }) => [
    c.qid, c.name, [...c.religions].sort().join('; '), status,
    earliest?.start, earliest ? PRECISION_NAMES[earliest.precision] : undefined,
    c.lat?.toFixed(5), c.lon?.toFixed(5), [...c.heritage].sort().join('; '), c.article,
    inArchive.has(c.qid) ? 'yes' : '',
  ].map(csvField).join(','));
  const out = join(findRepoRoot(), 'data', 'candidates', 'wikidata-temples.csv');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, [header.join(','), ...lines].join('\n') + '\n');
  console.log(`Wrote ${lines.length} candidates to ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
