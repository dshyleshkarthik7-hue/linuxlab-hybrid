# Phase 2 — Edge delivery audit and safe rollout plan

Date: 2026-12-20
Base: `main`
Scope: Developer Alpine, Alpine Virt 3.24.1, Linux 4, v86 firmware, Cloudflare Worker delivery.

## Verified repository facts

- `cloudflare/iso-worker.ts` is the deployed Cloudflare Worker source for `linuxterminal-iso`.
- The production Worker route is `linuxterminal.me/api/iso*`; its workers.dev endpoint is also enabled.
- The Worker currently uses the `ISO_RATE_LIMITER` binding with a 120 requests / 60 seconds simple limit, keyed by `CF-Connecting-IP`.
- That limiter runs before manifest, firmware, and image handling. It is a request limiter, not a one-launch-per-user-per-day policy. Applying a one-per-day limit to every request would break multi-chunk Developer Alpine downloads.
- Developer Alpine is pinned at 691,011,584 bytes with SHA-256 `9a4683039f356b6bdfa40897f1985b39d5a02e0f46d477e427e8262401301211`.
- `artifacts/developer-alpine-chunks.json` is explicitly `template-not-deployable`; all 21 chunk hashes are empty. The Worker correctly fails closed when this manifest is not ready.
- `artifacts/manifest.json` currently routes Alpine Virt and Developer Alpine to Cloudflare Worker; Linux 4 routes to `/api/linux4-iso`, implemented as a Netlify Edge Function. Firmware is pinned to GitHub Releases with a pinned raw-v86 fallback.
- The source architecture documentation says large Developer Alpine must not be buffered as a single Netlify function response; it is chunked through the Cloudflare Worker.

## Cloudflare account observations

- Production Worker: `linuxterminal-iso`, deployed version observed at 100% traffic.
- Route observed: `linuxterminal.me/api/iso*`.
- `workers.dev` endpoint enabled.
- Worker observability setting is enabled; traces are currently disabled.
- A separate `linuxterminal-iso-preview` Worker exists with its own rate-limit binding.
- These are configuration observations, not synthetic download tests or proof of actual end-user traffic.

## Required design before implementing a daily launch cap

Do not change the existing `ISO_RATE_LIMITER` to 1/day. It is called for every chunk and firmware request and would block legitimate downloads.

Implement a separate launch authorization flow:
1. Identify a learner using a verified account/session identity; do not treat a raw IP address as a user identity.
2. Enforce one launch authorization per authenticated user per UTC day using an atomic durable store (e.g. a Durable Object keyed by a privacy-preserving user hash).
3. Issue a short-lived signed download session/token after authorization.
4. Permit all bounded range/chunk requests carrying that session token without consuming another daily launch.
5. Keep a separate abuse limiter for chunk throughput and unauthenticated requests.
6. Fail closed for launch authorization if durable state is unavailable; do not silently bypass the daily limit.
7. Add concurrency tests proving two simultaneous launch attempts cannot both win, plus token expiry, UTC rollover, and retry tests.

## Integrity and artifact gates

- Obtain the exact 691,011,584-byte `alpine.iso` from an approved source.
- Verify whole-file SHA-256 against `artifacts/manifest.json` before generating chunk hashes.
- Generate all 21 32-MiB chunk digests from those exact verified bytes using `scripts/generate-developer-chunk-manifest.mjs`.
- Verify byte ranges and chunk hashes independently, including the shorter final chunk.
- Do not invent, copy, or weaken any hash.
- Keep the Developer Alpine manifest endpoint disabled (503) until the generated manifest is complete and validated.
- Run real range-download and end-to-end VM boot tests before production rollout.

## Rollout plan

1. Implement the independent daily launch authorization and signed chunk-session mechanism in a new PR.
2. Add functional Worker tests for range requests, abuse limiting, concurrency, and token expiry.
3. Keep current Cloudflare production routes unchanged while testing the preview Worker.
4. Verify Linux 4, Alpine Virt, Developer Alpine, SeaBIOS, and VGA BIOS size/digest/range behavior with synthetic requests.
5. Configure primary/backup routing only after both paths are verified. Current repository architecture uses Cloudflare for Alpine images and Netlify Edge for Linux 4; do not claim all artifacts use one primary Edge path until routing and tests actually prove it.
6. Enable Worker traces only with reviewed data minimization; never log user tokens, full IPs, or download secrets.
7. Do not deploy production or change DNS/certificates as part of this source-only PR.

