# 0005. CSP without script unsafe-inline

Status: accepted. Supersedes the earlier trade-off in `docs/security.md`.

## Context

Next.js emits inline scripts on every page (bootstrap and the `self.__next_f.push` payload). The previous policy allowed `'unsafe-inline'` in `script-src` because per-request nonces force dynamic rendering, which would end static marketing pages.

## Decision

- Prerendered web pages: after `next build`, `apps/web/scripts/csp-hashes.mjs` hashes every executable inline script in `.next/server/app/**/*.html` and writes one `Content-Security-Policy` header rule per page into `routes-manifest.json` (also the standalone copy). A catch-all rule built from the `_not-found` page is listed first, so 404 responses are covered and exact routes override it.
- Dynamic web routes (`DYNAMIC_PREFIXES` in `apps/web/src/lib/security.ts`) and all admin routes: middleware creates a nonce and sets it in the request and response CSP. Next.js stamps the nonce on its scripts. Admin's root layout calls `connection()` so no admin page is prerendered.
- JSON-LD uses `type="application/ld+json"`, which the browser never executes. PostHog runs from the bundled `posthog-js`, so there is no inline snippet.
- Development keeps `'unsafe-inline'` and `'unsafe-eval'` for HMR.

## Alternatives

- **Nonces everywhere:** simplest, but makes marketing pages dynamic.
- **`experimental.sri`:** adds `integrity` to external scripts only. Built HTML still has unhashed inline scripts, so `script-src 'self'` alone blocks Next.js bootstrap.
- **Two builds with a hash file read by middleware:** avoids editing the manifest but doubles build time and needs identical output between builds.

## Consequences

- The build edits `routes-manifest.json`, a generated file, through a script. If Next.js changes the manifest format, the script and `tools/e2e/tests-csp` fail.
- Pages with ISR or per-request content must be added to `DYNAMIC_PREFIXES`.
- `style-src` keeps `'unsafe-inline'`.
