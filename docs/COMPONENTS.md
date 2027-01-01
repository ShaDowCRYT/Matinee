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
- States: default/pressed/disabled/loading (loading shows the spinner and the label, e.g. "Opening secure payment…").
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
- Props: `type`, `title`, `body`, `actionLabel`, `onAction`, `actionVariant` (primary/secondary), `caption`, `accessibilityLabel`.
- States: empty/error/offline/busy.
- Tokens: surface/text/icon/radius/space.
- A11y: labeled container; optional action button; optional caption under the action (for countdowns).
- Example: `<EmptyState type="offline" title="You are offline" body="Reconnect." actionLabel="Try again" onAction={retry} caption="Retrying in 5 s" />`

## SeatMap
- Purpose: interactive seat selection.
- Props: `seats`, `seatStates`, `selectedIds`, `onToggleSeat`, `maxSelectable`.
- States: available/selected/held/heldByMe/sold/wheelchair.
- Tokens: seat colors, space, motion.
- A11y: per-seat label "Row X, seat N, ..."; 44px hit area; haptics for select/blocked.
- Example: `<SeatMap seats={seats} seatStates={states} selectedIds={ids} onToggleSeat={toggle} maxSelectable={8} />`

## PosterArt
- Purpose: decorative abstract poster artwork for onboarding and welcome only.
- Props: `kind` (sun/moon/ember), `width`, `height`, `style`.
- States: sun/moon/ember.
- Tokens: surface/accent/status/text colors, `tokens.radius.lg`.
- A11y: hidden from screen readers (`accessible={false}`), no fictional film titles.
- Example: `<PosterArt kind="sun" width={180} height={270} />`

## PageDots
- Purpose: horizontal paging indicator for intro slides.
- Props: `count`, `activeIndex`.
- States: active (22 x 8 accentDefault), inactive (8 x 8 borderStrong).
- Tokens: accentDefault/borderStrong/radius.full/space.xxs.
- A11y: decorative, hidden from screen readers.
- Example: `<PageDots count={3} activeIndex={0} />`

## FormAlert
- Purpose: inline error or busy message above a form button.
- Props: `tone` (error/busy), `message`.
- States: error (statusError), busy (statusInfo), each with 14% tinted fill and 1pt border.
- Tokens: status/statusInfo colors, radius.md, space.sm/md/xs.
- A11y: `accessibilityRole="alert"`, label = message; announced.
- Example: `<FormAlert tone="error" message="That email and password don't match." />`

## TopBar
- Purpose: screen top row with optional back button, centred title and right label/node.
- Props: `title`, `showBack`, `onBack`, `rightLabel`, `right`, `accessibilityLabel`.
- States: with/without back button; optional right content (e.g. HoldTimer).
- Tokens: surfaceRaised/textPrimary/textSecondary/border/radius.full/space.
- A11y: back button 44 x 44 with label.
- Example: `<TopBar showBack title="Choose seats" onBack={goBack} right={<HoldTimer remainingMs={ms} />} />`

## HoldTimer
- Purpose: show remaining seat-hold time.
- Props: `remainingMs`, `accessibilityLabel`.
- States: normal (textAccent), urgent under 2:00 (statusError).
- Tokens: textAccent/statusError/type.callout/space.
- A11y: `accessibilityRole="timer"`, label announces remaining time; 44pt min height.
- Example: `<HoldTimer remainingMs={remainingMs} />`

## Ticker
- Purpose: horizontal "NOW SHOWING" strip between hairlines on auth screens.
- Props: `titles`.
- States: titles loaded or empty (only "NOW SHOWING").
- Tokens: borderSubtle/textAccent/accentDefault/textSecondary/space.
- A11y: group label "Now showing: ..."; dot separators decorative.
- Example: `<Ticker titles={["Film A", "Film B"]} />`

