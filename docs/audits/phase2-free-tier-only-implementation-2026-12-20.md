# Phase 2 — Free-tier-only implementation plan

Date: 2026-12-20
Constraint: Workers Free only. No paid Cloudflare services, no Netlify builds/deploys/Agent Runner, no new paid vendor.

## Verified current configuration

- `cloudflare/wrangler.jsonc` declares the `linuxterminal-iso` Worker, cache, observability, and the existing 120 requests / 60 seconds `ISO_RATE_LIMITER` binding.
- It does not declare D1, Durable Objects, an identity issuer/audience/JWKS setting, or an auth/session secret.
- `cloudflare/iso-worker.ts` currently accepts GET/HEAD/OPTIONS for manifest, firmware, and ISO byte ranges. It does not authenticate a user or enforce a per-user daily launch.
- CORS currently allows the production site and Netlify deploy previews. This must be narrowed/updated as part of an authenticated browser flow, not by adding a wildcard.
- Existing chunk cache keys are public and origin-varying. Once sessions are introduced, authenticated responses must never be stored in a shared cache keyed only by artifact/range/origin.

## Free-tier options checked against current Cloudflare pricing docs

Cloudflare's published Workers Free plan currently includes:
- Workers: 100,000 requests/day, 10 ms CPU per request.
- D1: 5 million rows read/day, 100,000 rows written/day, 5 GB total storage, up to 10 databases.
- SQLite-backed Durable Objects: 100,000 requests/day and 13,000 GB-s/day included; KV-backed Durable Objects are not available on Free.

References:
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/

These are included allowances, not unlimited service. D1 and Durable Object overage behavior/plan terms must be checked on the actual account before enabling anything. No account plan, current usage, or spending limit was inspected; never assume the account is on Free merely because the user requested Free-only.

## Selected no-new-paid-service approach

Use the existing Cloudflare Worker plus a SQLite-backed Durable Object, but only if the account dashboard confirms Workers Free and the feature is available within the account's included allowance. A Durable Object is preferable to D1 here because a per-user object gives a naturally serialized reservation operation without a shared hot table. Keep one object per HMAC-derived verified identity subject (not raw email, client-supplied ID, or IP).

The DO must:
1. Atomically reserve one launch per authenticated user per UTC day.
2. Store a stable idempotency key so retried launch requests return the same reservation/session rather than consuming a second slot.
3. Issue an opaque, short-lived MAC-protected session bound to user subject, artifact digest/version, launch date, and expiry.
4. Validate session on every manifest and chunk request; all chunk/range requests within the session are allowed without another quota write.
5. Reject expired sessions, artifact-version mismatches, invalid signatures, and missing identity.
6. Keep the existing IP limiter as a separate abuse limiter.
7. Fail closed on quota storage failure; never fall back to IP-only daily quotas.
8. Ensure no token or authorization header is included in cache keys, CDN cache, logs, analytics, or error text. Prefer no-store for authenticated manifest/control responses; if chunk caching is retained, only cache immutable public bytes after a separately authenticated authorization gate and ensure authorization is performed before every cache hit.

## Authentication gate

The existing site uses Netlify Identity in other edge handlers, but the ISO Worker has no documented JWT verification contract. Before coding auth, obtain the exact issuer, audience, JWKS/signature algorithm, and token source from the production identity configuration. Verify JWT cryptographically using Web Crypto and a trusted key set; enforce issuer, audience, expiry, not-before, and allowed algorithm. Do not trust a decoded JWT payload or client-provided user ID. Do not add secrets or guessed values to Wrangler.

Because the user has prohibited Netlify usage, this is source/config inspection only: do not run Netlify CLI, deploy previews, builds, or Agent Runner.

## Required implementation tests

- DO serialization: two concurrent first launches for the same identity/day yield exactly one reservation.
- Idempotent retry returns the original reservation.
- Different users can launch independently.
- UTC date boundary behavior.
- Session signature, expiry, artifact digest binding, replay and malformed token behavior.
- Missing/invalid/revoked JWT and JWKS rotation.
- Storage outage fails closed.
- Every chunk request is authenticated before cache lookup; range response and checksum behavior remains correct.
- Authenticated responses cannot leak across users through cache.
- Preview test downloads all 21 Developer Alpine chunks, reconstructs exact 691,011,584 bytes, verifies pinned whole-file SHA-256, and boots the VM.
- Exercise Alpine Virt 3.24.1, Linux 4, SeaBIOS and VGA BIOS range/fallback paths with digest verification.

## Current status and stop conditions

This document is a plan, not a code implementation. No Durable Object binding or namespace has been created, no production config has been changed, no paid resource has been enabled, and no Worker has been deployed.

Do not claim Phase 2 complete until the authentication contract is established, the DO and tests are implemented, the actual Free plan/usage is confirmed, the complete ISO transfer and VM boot pass, and each backup path is verified. If the account's Free quota would be exceeded, stop rather than allowing charges.