## Current blockers

- Real Developer Alpine artifact bytes are not present in the repository checkout; chunk hashes cannot be generated from the source tree.
- The requested one-launch-per-day policy needs an authenticated identity and separate durable authorization; the existing simple rate-limit binding is not sufficient.
- No production routing change is safe until the artifact and backup paths pass digest-verified range tests.

## Follow-up identity and enforcement inspection

A source-level search of the current authentication flow found that the existing Tutor edge handler authenticates users by forwarding the Bearer token (or cookie) to Netlify Identity's `/.netlify/identity/user` endpoint and accepts the returned `user.id`. The browser obtains the JWT from `netlifyIdentity.currentUser().jwt()`. This confirms an application identity provider exists, but it does **not** establish that the Cloudflare Worker can safely verify those tokens independently.

The ISO Worker currently:
- does not read an Authorization header or session cookie;
- does not authenticate a user;
- does not bind a launch to a user ID;
- does not issue or validate a download-session token; and
- applies its IP-keyed request limiter before even checking the requested route or cache.

Therefore the one-launch-per-day policy is not implemented today. A safe implementation still needs an explicit trust boundary. Acceptable options are (a) verify the existing identity JWT in the Worker using the provider's documented signing-key/JWKS and strict issuer/audience/expiry checks, or (b) call a trusted identity-verification endpoint and validate its response over HTTPS. Either approach must be paired with a durable atomic daily quota and a Worker-issued short-lived download token. Never trust a client-supplied user ID, an unsigned JWT payload, Origin, or IP as the account identity.

No identity-verification secret/JWKS configuration, issuer/audience contract, or Durable Object namespace is currently declared in `cloudflare/wrangler.jsonc`. The present Worker config declares only the simple IP rate-limit binding. This is the specific integration blocker; it is not safe to invent a signing secret, issuer, audience, or production binding.

The existing public ISO delivery contract and its tests also expect chunk requests to work without an authenticated session. A policy change must update the client, CORS preflight headers, cache-key/session handling, Worker tests, and rollout plan together. Do not partially add an auth check only to the manifest endpoint: the actual bytes endpoint must enforce the same session.

## Decision

Keep production behavior unchanged until the identity verification contract and Durable Object binding are deliberately configured and tested in preview. The current request limiter remains an abuse-control layer only; it must not be described as a per-user daily quota. No Netlify builds, deploys, or Agent Runner jobs are part of this work.

## Live Cloudflare architecture recheck (2026-12-20)

The Cloudflare API architecture diagrams were refreshed for both Workers:
- Production `linuxterminal-iso` is deployed at 100% on one version, with route `linuxterminal.me/api/iso*`, workers.dev enabled, logs enabled, traces disabled, and the `ISO_RATE_LIMITER` resource binding. No Durable Object binding was discovered.
- Preview `linuxterminal-iso-preview` is deployed at 100% on one version, has workers.dev enabled and its own `ISO_RATE_LIMITER` binding. No production custom route or Durable Object binding was discovered for the preview Worker.
- This is deployed configuration discovery, not proof of request traffic, successful artifact downloads, or end-to-end VM boot.

Cloudflare's current Rate Limiting binding documentation explicitly warns that simple rate-limit bindings are not strict globally coordinated counters; it recommends Durable Objects for strict limits. This reinforces the requirement not to repurpose the existing 120/min request limiter as a strict daily launch quota.

## Phase 2 completion checklist

| Requirement | Result |
|---|---|
| Production and preview Worker topology inspected | Complete (read-only) |
| Existing request limiter behavior inspected | Complete (source-level) |
| Authenticated identity trust boundary specified | Complete (design only) |
| Daily quota Durable Object | Not implemented; no binding/class exists |
| Signed session tokens for chunk transfer | Not implemented |
| Worker unit/concurrency tests for quota | Not implemented |
| Real Developer Alpine ISO verified against pinned digest | Blocked; full artifact bytes unavailable in repository/this execution |
| 21 chunk SHA-256 values generated from verified ISO | Blocked; current manifest remains template |
| Linux 4 / Alpine Virt / firmware end-to-end range tests | Not run |
| Primary/backup routing changes | Not made; existing architecture retained |
| Production Worker deployment | Not performed |
| TLS/DNS/security settings changes | Not performed; no defect requiring a safe immediate change was established |

