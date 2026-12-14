import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('artifacts/manifest.json', 'utf8'));
assert.equal(manifest.schemaVersion, 3);
const developer = manifest.artifacts.find((artifact) => artifact.filename === 'alpine.iso');
assert.equal(developer?.size, 691011584, 'Developer Alpine must use the requested release artifact size');
assert.equal(developer?.sha256, '9a4683039f356b6bdfa40897f1985b39d5a02e0f46d477e427e8262401301211', 'Developer Alpine must use the requested release artifact digest');
assert.ok(developer?.fallbackUrls?.includes('https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid/releases/download/v1.0.0/alpine.iso'), 'Developer Alpine must pin the requested v1.0.0 GitHub release asset');
assert.ok(Array.isArray(manifest.artifacts) && manifest.artifacts.length >= 5);
assert.deepEqual(manifest.buildAssets?.map(({ path, size, sha256 }) => ({ path, size, sha256 })), [
  { path: 'isolinux/isolinux.bin', size: 38912, sha256: 'f0f645e52bbe18bf7a4ac07be9afa985e21d8eb8c9c57938bdaf5b868a0e0e7f' },
  { path: 'isolinux/isohdpfx.bin', size: 432, sha256: '7b43a4dd2061e95da55af51d57a2385c257d64444ee2a62264bcf634a1d0945b' }
], 'ISO boot inputs must have pinned sizes and SHA-256 hashes');

for (const artifact of manifest.artifacts) {
  assert.match(artifact.sha256, /^[a-f0-9]{64}$/i);
  assert.ok(Number.isSafeInteger(artifact.size) && artifact.size > 0);
  assert.match(artifact.release, /^[A-Za-z0-9._-]+$/);
  assert.match(artifact.url, /^https:\/\//);
  if (artifact.fallbackUrls) for (const fallback of artifact.fallbackUrls) assert.match(fallback, /^https:\/\//);
  assert.match(artifact.releaseManifestUrl, /^https:\/\//);
}

const source = readFileSync('src/core/artifacts.ts', 'utf8');
const worker = readFileSync('cloudflare/iso-worker.ts', 'utf8');
const vite = readFileSync('vite.config.ts', 'utf8');

assert.match(source, /import manifest from ['"]\.\.\/\.\.\/artifacts\/manifest\.json['"]/);
assert.match(worker, /import manifest from ["']\.\.\/artifacts\/manifest\.json["']/);
assert.match(vite, /import manifest from ['"]\.\/artifacts\/manifest\.json['"]/);
assert.doesNotMatch(worker, /const IMAGES\s*=\s*\{/);
assert.doesNotMatch(vite, /testIsoSources\s*=\s*\{[^}]*developer/);
assert.doesNotMatch(source, /sha256:\s*['"][a-f0-9]{64}['"]/);

console.log('Artifact provenance manifest contract passed');

assert.equal(manifest.artifacts.find(item => item.filename === 'linux4.iso')?.image, 'linux4');
assert.match(readFileSync('index-v86.html', 'utf8'), /data-v86-profile="linux4"/);
