# LinuxTerminal

LinuxTerminal is a free, beginner-focused Linux learning platform: tutorials, a searchable command reference, safe browser practice, challenges, quizzes, contextual tutoring, a temporary real Linux lab, and a free verified assessment.

## Security boundary

Before deployment, read [`THREAT_MODEL.md`](./THREAT_MODEL.md). The browser simulator and the real v86 Linux guest are educational browser environments. The real Linux VM is **not a host-kernel security boundary** and must not be represented as a multi-tenant hostile-workload sandbox. Browser/runtime limits are defense-in-depth controls; guest telemetry is observational. A deployment that requires hostile arbitrary-code isolation needs an independently enforced server-side sandbox.

## Start learning

- Learning ecosystem and knowledge map: https://linuxterminal.me/academy/
- Homepage: https://linuxterminal.me/
- Tutorials: https://linuxterminal.me/learn/
- Beginner path: https://linuxterminal.me/beginner/
- canonical command reference (6,161 catalog entries, including planned entries and name-only stubs): https://linuxterminal.me/commands/
- 30 command-catalog groups and 15 scored guided scenarios: https://linuxterminal.me/challenges/
- 50-question curated practice quiz: https://linuxterminal.me/quiz/
- Free verified exam and certificate: https://linuxterminal.me/certificate/
- Public certificate verification: https://linuxterminal.me/verify/
- Privacy policy: https://linuxterminal.me/privacy/
- Terms of use: https://linuxterminal.me/terms/
- Real Linux lab: https://linuxterminal.me/real-linux/

## Learning model

LinuxTerminal explains Linux concepts first, then connects each concept to command practice. Linux is a family of Unix-like operating systems built around the Linux kernel and used widely in servers, development, cloud, automation, embedded systems and security tooling.

The site is deliberately transparent: a browser simulator is an educational model, while the real Linux page runs a temporary x86 Linux guest in the browser. Neither should be described as a host-kernel security boundary.

### Tutorials

Crawlable tutorials cover Linux basics, terminal navigation, files and directories, text processing, permissions, processes, shell scripting, operating-system fundamentals and networking fundamentals. Each lesson uses an observation-first learning loop: understand the model, predict the result, run one small experiment, inspect evidence, and explain what changed.

### Command reference

The canonical catalog contains 6,161 entries; this is a reference-catalog count, not a count of fully authored lessons. The learning graph classifies 200 essential entries, 1,000 promotion-queue candidates, and 4,961 reference entries. The 1,000 are a deterministic editorial queue, not a claim that all have been individually selected, authored, or verified. The current catalog has 26 complete entries, 174 planned entries, and 5,961 entries without lesson status/content. Only entries with authored teaching content should be presented as lessons. The Academy dashboard exposes command, tutorial, challenge, language, DSA, project, career, tutor, lab and assessment relationships, while marking roadmaps separately from published content. Important commands have dedicated URLs such as `/commands/cd/`, `/commands/pwd/`, `/commands/ls/`, `/commands/grep/`, `/commands/chmod/` and `/commands/gcc/`.

Completed lessons explain purpose, starter syntax, behavior and safe practice. Planned and name-only catalog entries are reference stubs, not complete lessons. A reference page does not imply that every command is implemented by the educational simulator.

### Challenges

The command catalogue is divided into 30 browse groups. Those groups are not 30 scored exercise sets. The site currently provides 15 browser-graded guided scenarios with hints and explanations; they do not execute shell commands. The catalogue also offers local seen marks, which are self-reported browsing progress, not assessed challenge completion.

### 50-question curated practice quiz

The current question bank contains 35 curated core Linux questions and 15 questions drawn from the scored guided scenarios, for 50 questions total. The quiz does not synthesize questions from command names, catalogue placeholders, or name-only inventory records. Question and answer-choice order are randomized for every session and reset.

The practice quiz is browser-local and is not treated as a credential.

## Free verified assessment and certificate

The verified assessment is free. A signed-in user starts a server-created exam attempt. The server chooses and randomizes 30 questions from a curated Linux-foundations assessment bank, validates question IDs, distinct answer choices, and answer-leakage rules, stores the answer key in Upstash Redis, grades submitted answers server-side, and requires 80% to pass. The current assessment version is `linux-foundations-2.4`.

A passing attempt creates a unique certificate ID and a server-signed record containing the exact score, percentage, issue date and assessment version. The public verification page checks the stored record and signature.

