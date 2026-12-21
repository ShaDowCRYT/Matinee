# 0026: Overload guard (Phase 6)

Status: Accepted
Date: 2026-12-19
Source: Phase 6 (PRD F6 TRF-6)

## Problem

Rate limits control repeated requests from one user or IP, but a broad surge can still exhaust the process before those limits help. TRF-6 requires a graceful `503` with `Retry-After` instead of slow failures or crashes.

## Decision

- Add an in-flight request guard at the very start of the Express app, before the payment webhook mount and JSON body parsing.
- `MAX_INFLIGHT_REQUESTS` defaults to 200. At or above the limit, return `503 SERVER_BUSY` with `Retry-After: 2` and do not run the route.
- Decrement the counter on the first `finish` or `close` event so aborted requests cannot leak capacity.
- Exempt `GET /health` so deployment checks keep working, and `POST /webhooks/flutterwave` so verified payment callbacks are not dropped by the guard.
- This is a server guard only. The app's designed "Busy right now" state is a later UI task.

## Consequences

- The API sheds load early and gives clients a clear retry time.
- Payment callbacks are still accepted under load, preserving PAY-5 and PAY-6.
- The limit is environment-configurable and validated with Zod.
