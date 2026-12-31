# Live payment project standards checklist

This checklist compares Matinee with the practices a real live payment system must meet.

| Standard | Matinee | Why |
|---|---|---|
| Append-only ledger | Done | `ledger_entries` has a database trigger that blocks UPDATE and DELETE; every charge and refund is a row. |
| Append-only payment log | Done | `payment_logs` records every payment state change and decision with an append-only trigger, allow-listed metadata, and dedupe keys. |
| Idempotency keys on every money call | Done | Checkout requires `Idempotency-Key`; refund jobs use deterministic `refund-<orderId>` job ids and ledger idempotency references. |
| Webhook signature plus verify-by-id plus amount, currency and reference checks | Done | `POST /webhooks/flutterwave` checks `verif-hash` in constant time; the worker verifies the transaction by provider id and matches `tx_ref`, cents, and currency. |
| Unique event ids | Done | `webhook_events.event_id` is unique; duplicate deliveries are skipped or re-enqueued safely. |
| Money in integer minor units | Done | All amounts are integer cents; conversion happens only inside the payment adapter. |
| Refunds through a job with a deterministic id | Done | BullMQ `refund-<orderId>` jobs with exponential backoff and a failed list; accepted refunds append one negative ledger row. |
| Late and duplicate payment handling | Done | Late payments are honoured when seats are free, otherwise charged and refunded; late payments on failed orders move to `refund_pending` and queue one refund. Duplicates are no-ops. |
| Rate limits and abuse protection | Done | Redis fail-closed rate limits on auth, holds, checkout, search, waiting room, webhook, and rejected-signature payment logs; overload guard in front of routes. |
| Least-privilege roles checked on the server | Done | `requireAuth` and `requireAdmin` reload the user and role from the database on every admin request; ownership checks return 404 for other users' orders. |
| Secrets only in the environment and rotated after any leak | Done | Secrets live only in server environment variables; `.env` is ignored; `.env.example` has names only; verify checks for tracked secrets. |
| Audit trail of admin actions | Done | Showtime cancellation is admin-only and writes an admin-actor entry in `payment_logs` plus an audit log line. |
| Automated reconciliation against the provider | Not done | A live system must add a scheduled job that compares orders, ledger rows, and refunds with Flutterwave transactions and reports or repairs drift. |
| Alerting on stuck refunds and failed webhooks | Not done | A live system must add alerts when `REFUND_STUCK` or continuously failing webhook jobs occur and route them to an on-call channel. |
| Database backups and a tested restore | Not done | A live system must enable automated encrypted backups and regularly test a restore drill with a recorded recovery time. |
| Data retention and deletion policy | Not done | A live system must define legal retention periods, a scheduled deletion process for personal data, and evidence that payment rows kept for compliance exclude personal data. |
| Runbook for stuck payments | Not done | A live system must document who to page, how to inspect `payment_logs`, how to verify a payment with the provider, and how to refund manually. |
| Dependency audit in CI | Done | CI runs `npm audit` and blocks high and critical findings. |
| Separate test and live keys | Done | Matinee uses Flutterwave test mode only; production configuration is kept separate from local test keys and never placed in the app. |
