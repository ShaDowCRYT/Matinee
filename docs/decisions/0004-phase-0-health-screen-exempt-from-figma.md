# 0004: Phase 0 health screen is exempt from the Figma rule

Status: Accepted
Date: 2026-12-08
Source: Phase 0, Task 4 (Expo app shell), developer decision

## Context

AGENTS.md rule 25 says never build a screen before the developer shares its Figma frame. Phase 0 needs an Expo app shell that shows the server health check before any product Figma frame exists.

## Decision

The Phase 0 health screen (`app/src/screens/HomeScreen.tsx`) is a developer diagnostics screen, not a product screen. It is exempt from rule 25 and uses only the temporary design tokens in `app/src/theme/tokens.ts`. Rule 25 applies to every product screen from Phase 7 onward.

The health screen is not added to the PRD screen list.

## Consequences

- The Phase 0 shell can exist without a Figma frame.
- Temporary tokens stay as placeholders until real Figma-based tokens replace them.
- No product screen may be built without its Figma frame from Phase 7 on.