The credential is a **LinuxTerminal Certificate of Completion** for this educational assessment. It is not an accredited professional certification.

Required Netlify environment variables:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `CERTIFICATE_SIGNING_KEYS` — comma-separated `keyId=secret` keyring
- `CERTIFICATE_SIGNING_KEY_ID` — active signing key ID
- `MONGODB_URI`
- `MONGODB_DB` (optional; defaults to the configured certificate database)

Never commit secrets.

## AI Tutor

The protected Tutor and certificate feedback functions use the Hugging Face Inference Providers router model ID `Qwen/Qwen3-8B`. The OpenAI-compatible router documents repository model IDs and provider-selection suffixes, but not an immutable repository-revision pin in this request format; provider-side model revisions may change. `HF_MODEL` is accepted only when it matches this router model ID. `HF_TOKEN` stays server-side. Learner context is treated as untrusted data, requests are authenticated, and Upstash rate limiting fails closed when unavailable. A deterministic teaching fallback is used if the model is unavailable.

Tutor variables:

- `HF_TOKEN`
- `HF_MODEL` (optional; defaults to `Qwen/Qwen3-8B` and must match that model ID)
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `TUTOR_ALLOWED_ORIGINS` (optional)

## Authentication and account security

The application currently uses Netlify Identity for authenticated learner accounts and server-side user verification. **Netlify Identity remains a supported Netlify authentication option as of October 2026**, so a forced migration is not required. Keep the existing provider rather than introducing an unconfigured replacement that could invalidate accounts or weaken authorization. Reconsider a migration only if the product needs capabilities that Identity does not provide; any future migration must preserve existing user IDs/ownership, verify tokens server-side, and be tested on a Deploy Preview before production rollout.

Official status and documentation: https://www.netlify.com/blog/auth0-extension-identity-changes/ and https://docs.netlify.com/manage/security/secure-access-to-sites/identity/overview/.

## Integrity and security

VM artifacts are pinned to exact SHA-256 digests and sizes. The ISO relay validates release metadata before streaming, while the browser validates every requested range and incrementally computes the complete-artifact SHA-256 digest while assembling large images. The final digest and exact size must match the pinned artifact before the ISO is accepted.

CSP, security headers, authenticated Tutor access, server-side exam grading, signed certificates, bounded browser storage, resource limits and regression tests are part of the production design.

Guest telemetry is UX-only and is not used as proof of isolation or host safety. Real VM controls are defense-in-depth browser controls, not a host-kernel sandbox.

## SEO and crawlability

The site publishes robots.txt, a generated sitemap, canonical URLs, page-specific descriptions, crawlable tutorials, dedicated command lessons, challenge pages, quiz pages and public certificate verification. The sitemap is generated from the same command catalog used by the command reference so URLs remain aligned.

## Operating-system and networking learning

The tutorial path now includes dedicated operating-system and networking fundamentals. Networking lessons explain interfaces, addressing, routing, DNS, ports, TCP and HTTP. The browser real-Linux guest intentionally has networking disabled; live network experiments should be performed on a Linux system and network the learner is authorized to use. The platform is an education environment, not a general-purpose network testing service.

## Development

Requirements: Node.js 22+ and npm 10.8+.

```bash
git clone https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid.git
cd linuxlab-hybrid
npm ci
npm run dev
```

Build with `npm run build`. The ISO builder is cross-platform at the launcher level: Linux/macOS/WSL use the Bash builder; Windows uses PowerShell/WSL.

Run the full CI-oriented checks with `npm run check`. Production smoke testing uses `npm run test:production -- https://linuxterminal.me`.

The repository uses strict TypeScript, reproducible npm installs, pinned CI action commits, automated dependency-update configuration, explicit code ownership, and regression tests for the learning engine, command catalog, parser, assessment runtime, ISO integrity, edge behavior, storage/resource controls, tutorials, quiz quality, certificate contracts and production routes.

## AI-assisted curriculum production

LinuxTerminal uses a **three-stage, free-tier-only pipeline** for command lessons, tutorials, and structured curriculum. The default provider order for every role is **Gemini first, OpenRouter fallback**. The current Gemini default is `gemini-3.5-flash-lite` for generator, verifier, and final editor. If Gemini is unavailable and OpenRouter is configured, role-specific free-model fallbacks are used: Trinity Large Preview for generation, Trinity Mini for verification, and `openrouter/free` for final editing. Exact provider/model choices are recorded in each draft.

