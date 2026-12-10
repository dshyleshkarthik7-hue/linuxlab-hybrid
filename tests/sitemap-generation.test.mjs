import assert from 'node:assert/strict';
import { isCommandIndexable, commandCanonicalUrl } from '../scripts/commands/indexability.mjs';
import { readFile } from 'node:fs/promises';

const base = 'https://linuxterminal.me';
const netlify = await readFile('netlify.toml', 'utf8');
const xml = await readFile('public/sitemap.xml', 'utf8');
const records = JSON.parse(await readFile('public/command-records.json', 'utf8')).records;
const intelligence = JSON.parse(await readFile('.cache/command-intelligence.json', 'utf8'));
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const urlSet = new Set(urls);

assert.equal(urlSet.size, urls.length, 'sitemap URLs must be unique');
assert.ok(netlify.includes('from = "/commands/:slug/"') && netlify.includes('to = "/commands/:slug.html"'), 'trailing-slash command variants must redirect to canonical .html URLs');
assert.ok(netlify.includes('from = "/commands/:slug"') && netlify.includes('to = "/commands/:slug.html"'), 'extensionless command variants must redirect to canonical .html URLs');
assert.ok(netlify.includes('from = "/simulator"') && netlify.includes('to = "/simulator/"'), 'simulator must have one canonical slash-ending URL');
assert.ok(netlify.includes('from = "/linux-careers"') && netlify.includes('to = "/linux-careers/"'), 'careers must have one canonical slash-ending URL');
assert.ok(urls.length >= 30, 'sitemap must include the required static routes');
assert.ok(urls.length < 6500, 'sitemap must not explode beyond catalogue + static routes');

const isIndexable = (record) => isCommandIndexable(record, intelligence.records?.[record.name]);

let indexableCount = 0;
for (const record of records) {
  const path = record.url;
  assert.equal(commandCanonicalUrl(record), base + path, 'canonical URL helper mismatch for ' + record.name);
  assert.ok(typeof path === 'string' && path.startsWith('/commands/'), 'every catalogue record needs a canonical command URL: ' + record.name);
  const present = urlSet.has(base + path);
  const expected = isIndexable(record);
  if (expected) indexableCount += 1;
  assert.equal(present, expected, 'sitemap indexability mismatch for ' + record.name);
}
assert.ok(indexableCount < records.length, 'unreviewed command records must not be indexed as completed lessons');
console.log('Canonical sitemap indexability contract passed (' + urls.length + ' URLs; ' + indexableCount + ' indexable command lessons)');
