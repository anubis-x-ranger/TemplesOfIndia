// Validate every data/temples/*/temple.yaml against the schema. Used in CI.
import { TempleDataError, loadTemples } from '@temples/schema/loader';

try {
  const temples = loadTemples();
  const drafts = temples.filter((t) => t.review.status === 'draft').length;
  console.log(`✓ ${temples.length} temple records valid (${drafts} draft, ${temples.length - drafts} reviewed)`);
} catch (err) {
  if (err instanceof TempleDataError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}
