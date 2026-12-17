---
inclusion: auto
name: razorpay-billing
description: Use when working on payments, checkout, subscriptions or Razorpay webhooks. Covers the payments package, server-side amounts, signature verification and what is still scaffold.
---

# Razorpay billing

Code: `packages/payments/src` (`types.ts`, `razorpay.ts` client, `webhook.ts` verification and event mapping). Routes: `apps/web/src/app/api/payments/{order,verify,webhook}`. Enable with `FEATURE_PAYMENTS=true` and the `RAZORPAY_*` env vars.

## Rules

- **Amounts come from the server.** `/api/payments/order` looks up the plan price. Never accept an amount from the client.
- Amounts are integers in the smallest unit (paise for INR).
- **Verify before trusting.** Checkout success is confirmed by `/verify`, which checks the HMAC signature of `order_id|payment_id` with the key secret. Do not mark anything paid on the client callback alone.
- **Webhooks** are verified against the raw body with `RAZORPAY_WEBHOOK_SECRET` using constant-time comparison. Read the raw text body, verify, then parse. Reject on mismatch with 400.
- Handle webhooks idempotently. Razorpay retries. Key work on the event ID or payment ID.
- Log IDs and statuses only. Never log secrets or card data.

## Status

IMPLEMENTED: order creation, signature verification, webhook verification and event mapping (tested).
SCAFFOLD: the webhook route audit-logs events but does not update the `subscriptions` table. Finish it by mapping `subscription.activated`, `subscription.charged`, `subscription.cancelled` and `subscription.halted` to rows in `packages/db/src/schema.ts`.
Unverified live: real checkout and webhook delivery. Test in Razorpay test mode with a tunnel to `/api/payments/webhook`.

## Add a plan

Add it to `plans` in `apps/web/src/lib/marketing.ts`, which the order route reads (the pricing page renders from the same list), and add a test that the order amount matches the plan.
