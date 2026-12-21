import { Ajv2020, type ErrorObject } from 'ajv/dist/2020.js';
import schema from '../temple.schema.json' with { type: 'json' };
import type { Temple } from './types.ts';

export * from './types.ts';
export { schema };

const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
const validate = ajv.compile<Temple>(schema);

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/** Validate one parsed record against temple.schema.json. */
export function validateTemple(record: unknown): ValidationResult {
  const ok = validate(record);
  return { ok, errors: ok ? [] : formatErrors(validate.errors ?? []) };
}

function formatErrors(errors: ErrorObject[]): string[] {
  return errors.map((e) => {
    const where = e.instancePath || '(root)';
    const extra = e.keyword === 'additionalProperties'
      ? ` (${String((e.params as { additionalProperty: string }).additionalProperty)})`
      : e.keyword === 'enum'
        ? ` (allowed: ${(e.params as { allowedValues: unknown[] }).allowedValues.join(', ')})`
        : '';
    return `${where}: ${e.message ?? e.keyword}${extra}`;
  });
}