## Phase 2 exit decision

Phase 2 is **not complete**. The documentation/audit portion is complete and the current production setup remains unchanged. It would be unsafe to mark the requested delivery and daily quota work complete without (1) a verified identity JWT issuer/audience/JWKS contract, (2) a Durable Object binding and concurrency-tested quota implementation, (3) the exact Developer Alpine artifact bytes matching the pinned size and SHA-256, and (4) verified backup range delivery for every artifact. No placeholder hash, guessed identity setting, or production bypass is acceptable.

## Correction: verified Developer Alpine artifact and Cloudflare preview (2026-12-20)

The earlier statement that the real ISO bytes were unavailable and the checked-in placeholder was still the only available state is superseded by a successful GitHub Actions run on the separate PR #98 branch.

Evidence:
- Commit: `de114782f74e56ce029a8830657d50890e0d4d1a`
- Workflow: `Deploy Cloudflare ISO Preview Worker`, run #9, run ID `50500124928`, conclusion `success`.
- CI for the same commit: run #2602, run ID `50500124918`, conclusion `success`.
- The workflow downloaded/streamed the pinned release artifact through `scripts/generate-iso-chunk-manifest.mjs` and logged: `Verified 691011584 bytes as 21 SHA-256 chunks`.
- It validated all chunk digests, contiguous byte ranges, complete coverage of the pinned artifact size, and the whole-artifact SHA-256 contract.
- `npm run test:iso-worker` and `npm run test:developer-chunk-manifest` passed.
- It deployed only the isolated `linuxterminal-iso-preview` Worker, version `b7286e0a-a321-45ed-a325-42ec8b6955b6`.
- A live request to the preview Worker's Developer Alpine manifest endpoint returned HTTP 200 and passed validation for 21 SHA-256 chunks.

This preview workflow used GitHub Actions and Wrangler to deploy the Cloudflare preview Worker. It did not invoke Netlify build, deploy, or Agent Runner operations. Its HTTP probe supplied a Netlify Deploy Preview Origin header solely to exercise the Worker CORS allowlist; that is not a Netlify build or deployment.

Important limitations:
- The verified generated manifest was produced inside the workflow workspace and served by the isolated preview Worker. The checked-in source manifest remains a fail-closed template; this run does not publish real chunk hashes into the repository.
- This verifies the preview manifest endpoint and its integrity metadata, not a full multi-range download of all 691 MiB, successful VM boot, or the Cloudflare backup path for Linux 4 and firmware.
- The successful preview deploy belongs to PR #98's branch, not PR #103 or production main. Do not treat it as a production rollout.

Updated checklist:
| Requirement | Result |
|---|---|
| Developer Alpine source artifact size and whole-file digest verified by CI generator | Complete |
| 21 chunk SHA-256 hashes generated and range coverage validated | Complete in workflow workspace |
| Cloudflare preview Worker deployed | Complete |
| Preview manifest endpoint returns valid 21-chunk manifest | Complete |
| Checked-in manifest promoted from template | Not done |
| Full chunk/range download and VM boot | Not verified |
| Per-user daily launch authorization and signed sessions | Not implemented |
| Durable Object quota and concurrency tests | Not implemented |
| Linux 4 / Alpine Virt / firmware fallback tests | Not run |
| Production Worker routing/deployment | Not changed |

Phase 2 remains open due to the daily authorization/session work, full artifact transfer/boot tests, and remaining artifact fallback validation. Do not claim that Developer Alpine's entire delivery path is fully production-ready based solely on the manifest endpoint.

## Durable Object quota cost and implementation constraint (checked 2026-12-20)

Cloudflare's current documentation confirms SQLite-backed Durable Objects provide transactional, strongly consistent, serializable storage and are the appropriate primitive for an atomic per-user daily launch quota. A per-user object (derived from a server-verified identity subject) avoids a global singleton bottleneck. The existing Rate Limiting binding is explicitly not a strict globally coordinated counter and must remain a separate abuse-control layer.