## TabBar
- Purpose: 4-tab bottom navigation.
- Props: `activeKey` (home/search/tickets/account), `onSelect`.
- States: active (textAccent SemiBold) and inactive (textSecondary).
- Tokens: bg/borderSubtle/textAccent/textSecondary, `tokens.type.headline.fontFamily` with caption sizing.
- A11y: `accessibilityRole="tab"`, `accessibilityState.selected`, each item 80 x 52.
- Example: `<TabBar activeKey="home" onSelect={select} />`

## Segmented
- Purpose: two-option switch for a list timeframe (Upcoming | Past).
- Props: `options` (`{ key, label }[]`), `value`, `onChange`, `accessibilityLabel`.
- States: active (surfaceRaised pill, textPrimary) and inactive (surface track, textSecondary).
- Tokens: surface/surfaceRaised/textPrimary/textSecondary, radius.full, space.xxs.
- A11y: `accessibilityRole="tablist"` container, each option is a `tab` with `accessibilityState.selected` and a 44pt minimum height.
- Example: `<Segmented options={[{ key: "upcoming", label: "Upcoming" }, { key: "past", label: "Past" }]} value={when} onChange={setWhen} accessibilityLabel="Ticket timeframe" />`

## SystemState
- Purpose: shared busy/offline/error UI with one mapping through `api/errors.ts`.
- Props: `error`, `kind`, `title`, `body`, `busyTitle`, `offlineTitle`, `errorTitle`, `busyBody`, `offlineBody`, `errorBody`, `retryAfterSeconds`, `onRetry`, `fatalAction`, `accessibilityLabel`.
- States: busy (429, 503, SERVER_BUSY), offline (network/timeout), error (anything else); busy shows "Retry now", a visible "Retrying in N s" caption from Retry-After (default 5 s), and auto-retries; fatal actions can replace retry.
- Tokens: via EmptyState and Text; no raw values.
- A11y: labelled EmptyState, live countdown text, action button at least 44 pt.
- Example: `<SystemState error={query.error} onRetry={refetch} errorTitle="Could not load films" />`

## SettingsRow
- Purpose: a tappable row inside Account/About settings cards.
- Props: `icon`, `label`, `value`, `onPress`, `destructive`, `showDivider`, `disabled`, `accessibilityLabel`.
- States: default/pressed/disabled; destructive uses `statusError` and no chevron.
- Tokens: surface/text/statusError/borderSubtle/space; icon uses the 20 pt `xs` size.
- A11y: button role, label includes the value when present, min height 52 pt.
- Example: `<SettingsRow icon="sliders" label="Appearance" value="Dark" onPress={openAppearance} showDivider />`

## TmdbLogo
- Purpose: official TMDB logo for attribution.
- Props: `width` (default 140), `accessibilityLabel` (default "TMDB logo").
- States: static; PNG never recoloured or stretched, height derived from the original 190.24:81.52 ratio with `contentFit="contain"`.
- Tokens: none (supplied official brand image at original proportions).
- A11y: image role, label "TMDB logo".
- Example: `<TmdbLogo width={140} />`

## ErrorBoundary
- Purpose: root crash fallback.
- Props: `children` (class component; no visual props).
- States: normal children; on render error shows EmptyState Error with "Try again" that resets the boundary, and captures a fixed, personal-data-free Sentry event.
- Tokens: bg via `useTheme()` in the fallback.
- A11y: labelled EmptyState and action button.
- Example: `<ErrorBoundary><RootStack /></ErrorBoundary>`

## Helpers
- **Icon**: 20 SVG icons including search, check, close, clock, eye, eye-off, alert, wifi-off, chevron-left/right, star, ticket, film, home, user, wheelchair, info, check-circle, sliders, log-out; sizes xs 20 / sm 16 / md 24 / lg 32.
- **Seat**: memoized seat cell.
- **SeatLegend**: seat-state legend.
- **ProgressRing**: circular progress (optional `showValue=false` for an unlabelled ring).
- **PosterFade**: gradient fade over poster.
- **Screen/StateView**: layout/legacy state wrappers used by current screens.
