---
inclusion: auto
name: posthog-analytics
description: Use when adding product analytics events, feature flags or user identification with PostHog. Covers the client and server wrappers, event naming and privacy rules.
---

# PostHog analytics

Code: `packages/analytics`. Import `@agilesaas/analytics/client` in browser code and `@agilesaas/analytics/server` in server code. The root barrel pulls `posthog-node` and must not be imported in client bundles.

## Setup

- Browser: `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`, initialised once by the provider in `apps/web`. `initClientAnalytics` does nothing without a key.
- Server: `createServerAnalytics({ key, host })` returns a no-op client when no key is set, so local dev and tests need no mocks. Call `shutdown()` on process exit to flush.

## Events

- Name events `object_action` in snake_case past tense: `checkout_started`, `contact_form_submitted`, `connection_added`.
- Capture on the server for money and security events (payment captured, role changed). Browsers can be blocked or forged.
- Properties are small and typed. Use IDs, plan names and counts.
- Identify with the internal user ID after sign-in. Call `identify` once per session.

## Privacy

- Do not send emails, names, message text, tokens or card data as properties.
- Respect consent. Do not initialise the client before consent where the law requires it.
- The admin app does not load analytics.

## Test

Unit test the code that decides when to capture by passing a fake `AnalyticsServer`. Do not hit PostHog from tests.