Cost must be checked before enabling this in production: Cloudflare's current published pricing lists SQLite Durable Object storage and compute separately. On Workers Free, the published included SQLite limits are 5 million rows read/day, 100,000 rows written/day, and 5 GB total stored data; paid-plan overages may incur charges. The account's actual plan and spending controls were not verified in this task. Therefore do not create/enable a production namespace or deploy a quota implementation until the account owner confirms acceptable cost limits. This respects the instruction to avoid unnecessary paid infrastructure.

Implementation contract for the next PR:
- Verify the Netlify Identity JWT cryptographically in the Worker against the configured issuer, audience, expiry, and current signing keys; do not trust decoded payloads or user IDs supplied by clients.
- Hash the verified immutable identity subject before using it as the Durable Object name.
- Use one SQLite-backed Durable Object per subject with an atomic transaction to reserve a daily launch slot and persist an idempotency key.
- Return a short-lived opaque, signed or MAC-protected download session bound to subject, artifact version, expiry, and daily reservation.
- Validate that session on every manifest/chunk request; allow multiple byte-range requests within the session without charging another daily slot.
- Do not place bearer tokens or session secrets in URLs, cache keys, logs, analytics, or error messages. Ensure shared CDN caching cannot leak authenticated responses between users.
- Add tests for simultaneous launches, duplicate idempotency keys, UTC day rollover, expiry, artifact-version mismatch, revoked/invalid identity, malformed ranges, and Worker/Durable Object outage.
- Keep production routes unchanged until preview tests pass and the full image transfer/boot is verified.

No Durable Object namespace, JWT secret, issuer/audience setting, or production deployment was created or changed during this audit.


## Free-tier-only implementation decision (2026-12-20)

The free-tier comparison was rechecked against Cloudflare's current documentation. This replaces the earlier blanket caution that a Durable Object necessarily requires paid infrastructure.

### Options checked

| Option | Free-tier fit | Correctness for a strict daily per-user quota | Decision |
|---|---|---|---|
| SQLite-backed Durable Object, one object per verified user | Available on Workers Free; Free-plan limits apply. SQLite storage on Workers Free is not charged; operations may fail after included limits are exceeded. | Strongly consistent, serialized per-object state; supports atomic per-user reservation and idempotency. | **Preferred free-tier design**, subject to confirming the Cloudflare account is actually on Workers Free and accepting fail-closed behavior at quota exhaustion. |
| Cloudflare D1 | Workers Free includes 5M rows read/day, 100K rows written/day, 5 GB total storage, and 10 databases. | SQL transactions/batch can enforce uniqueness, but a shared database centralizes writes and daily limits across all users. | Viable alternative if an existing free D1 database is already provisioned; none is bound to this Worker. Do not create another database before checking account usage. |
| Workers Rate Limiting binding | Existing binding already configured. | Not a strict globally coordinated daily counter; counts every chunk/firmware request and is IP-keyed. | Keep as abuse protection only; never use for one launch/day. |
| Workers KV | Free-tier option. | Eventual consistency and no atomic compare-and-set reservation guarantee. | Reject for strict quota enforcement. |
| Existing Upstash limiter in Tutor edge function | External service; repository only proves URL/token env vars are required, not the account's plan or remaining free allowance. It runs in the existing Netlify edge function, not this Worker. | Lua script is atomic within Redis, but no verified cost/plan or Worker-side integration. | Do not introduce as a dependency or use it to bypass the no-Netlify constraint. |

Cloudflare's published Workers Free limits for SQLite-backed Durable Objects are 5 million rows read/day, 100,000 rows written/day, and 5 GB total stored data; daily limits reset at 00:00 UTC. Free-plan operations can fail when a limit is exceeded rather than automatically upgrading or charging. Cloudflare states Workers Free can use SQLite-backed Durable Objects; legacy KV-backed Durable Objects are not available to new Free-plan namespaces. D1 has the same row/storage ceilings, plus a maximum of 10 databases. D1 free-tier daily limits have been actively enforced since 2026-09-01. Review usage before depending on either service.

### Selected architecture under the strict free-only constraint

