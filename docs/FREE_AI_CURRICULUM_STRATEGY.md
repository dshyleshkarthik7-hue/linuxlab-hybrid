# LinuxTerminal three-stage AI orchestration (zero-paid-API policy)

## Pipeline

Every command, tutorial, and structured-curriculum draft passes through three separate model calls. Each role has independent provider/model settings, and the resolved model is recorded in `model.stages` metadata.

The code defaults every role to provider order `gemini,openrouter`:

1. **Generator:** Gemini `gemini-3.5-flash-lite`; OpenRouter fallback `arcee-ai/trinity-large-preview:free`, followed by the configured free fallbacks.
2. **Verifier/repairer:** Gemini `gemini-3.5-flash-lite`; OpenRouter fallback `arcee-ai/trinity-mini:free`, followed by the configured free fallbacks.
3. **Final editor:** Gemini `gemini-3.5-flash-lite`; OpenRouter fallback `openrouter/free`, followed by the configured free fallbacks.

The resolved provider and model for each stage are recorded in draft metadata. The verifier and final editor review prior-stage output, but neither can certify source URLs or command execution. The code also permits `gemini-3.1-flash-lite` as an explicit Gemini model override; it is not the current default.

All three stages must succeed and the final schema validator must pass. A failed stage, invalid JSON, or exhausted free quota stops that item; the factory never skips a quality stage or intentionally falls back to a paid model. The actual provider/model used at every stage is saved for auditability.

## Free access and limits

- [OpenRouter free models](https://openrouter.ai/pricing/) are zero-priced, but free access is rate-limited and availability changes. The [Trinity Large Preview](https://openrouter.ai/arcee-ai/trinity-large-preview:free) and [Trinity Mini](https://openrouter.ai/arcee-ai/trinity-mini:free) model pages list zero token pricing when available.
- Google's [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) should be checked for current free-tier eligibility; the repository allowlist includes Gemini 3.5 Flash-Lite and Gemini 3.1 Flash-Lite. Use a Google AI Studio project with billing disabled. Google says free-tier content may be used to improve its products; do not send secrets or private learner data.
- A model being open-weight does not make hosted inference free. This pipeline permits only explicitly `:free` OpenRouter IDs or `openrouter/free`, and Gemini models on a small allowlist.
- Free quota is not unlimited. Three calls per lesson mean the free request allowance only covers a fraction of the catalogue per day. Pause and resume rather than enabling billing.
- GitHub Actions minutes and provider quota are separate. Use the repository's included Actions allowance and monitor usage; this workflow does not buy credits or change billing.

## Configure GitHub Actions

Add repository Actions secrets `GEMINI_API_KEY` and `OPENROUTER_API_KEY`. Never commit keys. The manual **Curriculum Factory** workflow accepts `provider=auto`, `provider=openrouter`, or `provider=gemini`. `auto` uses Gemini first and OpenRouter fallback for each role. Selecting one provider disables the other-provider fallback for that run; configure both secrets for automatic fallback.

Role settings can be overridden:
- `AI_GENERATOR_PROVIDER_ORDER`, `AI_VERIFIER_PROVIDER_ORDER`, `AI_FINAL_PROVIDER_ORDER`
- `AI_GENERATOR_OPENROUTER_MODEL`, `AI_VERIFIER_OPENROUTER_MODEL`, `AI_FINAL_OPENROUTER_MODEL`
- `AI_GENERATOR_GEMINI_MODEL`, `AI_VERIFIER_GEMINI_MODEL`, `AI_FINAL_GEMINI_MODEL`

OpenRouter model overrides must be `openrouter/free` or end in `:free`; Gemini overrides must be on the code allowlist. Do not add paid model IDs to a fallback list.

## Pilot before bulk generation

1. In Actions, run **Curriculum Factory** with `target=pilot`, `provider=auto`. It generates five command drafts and two tutorial drafts in an isolated artifact folder, with the model for each stage stored in every draft.
2. If quotas allow, compare the same sample with `provider=openrouter` and `provider=gemini`. Compare reviewed output and stage provenance, not model self-assessments.
3. Validate 20 command lessons and five tutorials. Include common commands, text/process tools, GNU-vs-BusyBox behavior, shell edge cases, and potentially destructive commands (safe examples only).
4. Have two reviewers independently score each item 0–2 across factual correctness, specificity, syntax/portability, safe examples, correct exercises, and verified sources. Maximum 12.
5. Proceed only if mean score is at least 10/12, critical factual/safety errors are zero, at least 90% of executable examples pass in a disposable Linux harness, no duplicate/template failures remain, and sampled source claims are checked.

If the pilot fails, revise prompts/schema and repeat. Do not lower the gate to increase output volume.

## Bulk generation and publication gates

- Keep batches bounded and resumable (25 command records or 10 tutorial/curriculum records per run).
- Keep AI output in review-draft directories or artifacts; never auto-publish.
- Run `npm run audit:curriculum-quality`, safe example execution, source checks, duplicate checks, and human review.
- Only mark content complete after independent verification and review. Inventory counts (6,161 command records and 520 structured-curriculum records) are not counts of verified lessons.
- Store the three model IDs, provider, usage where supplied, and strategy version with each draft. The model may not mark its own output human-reviewed or executed.
