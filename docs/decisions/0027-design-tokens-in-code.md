# 0027: Design tokens in code

Status: Accepted
Date: 2026-12-23
Source: Phase 7

## Context
Phase 7 implements the Figma design system in code (AGENTS rule 24, PRD F7/F8).

## Decision
- `app/src/theme/tokens.ts` is the only source for colors, spacing, radius, type, motion, and elevation. Hex/rgba literals are allowed only there.
- `useTheme()` returns `{ scheme, color, toggle, setScheme }`; default follows system scheme and gallery can override.
- Dark/light color token keys are identical (tested).
- Contrast is enforced by tests (`contrast.ts` + `tokens.test.ts`): textPrimary/textSecondary/statusError/statusSuccess/statusInfo on surface+bg >= 4.5:1 in both themes; textOnAccent on accentDefault >= 4.5:1; textAccent on surface >= 4.5:1; seat outlines (seatAvailable, seatSelectedBorder, seatHeld, seatWheelchair) vs surface >= 3:1 in both themes.
- Figma match is enforced by test (`tokens.figma.test.ts`) against `docs/design-tokens.json` (colors, space, radius, type size/line height; 8-digit hex alpha stripped; nested `surface/raised` handled).
- Motion durations (fast 120 / base 200 / slow 320 ms) are code-side choices; they are not in Figma.
- Elevation includes only `elevation.toast` (y 8, blur 24, black 35%). No sheet elevation because Figma has none.
- Phase 8a adds two code-side `type` keys that do not exist in Figma (`docs/design-tokens.json`) and do not change any Figma-matched value: `displayItalic` (DMSerifDisplay_400Regular_Italic, 34/40) for the italic accent phrase in the auth headlines, and `captionSemiBold` (DMSans_600SemiBold, 12/16) for the active tab label. `tokens.figma.test.ts` passes unchanged.

## Consequences
- Visual changes must update tokens first, then components.
- Verify scans fail on color literals/raw font/radius outside tokens.