1. Use a SQLite-backed Durable Object namespace on Workers Free only; one object per privacy-preserving hash of the cryptographically verified account subject. No paid-plan upgrade, R2, Queues, paid KV, external Redis, or paid third-party service.
2. Add a small per-user table keyed by UTC day and idempotency key. Reserve the daily slot atomically in the object; do not make a global singleton.
3. If Free-plan read/write/compute limits are hit, return a controlled 503/429 and do not bypass the daily cap. Keep the existing IP request limiter separate.
4. Mint a short-lived MAC-protected session only after the reservation succeeds. Bind it to the verified subject, artifact digest/version, UTC reservation day, and expiry. Reuse that session across manifest and all chunk requests. Never put bearer credentials in query strings or shared cache keys.
5. Do not enable production routing or change existing delivery behavior until identity verification, concurrency, expiry, UTC rollover, cache isolation, and artifact transfer tests pass.

### Remaining hard blocker — identity verification

The repository's current Tutor handler calls `/.netlify/identity/user` with the browser's Bearer token/cookie and trusts the returned `user.id`. The ISO Worker has no such verification path, no JWT verification key/JWKS, no issuer/audience configuration, and no user identity binding. This repository evidence does not provide a safe way for the Cloudflare Worker to independently verify a learner. Do not decode an unverified JWT, accept a client-supplied user ID, or trust Origin/IP as identity. Because the requested scope excludes Netlify operations, do not add a Netlify call from the Worker as a workaround.

Before writing the enforcement code, the owner must supply/confirm a verifier contract that can be validated entirely within the Cloudflare Worker (issuer, audience, signing algorithm, key/JWKS URL and rotation behavior, immutable subject claim, and revocation/session policy), or authorize a different non-Netlify identity-verification service that is already available at no cost. No credential or verifier contract was found in repository configuration. The account's Cloudflare plan and current quota usage are also not visible from the Worker architecture inspection; do not assume they are Free just because this task requires Free.

### Phase 2 status after free-tier review

- Free-tier comparison and implementation choice: complete.
- Existing production/preview Worker topology and request limiter review: complete (read-only).
- Verified Developer Alpine manifest generation in isolated preview workflow: complete as documented above.
- User identity verification contract: blocked.
- SQLite Durable Object implementation and concurrency tests: not implemented (blocked by identity contract and unconfirmed account plan/usage).
- Full artifact range download, VM boot, Linux 4/Virt/firmware fallback verification: not completed.
- Production route/config/deployment changes: none.
- Netlify builds/deploys/Agent Runner: none.

**Phase 2 remains open.** The free-tier design is now selected, but implementing daily enforcement without a verifiable identity would create a false security boundary. No paid service or production resource has been created.


## Live Cloudflare account binding inventory (read-only, 2026-12-21)

A read-only Cloudflare API inspection was performed for the account that contains `linuxterminal-iso`:

- D1 database list: **0 databases**.
- Durable Object namespace list: **0 namespaces**.
- Production Worker script settings: only the existing `ISO_RATE_LIMITER` binding (120 requests / 60 seconds); no D1, Durable Object, service, or other authorization binding.
- Production Worker secret-name list: **empty**. No Worker secret is currently configured for a JWT signing key, shared verifier key, issuer, or audience. (The API does not reveal secret values; an empty name list is the relevant evidence.)
- Worker settings report `usage_model: standard`; this is not sufficient by itself to prove the account's billing plan or enforce a no-charge ceiling. The account plan and remaining daily quota must be confirmed in the Cloudflare dashboard before any new stateful resource is created.

This confirms that neither a pre-existing D1 database nor Durable Object namespace can be reused for free-tier quota enforcement. No resources were created. No Worker configuration was modified.

### Safe next step

Do not create a namespace or bind a new service until the account owner confirms Workers Free in the dashboard and supplies a non-secret verifier contract. Never paste the JWT signing secret into GitHub, chat, issue comments, or source files. If the existing Netlify Identity issuer is retained, its token verification method must be independently established (algorithm, issuer, audience, immutable subject, expiry, and key rotation); the Cloudflare Worker must then receive the required verifier secret as a Cloudflare Worker secret through the owner's secure dashboard/CLI workflow. If no supported local-verification contract exists, use a separately approved free identity provider or keep the per-user daily quota disabled rather than implementing spoofable identity.

**No implementation was deployed or activated.** The missing identity proof and absence of pre-provisioned free stateful storage are verified blockers, not merely uninspected assumptions.


