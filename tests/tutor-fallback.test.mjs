import assert from 'node:assert/strict';
import { buildDeterministicTutorFallback, isValidTutorModelId } from '../netlify/edge-functions/tutor-support.mjs';

assert.equal(isValidTutorModelId('Qwen/Qwen3-8B'), true);
assert.equal(isValidTutorModelId('google/gemini-3.5-flash-lite'), true);
assert.equal(isValidTutorModelId('provider/model:free'), true);
for (const invalid of ['', 'no-namespace', '../provider/model', 'provider/model?token=x', 'provider/model with spaces', 'x'.repeat(201)]) {
  assert.equal(isValidTutorModelId(invalid), false, 'must reject invalid model ID: ' + invalid);
}

const answer = buildDeterministicTutorFallback('Why does grep return no matches?');
assert.match(answer, /temporarily unavailable/);
assert.match(answer, /type -a COMMAND/);
assert.match(answer, /man COMMAND/);
assert.match(answer, /remove passwords, tokens, private keys/);
assert.match(answer, /not a claim that your command was executed/);
assert.doesNotMatch(answer, /Why does grep return no matches\?/);
console.log('Tutor model configuration and deterministic fallback behavior passed.');
