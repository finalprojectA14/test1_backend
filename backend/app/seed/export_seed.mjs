// Exports the frontend's sample data (src/data/mockData.js) to backend/app/seed/seed_data.json
// so the API serves exactly the same demo content as demo mode.
// Run from the repository root:  node backend/app/seed/export_seed.mjs
import { build } from 'rolldown';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const out = mkdtempSync(join(tmpdir(), 'tasknest-seed-'));
await build({ input: join(root, 'src/data/mockData.js'), output: { dir: out, format: 'esm', entryFileNames: 'mock.mjs' }, logLevel: 'silent' });
const { buildSeed } = await import(pathToFileURL(join(out, 'mock.mjs')).href);
const seed = buildSeed();
for (const u of seed.users) delete u.password; // passwords are set (hashed) by the Python seeder
const today = new Date();
const pad = (n) => String(n).padStart(2, '0');
seed.generatedOn = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
writeFileSync(join(here, 'seed_data.json'), JSON.stringify(seed, null, 1) + '\n');
rmSync(out, { recursive: true, force: true });
console.log(`Wrote seed_data.json (${seed.users.length} users, ${seed.tasks.length} tasks, generatedOn ${seed.generatedOn})`);