## Follow-up implementation — Linux 4 moved off Netlify

Date: 2026-12-21

- Updated `artifacts/manifest.json`: Linux 4 primary URL now uses the existing `linuxterminal-iso` Cloudflare Worker with `image=linux4`.
- Updated `src/main-linux4.ts`: the Linux 4 VM fetches the pinned image through `TRUSTED_ISO_ORIGIN`.
- Updated `src/core/verified-iso-fetch.ts`: removed the Netlify Linux 4 special-case path and Netlify/site-origin fallback from the primary candidate list. Linux 4 now uses the same Cloudflare chunk proxy as the other ISO artifacts; pinned GitHub Release and Hugging Face fallback URLs remain in the Worker manifest.
- Updated repository contract tests to expect Cloudflare as the canonical Linux 4 ISO delivery path, rather than requiring the Netlify Edge function for Linux 4.
- No Netlify build, deploy, Agent Runner, or Netlify account operation was performed. No Cloudflare production setting or Worker deployment was changed.

### Verification still required

The source and contract updates are committed to the Phase 2 branch, but a green CI run and real HTTP range/boot checks have not yet been observed after these changes. The legacy Netlify Edge source and route configuration may remain in the repository; they are no longer selected by the Linux 4 application primary path. They have not been deleted because other project references and rollback implications have not been fully audited.

The Workers Free confirmation clears the plan-confirmation item. It does not supply an identity verifier contract, and the account has no existing Durable Object namespace or D1 database. Per-user daily launch enforcement therefore remains safely unimplemented until token verification can be established without accepting spoofable client identity. No quota resource has been created.


## Netlify ISO route retirement follow-up

- Removed the `/api/linux4-iso` edge-function mapping from `netlify.toml`.
- Removed the obsolete `netlify/edge-functions/linux4-iso.ts` implementation.
- Updated the Netlify/Cloudflare contract test to assert that no Linux 4 ISO edge route is registered in Netlify.
- The Linux 4 browser entry and verified fetcher now select the existing Cloudflare Worker as the canonical primary delivery path.
- The legacy Netlify function is removed from this branch; this does not deploy or modify any hosting account.

## Verification status (2026-12-21)

- GitHub contents API confirms the manifest, Linux 4 entry point, verified fetcher, Netlify route config, deleted edge handler, and contract test changes are present on `phase2/edge-delivery-hardening`.
- No GitHub Actions run is associated with the latest branch commit yet. Tests are therefore **not confirmed passing**.
- No live post-change Cloudflare range request or Linux 4 VM boot was performed.
- Daily per-user quota remains unimplemented: the Worker has no identity verification contract and no Durable Object namespace. Do not use an IP address, client-supplied user ID, or unverified JWT payload as an identity substitute.
- The existing 120 requests / 60 seconds IP limiter remains unchanged. It is request-level protection, not a daily user quota.
- No paid resource, Durable Object namespace, D1 database, Cloudflare production deployment, or Netlify build/deploy was created or run.


## Identity integration boundary — confirmed from repository source

The existing Tutor authentication path in `netlify/edge-functions/tutor.ts` does not expose a reusable public JWT verification contract. It forwards the Bearer token (or cookie) to the same site's `/.netlify/identity/user` endpoint and accepts the returned user `id`. The browser obtains the JWT from the Netlify Identity client.

That is a server-side identity-provider introspection flow, not a documented Worker-verifiable JWT/JWKS contract. Reusing it from the ISO Worker would introduce a Netlify dependency into the Cloudflare-only delivery/quota path, which is outside the owner's no-Netlify constraint. No issuer, audience, signing algorithm, public JWKS URL, or independently verifiable signing-key configuration was found in the repository or current Worker settings.

Therefore:
- Do not decode the JWT payload without signature verification.
- Do not trust a browser-supplied user ID.
- Do not call the Netlify Identity endpoint from the ISO Worker.
- Do not store daily quota counters against IP addresses as a substitute for account identity.
- Daily per-user quota remains a deliberate security gate until a no-Netlify identity provider/verification contract is supplied and its key lifecycle is confirmed.

The existing Worker remains protected by the separate 120 requests / 60 seconds IP limiter. This does not implement the requested daily account quota.
