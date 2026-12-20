#!/usr/bin/env node
/**
 * Qwen-assisted command lesson authoring queue.
 *
 * Generates reviewable drafts only. Qwen output is untrusted: source URLs are
 * candidates, and every verification flag stays false until independent checks
 * and a human review have actually happened.
 *
 * Usage:
 *   GEMINI_API_KEY=... node scripts/commands/author-qwen-lessons.mjs --start 0 --count 10
 *   OPENROUTER_API_KEY=... node scripts/commands/author-qwen-lessons.mjs --start 10 --count 10
 *   GEMINI_API_KEY=... node scripts/commands/author-qwen-lessons.mjs --next-missing --count 25
 */
import { readFile, mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { orchestrateDraft } from "../lib/ai-orchestrator.mjs";
import { validateCommandResearchRecord } from "./lesson-schema.mjs";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const arg = (name, fallback) => {
  const inline = process.argv.find((value) => value.startsWith(name + "="));
  const index = process.argv.indexOf(name);
  const raw = inline ? inline.slice(name.length + 1) : index >= 0 ? process.argv[index + 1] : undefined;
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) throw new Error(name + " must be a safe integer.");
  return parsed;
};
const nextMissing = process.argv.includes("--next-missing");
const start = Math.max(0, arg("--start", 0));
const count = Math.max(1, Math.min(25, arg("--count", 5)));
const delayMs = Math.max(1000, Number(process.env.QWEN_DELAY_MS || 1800));
const canonical = JSON.parse(await readFile(path.join(root, "data/commands/canonical.json"), "utf8"));
if (!Array.isArray(canonical.records) || canonical.records.length !== canonical.recordCount) throw new Error("Canonical command inventory failed its count check.");
const pilotLabel = process.env.AI_DRAFT_LABEL || "";
if (pilotLabel && !/^[a-z0-9-]{1,48}$/.test(pilotLabel)) throw new Error("AI_DRAFT_LABEL must be a lowercase slug (1-48 characters).");
const outputDir = pilotLabel ? path.join(root, "artifacts/ai-pilot", pilotLabel, "commands") : path.join(root, "data/commands/research");
await mkdir(outputDir, { recursive: true });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const parseJson = (text) => {
  const cleaned = String(text).replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("Model did not return a JSON object.");
  return JSON.parse(cleaned.slice(first, last + 1));
};
const promptFor = (command) => `You are drafting a Linux command reference for human review. Return one JSON object only with keys: name, definition, explanation, syntax, examples, implementationDifferences, safetyNotes, sources.
Command identifier: ${command.name}
Catalog category: ${command.category || "unknown"}
Catalog summary (unverified context, do not treat as proof): ${String(command.summary || "").slice(0, 500)}
Rules:
- Explain this exact command/program, its typical use, syntax, supported arguments, exit status, and limitations. Identify whether it is a shell builtin, external utility, or applet, and name the implementation/shell scope.
- Keep every claim specific to this command. Do not pad with generic Linux explanations or reuse the same example pattern for unrelated commands.
- Never invent flags, output, environment support, exit codes, or facts. If uncertain, explicitly qualify the claim and state what must be checked.
- Provide at least two distinct safe, command-specific examples where meaningful. Each example is {command, expectedBehavior, testPlan}. Expected behavior is predicted, not observed; do not fabricate test evidence. Avoid destructive actions, privilege escalation, network attacks, and commands that alter real user data.
- implementationDifferences is an array of {implementation, notes}; distinguish GNU, BusyBox, BSD, Alpine, and shell behavior only when supported. Do not imply optional utilities are installed by default. Use an uncertainty note instead of guessing.
- For the tree utility, do not claim exit status 2 means a partial listing unless the target implementation manual explicitly says so. If the exact exit-status behavior is not verified, say it is implementation/version-specific and point to the matching tree(1) manual.
- safetyNotes is an array of concrete cautions.
- sources is a non-empty array of {title, url, accessedAt}; suggest only authoritative documentation for the exact implementation discussed. URLs remain unverified candidates, never evidence. Do not fabricate URLs. accessedAt must be today's date if you know it, otherwise empty.
- No verification booleans or claims that examples have been executed. Keep explanations detailed and specific to the named command.
`;
async function askQwen(command) {
  return orchestrateDraft({
    systemPrompt: "You are a careful Linux documentation researcher. Return valid JSON, never claim unperformed tests, and explicitly mark uncertainty.",
    userPrompt: promptFor(command),
    parse: parseJson,
    validate: draft => validateDraft(command, draft),
    maxTokens: 2200
  });
}
function validateDraft(command, draft) {
  if (draft.name !== command.name) throw new Error("Model command identity mismatch: expected " + command.name);
  for (const key of ["definition", "explanation", "syntax"]) if (typeof draft[key] !== "string" || !draft[key].trim()) throw new Error(command.name + ": " + key + " must be a string.");
  for (const key of ["examples", "implementationDifferences", "safetyNotes", "sources"]) if (!Array.isArray(draft[key])) throw new Error(command.name + ": " + key + " must be an array.");
  if (draft.examples.length < 2) throw new Error(command.name + ": at least two distinct examples are required.");
  if (draft.examples.some((x) => !x || typeof x.command !== "string" || !x.command.trim() || typeof x.expectedBehavior !== "string" || !x.expectedBehavior.trim() || typeof x.testPlan !== "string" || !x.testPlan.trim())) throw new Error(command.name + ": malformed example.");
  if (!draft.safetyNotes.length || draft.safetyNotes.some((x) => typeof x !== "string" || !x.trim())) throw new Error(command.name + ": concrete safety notes are required.");
  if (!draft.sources.length || draft.sources.some((x) => !x || typeof x.title !== "string" || !x.title.trim() || typeof x.url !== "string" || !/^https:\/\//i.test(x.url))) throw new Error(command.name + ": non-empty HTTPS source candidates are required.");
}
let written = 0;
let slice;
if (nextMissing) {
  const candidates = [];
  for (const command of canonical.records) {
    const curated = command.page?.status === "complete" && Boolean(command.page?.source);
    if (curated) continue;
    const target = path.join(outputDir, command.name + ".json");
    try { await access(target); continue; } catch {}
    candidates.push(command);
    if (candidates.length >= count) break;
  }
  slice = candidates;
  process.stdout.write("NEXT-MISSING queue: selected " + slice.length + " commands without an existing research draft or curated complete page." + String.fromCharCode(10));
} else {
  slice = canonical.records.slice(start, start + count);
}
if (!slice.length) throw new Error(nextMissing ? "No missing command drafts remain in this queue." : "No commands at start index " + start);
for (const command of slice) {
  const target = path.join(outputDir, command.name + ".json");
  try { await access(target); process.stdout.write("SKIP existing " + command.name + "\n"); continue; } catch {}
  try {
    const generated = await askQwen(command);
    const draft = generated.draft;
    validateDraft(command, draft);
    const record = {
      schemaVersion: 1,
      name: command.name,
      status: "draft",
      model: { provider: generated.stages.generator.provider, id: generated.stages.generator.model, strategyVersion: generated.strategyVersion, stages: generated.stages, generatedAt: new Date().toISOString() },
      definition: draft.definition,
      explanation: draft.explanation,
      syntax: draft.syntax,
      examples: draft.examples.map((x) => ({ command: x.command, expectedBehavior: x.expectedBehavior, testPlan: x.testPlan, testEvidence: [] })),
      implementationDifferences: draft.implementationDifferences,
      safetyNotes: draft.safetyNotes,
      sources: draft.sources.map((x) => ({ title: x.title, url: x.url, accessedAt: x.accessedAt || "", verified: false })),
      verification: { syntaxVerified: false, examplesVerified: false, busyboxTested: false, humanReviewed: false, provenanceVerified: false }
    };
    validateCommandResearchRecord(record);
    await writeFile(target, JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
    written++;
    process.stdout.write("DRAFT " + command.name + " [generator " + generated.stages.generator.model + "; verifier " + generated.stages.verifier.model + "; final " + generated.stages.final.model + "]\n");
  } catch (error) {
    process.stderr.write("ERROR " + command.name + ": " + String(error.message || error) + "\n");
    process.exitCode = 1;
  }
  await pause(delayMs);
}
process.stdout.write("Qwen authoring batch finished: " + written + " new drafts; " + (slice.length - written) + " skipped or failed. Drafts are not publishable until sources, syntax, examples, portability, and human review are independently verified.\n");
