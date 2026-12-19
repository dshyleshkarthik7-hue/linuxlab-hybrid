import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { buildChunkManifest } from '../scripts/generate-iso-chunk-manifest.mjs';

const bytes = Buffer.from('abcdefghijklmnopq');
const artifact = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
const generated = await buildChunkManifest(Readable.from([bytes.subarray(0, 3), bytes.subarray(3, 11), bytes.subarray(11)]), artifact, 8);
assert.equal(generated.schemaVersion, 1);
assert.equal(generated.artifactSize, bytes.length);
assert.equal(generated.chunks.length, 3);
assert.deepEqual(generated.chunks.map((chunk) => [chunk.index, chunk.start, chunk.end]), [[0, 0, 7], [1, 8, 15], [2, 16, 16]]);
for (const chunk of generated.chunks) assert.equal(chunk.sha256, createHash('sha256').update(bytes.subarray(chunk.start, chunk.end + 1)).digest('hex'));
await assert.rejects(() => buildChunkManifest(Readable.from([bytes]), { ...artifact, sha256: '0'.repeat(64) }, 8), /SHA-256 mismatch/);
await assert.rejects(() => buildChunkManifest(Readable.from([bytes.subarray(0, 3)]), artifact, 8), /size mismatch/);

const checkedIn = JSON.parse(await readFile('artifacts/developer-alpine-chunks.json', 'utf8'));
const pinnedManifest = JSON.parse(await readFile('artifacts/manifest.json', 'utf8'));
const pinnedDeveloper = pinnedManifest.artifacts.find((item) => item.image === 'developer');
assert.ok(pinnedDeveloper, 'pinned Developer Alpine artifact must exist');

if (checkedIn.sourceStatus === 'template-not-deployable') {
  // Normal source checkout: the placeholder must remain explicitly non-deployable.
  assert.ok(checkedIn.chunks.length > 0);
  assert.ok(checkedIn.chunks.every((chunk) => !/^[a-f0-9]{64}$/.test(chunk.sha256)),
    'checked-in placeholder must not masquerade as verified chunk hashes');
} else {
  // Preview deployment workflow: the generator has replaced the template with real digests.
  assert.equal(checkedIn.schemaVersion, 1);
  assert.equal(checkedIn.artifactSize, pinnedDeveloper.size);
  assert.equal(checkedIn.artifactSha256, pinnedDeveloper.sha256);
  assert.equal(checkedIn.chunkSize, 32 * 1024 * 1024);
  assert.ok(checkedIn.chunks.length > 0, 'generated manifest must contain chunks');
  let nextByte = 0;
  for (const [index, chunk] of checkedIn.chunks.entries()) {
    assert.equal(chunk.index, index);
    assert.equal(chunk.start, nextByte, 'chunks must be contiguous and non-overlapping');
    assert.ok(chunk.end >= chunk.start, 'chunk end must not precede its start');
    assert.match(chunk.sha256, /^[a-f0-9]{64}$/, 'every generated chunk must have a SHA-256 digest');
    nextByte = chunk.end + 1;
  }
  assert.equal(nextByte, pinnedDeveloper.size, 'chunks must cover the complete pinned ISO');
}

const worker = await readFile('cloudflare/iso-worker.ts', 'utf8');
const workflow = await readFile('.github/workflows/deploy-cloudflare.yml', 'utf8');
assert.match(worker, /developerChunkManifestReady/);
assert.match(worker, /X-LinuxLab-Chunk-SHA256/);
assert.match(workflow, /node scripts\\/generate-iso-chunk-manifest\\.mjs/);
assert.match(workflow, /actions: read/, 'production deploy must be able to inspect CI runs');
assert.match(workflow, /actions\\/workflows\\/ci\\.yml\\/runs\\?head_sha=/, 'production deploy must query CI for the exact tested commit');
assert.match(workflow, /run\\.conclusion === "success"/, 'production deploy must require a successful CI conclusion');
assert.match(workflow, /run\\.event === "push"/, 'manual workflow dispatch alone must not count as a passing CI run');

console.log('Developer Alpine chunk-manifest generation and verification contract passed');
