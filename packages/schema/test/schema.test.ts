import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CUTOFF_YEAR, validateTemple } from '../src/index.ts';
import { TempleDataError, loadTemples } from '../src/loader.ts';

const minimal = {
  id: 'test-temple',
  names: { en: 'Test Temple' },
  location: { lat: 20, lon: 80, state: 'Odisha' },
  built: { from: 1100, label: 'c. 1100' },
  religion: 'hindu',
  review: { status: 'draft' },
};

describe('temple schema', () => {
  it('accepts a minimal draft record', () => {
    expect(validateTemple(minimal)).toEqual({ ok: true, errors: [] });
  });

  it('rejects temples begun after the cutoff', () => {
    const r = validateTemple({ ...minimal, built: { from: CUTOFF_YEAR + 1, label: '1601' } });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('/built/from');
  });

  it('rejects coordinates outside India', () => {
    expect(validateTemple({ ...minimal, location: { lat: 51.5, lon: -0.1, state: 'X' } }).ok).toBe(false);
  });

  it('rejects unknown fields', () => {
    const r = validateTemple({ ...minimal, colour: 'red' });
    expect(r.errors.join()).toContain('colour');
  });

  it('requires sources once a record is reviewed', () => {
    expect(validateTemple({ ...minimal, review: { status: 'reviewed' } }).ok).toBe(false);
    expect(validateTemple({ ...minimal, review: { status: 'reviewed' }, sources: [{ title: 'ASI' }] }).ok).toBe(true);
  });

  it('only allows open licences on models', () => {
    const model = { id: 'm1', status: 'planned', authenticity: 'captured', licence: 'All rights reserved' };
    expect(validateTemple({ ...minimal, models: [model] }).ok).toBe(false);
  });
});

describe('loader', () => {
  it('loads and validates every record in data/temples', () => {
    const temples = loadTemples();
    expect(temples.length).toBeGreaterThanOrEqual(3);
    for (const t of temples) expect(t.built.from).toBeLessThanOrEqual(CUTOFF_YEAR);
  });

  it('reports folder/id mismatches', () => {
    const dir = mkdtempSync(join(tmpdir(), 'temples-'));
    mkdirSync(join(dir, 'wrong-folder'));
    writeFileSync(join(dir, 'wrong-folder', 'temple.yaml'), JSON.stringify(minimal));
    expect(() => loadTemples(dir)).toThrow(TempleDataError);
  });
});
