# 0040: Account, system states, and accessibility polish (Phase 8e)

Date: 2026-12-31
Status: Accepted
Source: Phase 8e (PRD F7, section 5, UI-6, UI-9, UI-10; SPEC sections 0 and 6)

## Context

Phase 8e adds the Account and About screens, the shared system states, a root error boundary, session-ended handling, the TMDB attribution, and the accessibility/layout pass. The app is the only thing that changes; the server has no display name, payment history, region or help endpoints.

## Decisions

1. **Account rows match what the server can back.** Signed in: initials avatar from the email, email, "Signed in"; APP group with Appearance and About Matinee; ACCOUNT group with Log out and Log out of all devices. Guest view replaces the profile and ACCOUNT group with Primary "Sign in" and Secondary "Create account"; APP stays available. The Figma rows "Payment history", "Region" and "Help and terms" are omitted as deviations (no server support).
2. **Appearance is client state in SecureStore.** `matinee.theme` stores `system`, `dark` or `light` through existing `expo-secure-store` (no AsyncStorage). The theme provider restores it on launch and writes on change; System follows the phone setting. The row opens a BottomSheet with a three-option Segmented control.
3. **Log out everywhere uses a confirmation sheet.** Title "Log out everywhere?", body "You'll need to sign in again on every device.", Primary "Log out everywhere", Ghost "Cancel"; it calls `signOutAll` then routes to Welcome. Single Log out calls `signOut` then Welcome.
4. **About uses the official TMDB PNG and required notice.** `app/assets/images/tmdb-logo.png` is rendered by the `TmdbLogo` component at the original 190.24:81.52 ratio (140 x 60 default), unmodified in colour, contentFit contain, accessibility label "TMDB logo", on its own card (not a busy background). The notice is exactly "This product uses the TMDB API but is not endorsed or certified by TMDB." That matches TMDB's current developer FAQ, which also requires the logo in an About/Credits section, unmodified colour and aspect ratio, and less prominent than the app. The FAQ states no numeric minimum size; 140 x 60 is comfortably above small-print use and within the 312 pt content width at 360. App name and version come from `expo-constants`; long-pressing the version opens `/dev/gallery` only when `__DEV__` is true.
5. **Component gallery entry moved.** The temporary gallery button is removed from the Phase 0 health screen. The health screen is out of the user flow and only exists at the dev-only `/dev/health` route (redirects home outside dev). The gallery opens from the About version long-press in dev.
6. **One system-state mapper.** `api/errors.ts` treats status 429, status 503 and `SERVER_BUSY` as busy (with Retry-After), network/timeout as offline, and everything else as error. `SystemState` renders the shared EmptyState: busy has "Retry now", a visible "Retrying in N s" countdown from Retry-After (default 5 s), and automatic retry; offline/error use "Try again". All data-loading screens use this mapping (Home, Film detail, Search, Showtimes, My Tickets, Ticket, Checkout, Confirming, Seats, Waiting room, booking gate). Frames 11a-11e all exist: 11a busy on seats, 11b offline on Home, 11c error on Film detail (copy per SPEC), 11d saved listings on Home, 11e payment failed on Checkout and Confirming. No frame is missing. 11e keeps decision 0035's corrected copy ("You have not been charged. Your seats were released." and "Choose seats again").
7. **Root ErrorBoundary.** Class boundary wraps the app inside providers, shows EmptyState Error with "Try again" (resets the boundary), and sends a fixed safe Sentry exception plus tags, never the caught error message; the existing Sentry beforeSend scrub also redacts emails/tokens/passwords/headers/bodies.
8. **Session ended.** A rejected refresh clears SecureStore and marks a one-time session-ended notice in the store. A root watcher shows the info Toast "Your session ended. Sign in again." and replaces the route with `/welcome`.
9. **Accessibility and layout pass.** Added verify scans for Pressable/TouchableOpacity `accessibilityRole` and forbidden `EXPO_PUBLIC_` names; added `docs/ENVIRONMENT.md`. Fixed 1.4 text clipping on Home hero and My Tickets captions (two-line allowances), kept all fixed widths <= 312, and documented the phone checklist in `docs/A11Y-CHECK.md`. The QR tile intentionally uses fixed light token values for scanner contrast in both themes.
10. **Omitted rows and other deviations:** "Payment history", "Region", "Help and terms" (no server support); Account row vertical rhythm uses tokens (12 pt vertical) instead of SPEC's 14 pt to obey the token spacing rule; the TMDB logos page returned 403 to automated fetch, so the current developer FAQ attribution and branding rules were followed (exact notice above, no numeric minimum size stated); the PNG asset replaces the old unused blue-square SVG asset.

## Consequences

- Account and About work fully with existing server auth endpoints; no server change was needed.
- Busy, offline and error states behave the same on every loading screen and auto-retry busy states from Retry-After.
- Tests cover error-to-state mapping, Retry-After countdown math, theme preference storage in SecureStore, account initials/footer, session-ended notice state, Sentry scrubbing, TMDB notice text, and app version fallback.
