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
