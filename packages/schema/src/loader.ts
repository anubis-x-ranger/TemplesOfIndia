// Node-only helpers: read and validate every data/temples/<id>/temple.yaml.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { validateTemple } from './index.ts';
import type { Temple } from './types.ts';

export class TempleDataError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Invalid temple data:\n  ${problems.join('\n  ')}`);
    this.problems = problems;
  }
}

/** Walk up from `start` to the folder that holds pnpm-workspace.yaml. */
export function findRepoRoot(start: string = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No pnpm-workspace.yaml above ${start}`);
    dir = parent;
  }
}

export function defaultDataDir(): string {
  return join(findRepoRoot(), 'data', 'temples');
}

/**
 * Load all temple records, sorted by English name. Throws TempleDataError listing
 * every problem (schema errors, id/folder mismatches, duplicate Wikidata IDs).
 */
export function loadTemples(dataDir: string = defaultDataDir()): Temple[] {
  const problems: string[] = [];
  const temples: Temple[] = [];
  const seenWikidata = new Map<string, string>();

  for (const entry of readdirSync(dataDir).sort()) {
    const folder = join(dataDir, entry);
    if (!statSync(folder).isDirectory()) continue;
    const file = join(folder, 'temple.yaml');
    if (!existsSync(file)) {
      problems.push(`${entry}/: missing temple.yaml`);
      continue;
    }
    let record: unknown;
    try {
      record = parse(readFileSync(file, 'utf8'));
    } catch (err) {
      problems.push(`${entry}/temple.yaml: YAML error: ${(err as Error).message}`);
      continue;
    }
    const result = validateTemple(record);
    if (!result.ok) {
      problems.push(...result.errors.map((e) => `${entry}/temple.yaml ${e}`));
      continue;
    }
    const temple = record as Temple;
    if (temple.id !== entry) problems.push(`${entry}/temple.yaml: id "${temple.id}" must equal folder name "${entry}"`);
    if (temple.built.to !== undefined && temple.built.to < temple.built.from) {
      problems.push(`${entry}/temple.yaml: built.to (${temple.built.to}) is before built.from (${temple.built.from})`);
    }
    if (temple.wikidata) {
      const other = seenWikidata.get(temple.wikidata);
      if (other) problems.push(`${entry}/temple.yaml: Wikidata ${temple.wikidata} is also used by ${other}`);
      seenWikidata.set(temple.wikidata, entry);
    }
    temples.push(temple);
  }

  if (problems.length > 0) throw new TempleDataError(problems);
  return temples.sort((a, b) => a.names.en.localeCompare(b.names.en));
}
