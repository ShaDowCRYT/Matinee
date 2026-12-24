# 0028: Fonts and gradient

Status: Accepted
Date: 2026-12-23
Source: Phase 7

## Context
Phase 7 needs the locked typography and a small set of visual effects.

## Decision
- Added app packages: `expo-font`, `@expo-google-fonts/dm-sans`, `@expo-google-fonts/dm-serif-display`, `expo-linear-gradient`, `react-native-reanimated`, `react-native-gesture-handler`, `expo-haptics`, `expo-image`, `react-native-svg`, `expo-dev-client` (and `react-native-worklets` because Reanimated required it).
- Fonts are loaded in root layout with `expo-font` / `useFonts` and splash is held until ready.
- One named font file per weight (React Native cannot pick custom font weight by number): DMSerifDisplay 400 (+ italic), DMSans 400/500/600/700.
- `expo-linear-gradient` is used only for `PosterFade` and `Skeleton` shimmer.

## Consequences
- No numeric fontWeight for custom fonts; use token fontFamily names.
- Gradients remain limited to the two approved components.
