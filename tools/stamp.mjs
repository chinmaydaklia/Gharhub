// Writes a fingerprint of the app's files into sw.js, so phones notice updates.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../public/', import.meta.url);
export function fingerprint() {
  const hash = createHash('sha256');
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => `${d.parentPath}/${d.name}`).sort()) {
    const body = readFileSync(f);
    hash.update(f.endsWith('/sw.js') ? body.toString().replace(/VERSION = '.*'/, '') : body);
  }
  return hash.digest('hex').slice(0, 12);
}
export const stamped = () => /VERSION = '(.*)'/.exec(readFileSync(new URL('sw.js', root), 'utf8'))[1];

if (process.argv[1]?.endsWith('stamp.mjs')) {
  const file = new URL('sw.js', root);
  writeFileSync(file, readFileSync(file, 'utf8').replace(/VERSION = '.*'/, `VERSION = '${fingerprint()}'`));
  console.log('Stamped', stamped());
}
