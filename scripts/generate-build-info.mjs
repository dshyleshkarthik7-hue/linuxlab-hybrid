import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

function gitCommit() {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); }
  catch { return ''; }
}

const candidates = [
  { value: process.env.GITHUB_SHA, source: 'github-actions' },
  { value: process.env.COMMIT_REF, source: 'netlify' },
  { value: process.env.VERCEL_GIT_COMMIT_SHA, source: 'vercel' },
  { value: gitCommit(), source: 'git-checkout' },
];
const selected = candidates.find(({ value }) => typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value));
const commit = selected?.value || null;
const source = selected?.source || 'archive-fingerprint';
if (!commit && (process.env.NETLIFY === 'true' || process.env.CI === 'true')) {
  throw new Error('Refusing to build without a full 40-character source commit. Set the platform commit variable or build from a Git checkout.');
}
const packageJson = await readFile('package.json');
const artifactManifest = await readFile('artifacts/manifest.json');
const fingerprint = createHash('sha256').update(packageJson).update(artifactManifest).digest('hex');
await mkdir('dist', { recursive: true });
await writeFile('dist/build-info.json', JSON.stringify({ commit, source, fingerprint }, null, 2) + '\n');
console.log('[LinuxLab] build-info.json source=' + source + (commit ? ' commit ' + commit : ' fingerprint ' + fingerprint));
