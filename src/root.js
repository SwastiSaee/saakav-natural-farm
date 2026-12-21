// The project folder (where views/ and public/ are). Normally the folder above src/. Some hosts
// repackage the code (Netlify turns it into CommonJS, where import.meta.url is empty), so
// fall back to __dirname or the working directory and take the first that has views/.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

function srcDir() {
  try { if (import.meta.url) return path.dirname(fileURLToPath(import.meta.url)); } catch { /* not ESM */ }
  // eslint-disable-next-line no-undef
  return typeof __dirname === 'string' ? __dirname : null;
}

const here = srcDir();
const candidates = [
  process.env.APP_ROOT,
  here && path.join(here, '..'),
  process.cwd(),
  process.env.LAMBDA_TASK_ROOT,
].filter(Boolean);

export const ROOT = (candidates.find((d) => existsSync(path.join(d, 'views'))) || process.cwd()).replace(/\/?$/, '/');
