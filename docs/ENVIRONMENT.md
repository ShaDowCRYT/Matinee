# App environment variables

Only these `EXPO_PUBLIC_` variables exist in the app:

| Variable | Where used | Why it is safe to ship |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | `app/src/api/apiUrl.ts` | Public base URL of the Matinee API (for example `http://192.168.1.10:3100`). A URL is not a credential; it is visible to every client that talks to the server. |
| `EXPO_PUBLIC_SENTRY_DSN` | `app/src/lib/sentry.ts` | Sentry ingest endpoint/project key for error reporting. A DSN can only send events to that Sentry project; it cannot read data or perform admin actions. It is the one DSN allowed by name. |

**Rule:** no secret may ever use the `EXPO_PUBLIC_` prefix. Expo embeds those values in the app bundle, so anyone can read them. Server secrets live only in server environment variables and never appear in the app or in git. `scripts/verify.mjs` fails if any `EXPO_PUBLIC_` variable name contains `KEY`, `SECRET`, `TOKEN` or `PASSWORD` (the Sentry DSN is allowed by name). `app/.env.example` lists names only.
