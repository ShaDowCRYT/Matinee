# 0037: Sign-up password policy, breach check and login timing

Status: Accepted
Date: 2026-12-26
Source: Phase 8a security change

## Context
A 10-character minimum alone allows trivial passwords such as `password123` or a breached password. Sign-up needs server-side strength checks that do not leak passwords to a third party and do not break existing accounts that were created before this policy. Unknown-email login must also take comparable time to a wrong-password login so it does not reveal which emails are registered.

## Decision
- `server/src/modules/auth/passwordPolicy.ts` owns one pure async function `validatePassword(password, email, options)` plus `createPwnedBreachChecker(config)`. Normalisation is NFKC; length is counted in Unicode code points with a minimum of 10 and a maximum of 128; email maximum is 254.
- Reasons are returned in the stable order `TOO_SHORT`, `CONTAINS_EMAIL`, `TOO_SIMPLE`, `TOO_COMMON`, `BREACHED`. `CONTAINS_EMAIL` checks the lowercased local part when it is at least 4 characters, or the word `matinee`. `TOO_SIMPLE` catches a single repeated character, a repeated short pattern covering the whole password, and a whole straight ascending or descending digit or lowercase-letter run. `TOO_COMMON` uses an exact lowercased match against `COMMON_PASSWORDS_10_PLUS`.
- The blocklist in `server/src/modules/auth/commonPasswords.ts` comes from SecLists `Passwords/Common-Credentials/Pwdb_top-10000.txt` (`danielmiessler/SecLists`, MIT licence), filtered to length >= 10, lowercased and deduplicated (790 entries). Length plus a blocklist plus simplicity checks is preferred over composition rules (uppercase, digits, symbols), which encourage predictable substitutions without improving strength.
- Breach check uses Have I Been Pwned k-anonymity: SHA-1 of the NFKC password, only the first 5 uppercase hex characters sent to `https://api.pwnedpasswords.com/range/<prefix>` with `Add-Padding: true`, 2 second timeout, matching the remaining 35 hex characters. A timeout or non-2xx response fails open with one warning that contains no password, hash or prefix. `PASSWORD_BREACH_CHECK=on|off` defaults to `on` when `NODE_ENV=production` and `off` otherwise; local proof scripts and future k6 load tests set `PASSWORD_BREACH_CHECK=off` and never call HIBP. `npm run password-policy:check` in `server` runs a live HIBP proof and an unreachable-host fail-open proof, saving only reasons and booleans to `docs/proofs/auth-password-policy-check.txt`.
- Weak sign-up returns `400` with `{ error: "Weak password", code: "WEAK_PASSWORD", details: { reasons } }`. `server/src/lib/errors.ts` and `server/src/middleware/errorHandler.ts` already supported optional `details`.
- Login does not apply the policy: `loginSchema` caps length at 128, so existing weak passwords still sign in. Unknown emails run a dummy argon2 verify against a cached valid hash so the response time matches a wrong password. Argon2 parameters in `server/src/lib/password.ts` (`Argon2id`, 19 MiB, 2 iterations, parallelism 1) already meet the OWASP minimum and were not changed.
- `EMAIL_TAKEN` is returned before `WEAK_PASSWORD` on sign-up so account-existence feedback stays consistent with the existing app copy. This reveals whether an email is registered, but sign-up is already rate-limited per IP and per email (AUTH-5), and preserving the current sign-up usability trade-off is preferred to changing the app's account-recovery copy in this step.
- The app maps `WEAK_PASSWORD` reasons under the password input using the exact copies in `app/src/api/errors.ts`, showing only the first reason in priority order. The sign-up hint in `app/src/features/auth/password.ts` and `docs/design/SPEC.md` is `"Use at least 10 characters. A phrase of a few unrelated words works well."`; the client-only short check keeps `"Use at least 10 characters."`.

## Consequences
- No password, SHA-1 hash or HIBP prefix is logged; tests inject a fake range fetcher and never use the network.
- There is no offline breach check: when HIBP is unreachable, a breached password can still be accepted, and production retries are not queued.
- Proof scripts share `server/scripts/proofPassword.ts`, which derives a distinct strong password from a seed so checkout and refunds proofs can sign in as the same customer.
