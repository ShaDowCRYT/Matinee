# Accessibility and layout check (Phase 8e)

Reviewed every screen against 360 x 800 and 412 x 915 with the 24 pt side margins, a maximum system font scale of 1.4, and both themes.

## Findings and fixes

- **Fixed widths above 360 minus side margins:** none. The widest fixed blocks are the ticket QR tile (264 pt), onboarding art (240 pt), and movie posters (140 pt); all fit inside the 312 pt content width at 360. New Account and About screens use flex containers, wrapping text, and scroll views, with no fixed width over 312.
- **Text at 1.4:** `Text` applies `maxFontSizeMultiplier={1.4}` and allows font scaling. Single-line captions on the Home hero and My Tickets rows clipped at 1.4; both now allow two lines. Account email and About notice wrap instead of truncating. Buttons and chips use minimum heights and padding rather than fixed heights, so they grow with text.
- **Clipping:** Account and About content scrolls; BottomSheet appearance and logout content is short and wraps. The QR tile keeps its fixed 240 pt code size inside a 264 pt tile so it stays scannable in both themes.
- **Touch targets:** every Pressable is at least 44 x 44, including the hidden About version long-press target (44 pt minimum), SettingsRow (52 pt min height), back buttons, toast actions, and seat remove buttons.
- **Pressable accessibility roles:** added a `scripts/verify.mjs` scan that fails if any `Pressable` or `TouchableOpacity` in `app/src` (outside tests) has no `accessibilityRole`. The scan passes with zero hits; new Account, About, SettingsRow, SystemState and ErrorBoundary controls include roles and labels.
- **Colours:** screens read colours from `useTheme()`; no raw hex/rgba exists outside `app/src/theme/tokens.ts`. The ticket QR uses the fixed light palette token values for scanner contrast in both themes. The TMDB logo is the unmodified PNG supplied by the developer and is not recoloured.
- **TMDB logo:** shown at its original 190.24:81.52 proportions (`140 x 60`), accessibility label "TMDB logo", on its own card in About and in the gallery. The required notice text appears directly under it.
- **System states:** busy (429, 503, SERVER_BUSY) shows the Busy EmptyState with "Retry now" and a visible "Retrying in N s" countdown from Retry-After; network failure shows Offline; everything else shows Error. The root ErrorBoundary shows an Error EmptyState with "Try again" and sends a scrubbed, personal-data-free Sentry event.
- **Session end:** a rejected refresh clears the session, shows the info Toast "Your session ended. Sign in again." and routes to Welcome.

## What to check on the phone

1. Set Android font size to the maximum (1.4 cap), then visit Account, About, Home, Film detail, Seat selection, Ticket and Checkout: check text wraps and nothing is cut off.
2. Turn TalkBack on and move through the seat map (every seat reads row, number, wheelchair and state; held/sold are announced disabled) and the Ticket screen (QR tile label, admit stamp, seats/cinema/screen columns).
3. Switch between dark and light in Account > Appearance (and via the phone system setting with System selected); confirm all text, states and the QR tile stay readable and the choice survives an app restart.
4. Long-press the version text on About in a dev build to open the gallery; in a release build confirm long-press does nothing.
5. Trigger one busy state (or wait for 503/429) and confirm the countdown text counts down and retries automatically, and that Retry now works.
