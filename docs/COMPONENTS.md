# Components (Phase 7)

All components live in `app/src/components/` and use tokens via `useTheme()` / `tokens`.
No hex/rgba/font sizes/spacing/radii outside `app/src/theme/tokens.ts`.

## Text
- Purpose: typed text styles.
- Props: `variant` (display/title1/title2/headline/body/callout/caption/overline), `color` (token name), `align`, RN Text props.
- Variants/states: 8 type styles.
- Tokens: `tokens.type`, theme colors.
- A11y: `allowFontScaling`, `maxFontSizeMultiplier` 1.4.
- Example: `<Text variant="headline" color="textPrimary">Now showing</Text>`

## Button
- Purpose: primary actions.
- Props: `label`, `onPress`, `variant` (primary/secondary/ghost), `size` (medium/small), `loading`, `disabled`, `accessibilityLabel`.
- States: default/pressed/disabled/loading.
- Tokens: accent/surface/border/text/radius/space.
- A11y: role button, label, min 44x44, disabled/busy state, light haptic (respects reduce motion).
- Example: `<Button label="Continue" onPress={onContinue} accessibilityLabel="Continue to seats" />`

## Card
- Purpose: surface container.
- Props: `variant` (plain/tappable), `onPress`, `accessibilityLabel`, `children`.
- States: default/pressed (tappable).
- Tokens: surface/border/radius/space.
- A11y: tappable cards are buttons with 44px min height and label.
- Example: `<Card variant="tappable" onPress={open} accessibilityLabel="Open order">...</Card>`

## MovieCard
- Purpose: film poster card.
- Props: `title`, `posterUrl`, `ratingLabel`, `ratingValue`, `layout` (rail/list), `loading`, `onPress`.
- States: loaded/loading/no-poster.
- Tokens: radius/space/type/colors; Skeleton.
- A11y: label "`<title>, rated <x> out of 10`"; image label; 44px min target.
- Example: `<MovieCard layout="rail" title="The Long Night Ahead" ratingLabel="8.4" ratingValue={8.4} />`

## Input
- Purpose: text entry.
- Props: `kind` (text/password/search), `label`, `value`, `onChangeText`, `placeholder`, `error`, `disabled`, `accessibilityLabel`, `onClear`.
- States: default/focused/filled/error/disabled.
- Tokens: border/accent/statusError/surface/text/radius/space/type.
- A11y: label, 44px controls, password show/hide action label, clear button label.
- Example: `<Input kind="search" value={q} onChangeText={setQ} accessibilityLabel="Search films" />`

## Chip
- Purpose: selectable date/time.
- Props: `kind` (date/time), `label`, `sublabel`, `selected`, `disabled`, `soldOut`, `onPress`, `accessibilityLabel`.
- States: default/selected/disabled/soldOut.
- Tokens: accent/surface/border/text/radius/space.
- A11y: button role, selected/disabled state, min 44px.
- Example: `<Chip kind="time" label="7:00 PM" sublabel="$12" selected />`

## Badge
- Purpose: status/rating label.
- Props: `type` (paid/refunded/cancelled/soldOut/stale/rating), `label`.
- States: by type.
- Tokens: status/textAccent colors, radius/space/type.
- A11y: text role/label; meaning not color-only.
- Example: `<Badge type="paid" label="Paid" />`

## BottomSheet
- Purpose: modal bottom panel.
- Props: `open`, `onClose`, `title`, `children`.
- States: collapsed/expanded (drag/velocity).
- Tokens: surface/border/overlayScrim/radius/motion/space.
- A11y: close button + backdrop label, drag handle, reduce-motion respected.
- Example: `<BottomSheet open={open} onClose={close} title="Order summary">...</BottomSheet>`

## Skeleton
- Purpose: loading placeholder.
- Props: `shape` (line/block/poster/movieCard), `width`, `height`, `radius`.
- States: shimmer or static when reduce motion on.
- Tokens: surfaceRaised/borderSubtle/radius/space.
- A11y: hidden from screen readers.
- Example: `<Skeleton shape="poster" />`

## Toast
- Purpose: transient feedback.
- Props/provider: `ToastProvider`, `useToast().show({ type, message, action })`.
- States: success/error/info; auto-dismiss (errors with action persist).
- Tokens: status colors/surface/elevation.toast/radius/space.
- A11y: announced; alert live region; dismiss/action buttons >=44px.
- Example: `show({ type: "success", message: "Saved" })`

## EmptyState
- Purpose: empty/error/offline/busy screen state.
- Props: `type`, `title`, `body`, `actionLabel`, `onAction`.
- States: empty/error/offline/busy.
- Tokens: surface/text/icon/radius/space.
- A11y: labeled container; optional action button.
- Example: `<EmptyState type="offline" title="You're offline" body="Reconnect." />`

## SeatMap
- Purpose: interactive seat selection.
- Props: `seats`, `seatStates`, `selectedIds`, `onToggleSeat`, `maxSelectable`.
- States: available/selected/held/heldByMe/sold/wheelchair.
- Tokens: seat colors, space, motion.
- A11y: per-seat label "Row X, seat N, ..."; 44px hit area; haptics for select/blocked.
- Example: `<SeatMap seats={seats} seatStates={states} selectedIds={ids} onToggleSeat={toggle} maxSelectable={8} />`

## Helpers
- **Icon**: 18 SVG icons (search, check, close, clock, eye, eye-off, alert, wifi-off, chevron-left/right, star, ticket, film, home, user, wheelchair, info, check-circle).
- **Seat**: memoized seat cell.
- **SeatLegend**: seat-state legend.
- **ProgressRing**: circular progress.
- **PosterFade**: gradient fade over poster.
- **Screen/StateView**: layout/legacy state wrappers used by current screens.
