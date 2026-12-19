import { strict as assert } from 'node:assert';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const generator = path.join(root, 'scripts/generate-build-info.mjs');

async function runBuild(env) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'linuxterminal-build-info-'));
  try {
    await mkdir(path.join(cwd, 'scripts'), { recursive: true });
    await mkdir(path.join(cwd, 'artifacts'), { recursive: true });
    await writeFile(path.join(cwd, 'scripts/generate-build-info.mjs'), await readFile(generator));
    await writeFile(path.join(cwd, 'package.json'), '{"name":"build-info-test"}\n');
    await writeFile(path.join(cwd, 'artifacts/manifest.json'), '{"artifacts":[]}\n');
    const result = spawnSync(process.execPath, ['scripts/generate-build-info.mjs'], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_SHA: '',
        COMMIT_REF: '',
        VERCEL_GIT_COMMIT_SHA: '',
        CI: '',
        NETLIFY: 'true',
        ...env,
      },
    });
    return { cwd, result };
  } catch (error) {
    await rm(cwd, { recursive: true, force: true });
    throw error;
  }
}

const primarySha = 'a'.repeat(40);
const primary = await runBuild({ GITHUB_SHA: primarySha });
try {
  assert.equal(primary.result.status, 0, primary.result.stderr);
  const info = JSON.parse(await readFile(path.join(primary.cwd, 'dist/build-info.json'), 'utf8'));
  assert.equal(info.commit, primarySha, 'build metadata must preserve the full GitHub commit SHA');
  assert.equal(info.source, 'github-actions');
  assert.match(info.fingerprint, /^[a-f0-9]{64}$/);
} finally {
  await rm(primary.cwd, { recursive: true, force: true });
}

const fallbackSha = 'b'.repeat(40);
const fallback = await runBuild({ GITHUB_SHA: 'short-sha', COMMIT_REF: fallbackSha });
try {
  assert.equal(fallback.result.status, 0, fallback.result.stderr);
  const info = JSON.parse(await readFile(path.join(fallback.cwd, 'dist/build-info.json'), 'utf8'));
  assert.equal(info.commit, fallbackSha, 'build metadata must fall back to a valid platform commit SHA');
  assert.equal(info.source, 'netlify', 'metadata must identify the platform variable that supplied the SHA');
} finally {
  await rm(fallback.cwd, { recursive: true, force: true });
}

const missing = await runBuild({});
try {
  assert.notEqual(missing.result.status, 0, 'Netlify builds must fail closed when no full source SHA is available');
  assert.match(missing.result.stderr, /Refusing to build without a full 40-character source commit/);
} finally {
  await rm(missing.cwd, { recursive: true, force: true });
}

console.log('Build metadata generation contracts passed');
