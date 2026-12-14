import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/main-v86.ts', import.meta.url), 'utf8');
const linux4 = await readFile(new URL('../src/main-linux4.ts', import.meta.url), 'utf8');
const build = await readFile(new URL('../scripts/fetch-v86-firmware.mjs', import.meta.url), 'utf8');
assert.ok(source.includes('new URL("/", TRUSTED_ISO_ORIGIN)'), 'v86 preflight must request firmware from the configured Cloudflare ISO worker');
assert.ok(source.includes('searchParams.set("firmware", artifact.filename)'), 'v86 preflight must select the manifest-pinned firmware');
assert.ok(linux4.includes("firmwareUrl('seabios.bin')"), 'Linux 4 BIOS must use the edge release route');
assert.ok(linux4.includes("firmwareUrl('vgabios.bin')"), 'Linux 4 VGA BIOS must use the edge release route');
assert.match(build, /createHash\('sha256'\)/, 'build must verify pinned firmware hashes');
console.log('Static firmware delivery contract passed');