The pipeline requires all three stages to succeed, validates the final schema, and leaves human review pending. It does not certify source URLs or command execution. It stops on exhausted quotas rather than intentionally calling paid models. Free access is rate-limited; see [the orchestration guide](docs/FREE_AI_CURRICULUM_STRATEGY.md).

Configure at least one of `GEMINI_API_KEY` or `OPENROUTER_API_KEY` as a GitHub Actions secret; configure both for automatic fallback. Run **Actions → Curriculum Factory** with `target=pilot` and `provider=auto` before bulk generation. The pilot generates five command and two tutorial drafts as artifacts. Review them using the measurable quality gates in the guide.

- Draft up to 25 command records: `npm run factory:commands -- --start 0 --count 25`
- Draft up to 10 tutorial records: `npm run factory:tutorials -- --start 0 --count 10`
- Draft up to 10 structured curriculum lessons: `npm run factory:curriculum -- --start 0 --count 10`
- Audit drafts: `npm run audit:curriculum-quality`
- Test provider/orchestration: `npm run test:ai-provider && npm run test:ai-orchestrator`

Inventory totals (6,161 command records and 520 structured-curriculum records) do not imply lessons are fully accurate, executed, source-verified, or human-reviewed. AI drafts are never automatically published.

## License

See `LICENSE` and `NOTICE`.


### Container-terminal status

The former Docker-backed `container-terminal` service has been removed from this repository. There is no publicly deployable WebSocket/Docker terminal backend in the current tree; therefore its historical authentication, Origin, quota, identity, image-pinning, Docker-host, and lockfile findings are intentionally resolved by removal rather than by exposing an unsafe service. Do not reintroduce such a backend without authentication, Origin allowlisting, per-user/IP quotas, immutable image and dependency pins, isolated Docker privileges, and host-level sandboxing.


## ISO profiles and delivery

LinuxTerminal exposes three x86 images: **Linux 4** (7.4 MiB-class ultralight primary image), **Alpine Virt 3.24.1** (about 49 MiB), and **Developer Alpine v1.0.0** (about 660 MiB, optional). All are pinned by exact size and SHA-256 digest. The large Developer Alpine image is loaded by v86 in fixed 32 MiB parts so the browser does not first allocate the entire image as one pre-boot buffer. The transport worker validates every requested part and the runtime must only use the manifest-pinned artifact. This improves resumability and memory behavior; it does not turn the browser VM into a host-kernel security boundary.

## Data minimization
Learning progress does not collect or retain a learner's birthday or other unnecessary date-of-birth information.

## Release governance
Production deployment requires the GitHub `production` environment, required review/protection rules, and retained CI security/dependency reports. These repository-administration controls must be enabled in GitHub settings.


### Current deployment architecture
The browser VM uses the explicitly trusted Cloudflare ISO worker at `https://linuxterminal-iso.dshyleshkarthik7.workers.dev/`; there is intentionally no Netlify `/api/iso` Edge Function. ISO delivery uses the Cloudflare worker, while the small pinned SeaBIOS and VGABIOS files are downloaded and SHA-256 verified during the build and served as immutable static assets. Netlify remains the static application host and currently retains the authenticated Tutor/CSP/certificate application services; those services are not part of the high-volume ISO delivery path.


## Security and credential trust
The browser VM is an educational execution environment, not a hostile-code sandbox or host-kernel security boundary. Browser-side ISO SHA-256 verification protects artifact integrity in transit; it cannot make a modified client trusted.

A verified certificate proves that LinuxTerminal has an authentic signed assessment record. It does not prove presenter identity, unique authorship, invigilation, absence of collaboration, employment/university recognition, or professional accreditation.

## Learning ecosystem and content publication

The `/academy/` dashboard reads a generated knowledge graph built from canonical inventories and existing curriculum records. The graph is an index of resources and planned pathways, not proof that every roadmap item is a complete course. Language, DSA, project, career and certification tracks remain roadmaps until their individual content and assessment banks are authored and reviewed.

Command research records are drafts by default. A research record becomes eligible for the generated command-intelligence index only after it has timestamped passing execution evidence, verified HTTPS source records, all required verification flags, a quality score of at least 90, and a recorded human review. AI output and URL-shaped citations alone do not satisfy these gates. Existing hand-authored command pages retain their explicit editorial status.
