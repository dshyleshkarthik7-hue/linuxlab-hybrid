# AI content authoring runbook

This pipeline creates **research drafts only**. It does not publish lessons or command pages, certify factual correctness, or mark examples as executed.

## Providers and zero-cost guardrails

The authoring adapter defaults to Google Gemini first for generator, verifier, and final-editor stages, then uses explicitly free OpenRouter routes as fallback in `auto` mode. It rejects Gemini models outside its explicit allowlist and OpenRouter model IDs that are not explicitly free. The workflow's `provider=gemini` and `provider=openrouter` options pin all three stages to that provider; `provider=auto` requires `GEMINI_API_KEY` and treats `OPENROUTER_API_KEY` as optional fallback. Hugging Face routing is disabled unless both `AI_ALLOW_HF_ROUTER=1` and `HF_ROUTER_BILLING_DISABLED=1` are set; do not enable it unless billing is actually disabled and verified in the provider account.

Configure provider secrets in the local shell or deployment secret store; never commit them:

- `GEMINI_API_KEY` and/or `OPENROUTER_API_KEY`
- Optional role-specific overrides: `AI_GENERATOR_PROVIDER_ORDER`, `AI_VERIFIER_PROVIDER_ORDER`, `AI_FINAL_PROVIDER_ORDER`
- Optional per-role model settings: `AI_GENERATOR_GEMINI_MODEL`, `AI_VERIFIER_GEMINI_MODEL`, `AI_FINAL_GEMINI_MODEL` and corresponding `*_OPENROUTER_MODEL` variables.

The `.env.example` Hugging Face model value is `Qwen/Qwen3-8B`, the exact repository ID accepted by the tutor and certificate-feedback model validation. Do not append a commit revision unless the runtime validation and provider endpoint are deliberately changed and tested together.

## Initialize and test

1. Install the repository's pinned dependencies with the lockfile-preserving package-manager command used by CI.
2. Run `npm run test:ai-provider` and `npm run test:ai-orchestrator`.
3. Run `npm run test:build-syntax`.
4. Set one supported provider key in the local environment. Start with a tiny batch and inspect the output; never start a full catalogue batch as the first provider test.

## Curriculum drafts

Generate a small, resumable curriculum batch:

```sh
node scripts/author-qwen-curriculum.mjs --start 0 --count 2
```

The script writes JSON drafts under `data/curriculum-research/`. Existing draft files are skipped. Use `--start N --count K` to resume in bounded batches; the default batch size is small and the script caps a batch at ten.

## Tutorial drafts

Generate tutorial drafts:

```sh
node scripts/author-qwen-tutorials.mjs --start 0 --count 2
```

The script writes JSON drafts under `data/tutorial-research/`, also skipping existing drafts.

## Required editorial and technical review

Before any generated material is eligible for publication:

- Check every command against authoritative project documentation and the target distribution's actual implementation.
- Check option names, syntax, exit behavior, shell differences, prerequisites, and version-specific behavior.
- Execute examples in a disposable, isolated test environment; record the exact distribution/version and observed output. Do not infer execution from model text.
- Review all examples for safety, reversibility, data loss, privilege boundaries, and network effects.
- Verify every source URL and ensure it supports the specific claim. Model-generated candidate sources are unverified until a person checks them.
- Review explanations, exercises, answer keys, quiz distractors, and expected results for correctness and learning value.
- Record reviewer, review date, evidence, execution environment, and status. Keep unreviewed content visibly marked as a draft.
- Publish only through the existing evidence/research publication gates. Never change `executionVerified`, distribution availability, or provenance fields merely because a draft exists.

## 6,000+ command catalogue

The canonical command catalogue is an identity and routing index, not proof that every command has a complete lesson. Preserve all existing records and URLs. Work in bounded, topic-specific batches; do not fill missing fields with generic text shared across unrelated commands. A minimum command record should include:

- stable ID, canonical name, aliases, category, concise command-specific purpose;
- implementation and shell context (external executable, shell builtin, or applet);
- syntax and validated options, with implementation/version qualifiers;
- safe worked examples and expected results explicitly labelled as verified or illustrative;
- prerequisites, common mistakes, related concepts and commands;
- distribution availability with evidence and version scope;
- authoritative source references, reviewer and review status;
- execution evidence for each environment where interactive execution is enabled.

Inventory-only entries must remain discoverable but clearly labelled as awaiting research. A command name or generated page alone is not evidence of a complete tutorial.

## Cost and operational controls

Use small batches, monitor provider usage and quota, and stop on repeated provider failures or unexpectedly high usage. Do not put API keys in generated JSON, logs, commits, or browser code. The pipeline's three stages (generator, skeptical verifier, final editor) improve structure but are not independent proof of correctness.
