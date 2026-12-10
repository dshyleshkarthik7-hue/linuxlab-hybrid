import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../cloudflare/iso-worker.ts', import.meta.url), 'utf8');
const config = await readFile(new URL('../cloudflare/wrangler.jsonc', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../artifacts/manifest.json', import.meta.url), 'utf8'));

assert.match(worker, /chunkStart/);
assert.match(worker, /chunkEnd/);
assert.match(worker, /MAX_CHUNK_BYTES = 32 \* 1024 \* 1024/);
assert.match(worker, /const range = `bytes=\$\{chunk\.start\}-\$\{chunk\.end\}`/);
assert.match(worker, /Range: range/);
assert.match(worker, /requestedEnd >= size/);
assert.match(worker, /Conflicting range parameters/);
assert.match(worker, /status: 200/);
assert.match(worker, /status === 206/);
assert.match(worker, /response\.status === 200/);
assert.match(worker, /response\.status === 200 && image\.size <= MAX_FULL_UPSTREAM_BYTES/);
assert.match(worker, /MAX_FULL_UPSTREAM_BYTES = 64 \* 1024 \* 1024/);
assert.match(worker, /const upstreamCandidates = origins\.map\(async \(originUrl\) =>/);
assert.match(worker, /Promise\.any\(upstreamCandidates\)/);
assert.match(worker, /const upstream = await Promise\.any\(upstreamCandidates\)/, "fallback origins must race and return the first usable upstream response");
assert.doesNotMatch(worker, /Promise\.all\(origins\.map\(async \(origin\) =>/);
assert.match(worker, /fullBody\.slice\(chunk\.start, chunk\.end \+ 1\)/);
assert.doesNotMatch(worker, /"Cache-Control": "no-store"/);
assert.doesNotMatch(worker, /"CDN-Cache-Control": "no-store"/);
assert.doesNotMatch(worker, /cache: "no-store"/);
assert.match(worker, /WORKER_PROTOCOL_VERSION = "7"/);
assert.match(worker, /developerChunkManifestReady/);
assert.match(worker, /return valid \? value\.chunks : null/, 'Developer chunk manifests must contain a valid SHA-256 for every chunk');
assert.match(worker, /if \(!chunks\) return errorResponse\("Developer Alpine SHA-256 chunk manifest is unavailable", 503, headers\)/, 'missing or invalid chunk hashes must fail closed');
assert.match(worker, /expectedDeveloperChunkSha = expectedChunk\.sha256/, 'every Developer Alpine chunk must have an expected digest before delivery');
assert.match(worker, /responseHeaders\.set\("Cache-Control", "no-store"\)/, 'transient worker errors must not be cached');
assert.match(worker, /responseHeaders\.set\("CDN-Cache-Control", "no-store"\)/, 'CDN must not cache transient worker errors');
assert.match(worker, /crypto\.subtle\.digest\("SHA-256", bytes\)/);
assert.match(worker, /X-LinuxLab-Chunk-SHA256/);
assert.match(worker, /searchParams\.get\("manifest"\) === "developer"/);
assert.match(worker, /__worker_protocol/);
assert.match(worker, /const digest = partMatch\[4\] \?\? partMatch\[5\]/);
assert.match(worker, /X-LinuxLab-SHA256/);
assert.match(worker, /X-LinuxLab-Chunk-Total/);
assert.match(worker, /headers\.set\("Content-Range"/);
assert.match(worker, /cacheKey\(request, origin!, chunk\)/);
assert.match(worker, /url\.searchParams\.set\("chunkStart", String\(chunk\.start\)\)/);
assert.match(worker, /url\.searchParams\.set\("chunkEnd", String\(chunk\.end\)\)/);
assert.match(worker, /await cache\.match\(key\)/);
assert.match(worker, /ctx\.waitUntil\(cache\.put\(key, response\.clone\(\)\)\)/);
const limiterIndex = worker.indexOf('await env.ISO_RATE_LIMITER.limit({ key: clientKey })');
const cacheIndex = worker.indexOf('const cached = await cache.match(key)');
assert.ok(limiterIndex >= 0 && cacheIndex >= 0 && limiterIndex < cacheIndex, 'ISO rate limiting must run before cache lookup');
assert.match(worker, /developer\|virt\|linux4/);

assert.match(worker, /\(\[a-f0-9\]\{64\}\)-\(\[0-9\]\+\)-\(\[0-9\]\+\)/, 'worker must accept v86 use_parts digest-first URL suffixes');
assert.match(worker, /partMatch\[4\] \?\? partMatch\[5\]/, 'worker must validate the digest in either supported URL layout');
assert.match(worker, /match\[1\] \?\? match\[5\]/, 'worker must parse start offset from either supported URL layout');
assert.match(worker, /match\[2\] \?\? match\[6\]/, 'worker must parse end offset from either supported URL layout');
assert.match(worker, /a-f0-9/);
assert.match(worker, /manifest\.json/);
assert(manifest.artifacts.some((artifact) => artifact.fallbackUrls?.some((url) => url.startsWith('https://huggingface.co/buckets/'))));
assert.match(worker, /ISO_RATE_LIMITER/);
assert.match(worker, /if \(!isAllowedOrigin\(origin,\s*env\.ENVIRONMENT === ["']development["']\)\)/);
assert.match(worker, /Origin not allowed/);
assert.match(config, /"cache"\s*:\s*\{\s*"enabled"\s*:\s*true/);
assert.match(config, /compatibility_date/);
assert.match(config, /observability/);

console.log('Cloudflare ISO worker contract passed');

assert.match(worker, /invalid chunk metadata/);
assert.match(worker, /invalid artifact length/);

assert.match(worker, /endsWith\("\.huggingface\.co"\)/);
assert.match(worker, /endsWith\("\.xethub\.hf\.co"\)/);
assert.match(worker, /github-production-release-asset-/);

assert.match(worker, /allowLocalDevelopment/);
assert.match(worker, /env\.ENVIRONMENT === "development"/);
assert.doesNotMatch(worker, /return isProductionOrigin \|\| isLocalDevelopmentOrigin/, 'localhost origins must never be allowed by production policy');
assert.equal(manifest.artifacts.find((artifact) => artifact.image === 'linux4').fallbackUrls[0], 'https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid/releases/download/v3.00/linux4.iso');
assert.match(manifest.artifacts.find((artifact) => artifact.image === 'linux4').fallbackUrls[0], /^https:\/\/github\.com\/dshyleshkarthik7-hue\/linuxlab-hybrid\/releases\/download\/v3\.00\/linux4\.iso$/);

assert.match(worker, /getFirmware/);
assert.match(worker, /fallbacks: artifact\.fallbackUrls \?\? \[\]/, 'firmware entries must retain their pinned release fallback list');
assert.match(worker, /const candidates = \[firmware\.url, \.\.\.firmware\.fallbacks\]/, 'firmware delivery must try pinned release and fallback origins');
for (const filename of ['seabios.bin', 'vgabios.bin']) {
  const firmware = manifest.artifacts.find((artifact) => artifact.filename === filename);
  assert.ok(firmware?.url.startsWith('https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid/releases/download/v86-firmware-1/'), filename + ' must use the pinned release asset');
  assert.equal(firmware?.delivery, 'Cloudflare Worker -> pinned GitHub Release (SHA-256 verified)');
}
assert.match(worker, /\?firmware=/);
assert.match(worker, /X-LinuxLab-Artifact-Size/);

const firmwareRateIndex = worker.indexOf('const firmware = getFirmware(url);');
assert.ok(firmwareRateIndex > 0, 'firmware route must remain explicit');
assert.match(worker, /const firmwareKey = new Request/);
assert.match(worker, /__cors_origin/);

const rateIndex = worker.indexOf('ISO_RATE_LIMITER.limit');
const firmwareIndex = worker.indexOf('const firmware = getFirmware(url);');
const imageIndex = worker.indexOf('const image = getImage(url);');
assert.ok(rateIndex >= 0 && rateIndex < firmwareIndex, 'ISO rate limiting must run before firmware handling');
assert.ok(rateIndex < imageIndex, 'ISO rate limiting must run before image handling');
