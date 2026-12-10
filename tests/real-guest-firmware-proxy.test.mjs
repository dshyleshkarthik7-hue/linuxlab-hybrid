import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/main-v86.ts', import.meta.url), 'utf8');
const linux4 = await readFile(new URL('../src/main-linux4.ts', import.meta.url), 'utf8');
const build = await readFile(new URL('../scripts/fetch-v86-firmware.mjs', import.meta.url), 'utf8');
assert.match(source, /new URL\\("\\/", TRUSTED_ISO_ORIGIN\\)/, 'v86 preflight must request firmware from the configured Cloudflare ISO worker');
assert.match(source, /searchParams\\.set\\("firmware", artifact\\.filename\\)/, 'v86 preflight must select the manifest-pinned firmware');
assert.match(linux4, /firmwareUrl\\('seabios\\.bin'\\)/, 'Linux 4 BIOS must use the edge release route');
assert.match(linux4, /firmwareUrl\\('vgabios\\.bin'\\)/, 'Linux 4 VGA BIOS must use the edge release route');
assert.match(build, /createHash\('sha256'\)/, 'build must verify pinned firmware hashes');
console.log('Static firmware delivery contract passed');
