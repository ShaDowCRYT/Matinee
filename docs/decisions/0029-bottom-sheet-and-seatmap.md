# 0029: Bottom sheet and SeatMap

Status: Accepted
Date: 2026-12-23
Source: Phase 7 (D-9, PRD F8 CMP-5)

## Context
Phase 7 needs a bottom sheet and an interactive seat map with no banned libraries.

## Decision
- BottomSheet is built with `react-native-reanimated` + `react-native-gesture-handler` only (no bottom-sheet library, D-9). It has collapsed/expanded states, drag handle, velocity snap, scrim when expanded, top radius xl, 1pt border, no shadow.
- SeatMap is a controlled component driven by server-shaped seats + seatStates + selectedIds.
- Seat visuals use shape/icon + color (never color alone): available outline, selected amber+check, held dashed+clock, sold dim+cross, wheelchair icon.
- Layout uses `gridRow/gridCol`; row labels on both sides; "Screen this way" marker; legend.
- Gestures: pinch zoom 1..2.5, pan, double-tap toggle (UI thread transforms). Seats are 28pt in overview and >44pt at max zoom.
- Performance: memoized seat cells, stable callbacks/ids, no gesture-driven React re-renders.
- Pure logic extracted to `seatMap.logic.ts` (`buildSeatGrid`, `seatLabel`, `nextSelection`, `makeLargeSeatFixture`) with tests.

## Consequences
- Future seat-selection screen composes this component; business rules remain server-side.
