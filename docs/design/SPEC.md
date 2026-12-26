# Matinee screen spec (text version for the build agent)

This file replaces the PDF and PNG exports for the agent. The Figma file is the visual source of truth for the human; this file is the source for the agent. All values use tokens from app/src/theme/tokens.ts and components from docs/COMPONENTS.md. Where this file and the Phase prompt disagree, the Phase prompt wins.

## 0. Global rules

- Frame 412 x 915 (design size). Layouts must also work at 360 x 800.
- Side margins: space.lg (24). Gap between blocks: space.md (16). Gap inside groups: space.sm (12) or space.xs (8).
- Status bar is drawn by the OS. Tab bar is 76 tall (4 tabs, each 80 x 52). Primary buttons sit 24 above the bottom edge (or above the tab bar).
- One Primary button per screen. Other actions are Secondary or Ghost.
- Dark is the main theme; light uses the same token names.
- The only gradient: a fade from transparent to bg over backdrops and poster walls (PosterFade), plus the Skeleton shimmer.
- Text styles: display 34/40 (serif), title1 28/34 (serif), title2 22/28 bold, headline 17/24 semibold, body 15/22, callout 14/20 medium, caption 12/16, overline 11/16 semibold uppercase.
- Round back buttons over images: 44 x 44, overlayScrim fill, radius full, chevron-left icon 22.
- Images: expo-image, placeholder surfaceRaised, 200 ms fade.
- Real screens show server data. The fictional titles in this file are examples only.

## 1. Onboarding

### 1a, 1b, 1c Intro slides (horizontal paging, no new package)
- Hero area y 60 to 530 (decorative, hidden from screen readers):
  - 1a: three PosterArt posters, 180 x 270, radius lg, fanned: left (moon) rotated +10 and lower, right (ember) rotated -10, centre (sun) on top at 0. Soft amber glow ellipse behind (accentDefault at 14% opacity, blurred).
  - 1b: a screen curve (accentDefault, 3 pt) above a 5 x 5 grid of Seat components at 44 pt with 6 pt gaps and a wider gap after column 2. Mix of states: mostly available, three sold, one held, two selected side by side, two wheelchair seats at the corners of the last row.
  - 1c: a ticket card 240 x 360 (surface, radius lg), rotated -6 degrees, with a drop shadow. Top: PosterArt sun 240 x 150. Below: overline "ADMIT ONE · ROW F · SEAT 10" (textAccent), title "The Long Night Ahead" (headline), a perforation (two bg circles of 24 on the left and right edges, dashed borderStrong line), and a white QR tile 80 x 80 with a QR-like pattern.
- Copy block at y about 580, left aligned, width 364, gap md: PageDots (active 22 x 8 accentDefault, others 8 x 8 borderStrong, 6 apart), title (title1), body (body, textSecondary).
- Top right: Ghost Small "Skip" on 1a and 1b only (goes to Welcome).
- Bottom: Primary Medium full width, 24 from the bottom: "Next" on 1a and 1b, "Get started" on 1c.
- Copy:
  - 1a: "What's on, beautifully" / "Browse films showing across Lagos with posters, cast and times in one place."
  - 1b: "Pick your exact seat" / "See which seats are free right now and hold them for 10 minutes while you pay."
  - 1c: "Your ticket, in your pocket" / "Pay securely and show the QR code at the door. No printing, no queue."

### 1d Welcome
- Background: a poster wall of PosterArt (4 columns x 4 rows, each 120 x 180, radius md, 70% opacity), alternate rows offset by 40, covering the top 600. A PosterFade over it from y 200 downwards to bg. The wall drifts very slowly upward (off when reduce motion is on).
- Centre block at y about 500, centred: ticket mark (56 x 56, accentDefault, radius lg, ticket icon 30 in textOnAccent), wordmark "Matinee" (display), tagline "Every seat in Lagos, one tap away." (body, textSecondary).
- Bottom block at y about 715, width 364, gap sm: Primary "Create account", Secondary "Sign in", Ghost "Browse films as a guest".

## 2. Authentication (final layout)

Both screens share one layout, top to bottom:
1. Top row (52 tall): back button 44 x 44 on the left (chevron-left, textPrimary), overline "MATINEE" (textSecondary) on the right.
2. Ticker strip: full width, 1 pt borderSubtle line above and below, vertical padding 10, left padding 24, clipped. Content: overline "NOW SHOWING" (textAccent), a 4 pt dot (accentDefault), then film titles in caption (textSecondary) separated by 4 pt dots (borderStrong). Titles come from the now-playing query if loaded; otherwise only "NOW SHOWING".
3. Body (side margins 24, top padding 40, gap md):
   - Eyebrow: overline, textSecondary. "SIGN IN" or "CREATE ACCOUNT".
   - Headline: display style, left aligned, full width. One phrase set in DM Serif Display Italic and textAccent.
     - Sign in: "Welcome back to the good seats." (italic: "the good seats.")
     - Sign up: "Your seat is already waiting." (italic: "already waiting.")
   - Subtitle: body, textSecondary.
     - Sign in: "Pick up where you left off. Your tickets are saved to your account."
     - Sign up: "One account for every film, every cinema, and every ticket you book."
   - Hairline (1 pt, borderSubtle).
   - Input kind text, label "Email". Input kind password, label "Password" (placeholder "Your password" on sign in, "Create a password" on sign up).
   - Sign up only: hint under the password, caption textSecondary: "Use at least 10 characters. A phrase of a few unrelated words works well." (replaced by the field error when invalid).
   - FormAlert slot (error or busy) above the button.
   - Primary Medium full width: "Sign in" / "Create account".
   - Flexible space pushing the card to the bottom.
   - Switch Card (tappable, full width, chevron): Sign in screen title "New to Matinee?", subtitle "Create an account in under a minute". Sign up screen title "Already have an account?", subtitle "Sign in to see your tickets". Navigates with replace.
   - Bottom padding space.xl.
4. States:
   - Sign in: default; wrong details (fields filled, FormAlert error "That email and password don't match. Check them and try again."); loading (button Loading "Signing in…"); rate limited (FormAlert busy "Too many sign-in attempts. Try again in N minutes.", button disabled).
    - Sign up: default; field errors (email error "This email already has an account. Sign in instead.", password error "Use at least 10 characters." or, for server WEAK_PASSWORD, the first reason in order TOO_SHORT, CONTAINS_EMAIL, TOO_SIMPLE, TOO_COMMON, BREACHED: "Use at least 10 characters.", "Your password can't contain your email.", "Make it less predictable. A phrase of a few unrelated words works well.", "That password is too common. Try a few unrelated words.", "That password has appeared in a data breach. Choose a different one."); loading (button "Creating account…").
   - No "Forgot password".

## 3. Browse

### 3a Home
- Hero (top 330): featured film backdrop full width, PosterFade over the lower part. Over it at left 24, bottom of the hero: overline "FEATURED · NOW SHOWING" (textAccent), title (title1), meta caption "2h 39m · Action, Drama · PG-13" (textSecondary), Primary Small "Get tickets".
- Below the hero (y about 350), two blocks with gap lg:
  - Header row: title2 text on the left, Ghost Small "See all" on the right (omit "See all" for now).
  - A horizontal rail of MovieCard layout rail (140 wide, 12 gap, first card at left 24). Headings "Now playing" and "Coming soon".
- TabBar (Home active) at the bottom.
- States: loaded; loading (Skeleton block for the hero, MovieCard loading in the rails); stale (Badge "Saved info" above the overline, plus an info Toast); error / offline / busy (EmptyState).

### 3b Search
- Title "Search" (title1) at top, then Input kind search (filled state shows the clear button), then results.
- Results: overline "N RESULTS", then MovieCard list layout items stacked (gap md).
- No results: EmptyState empty with the search icon, title "No films match "<q>"", body "Check the spelling or try a shorter title.", Button "Clear search".
- TabBar (Search active).

### 4a Film detail
- Backdrop full width, top 520, PosterFade from y 220. Back button top left (16, 40).
- Content at left 24, y about 330, width 364, gap md: meta row (Badge rating + caption "2h 39m · Action, Drama · PG-13"); title (display); overview (body, textSecondary, 3 lines with "More"); date Chips row (selected first); overline "<CINEMA> · <AREA>" (textSecondary); time Chips row (Chip time with price; sold out or cancelled shown disabled); Ghost Small "All cinemas and times".
- Cast row (after the chips): 56 pt circles with names (caption).
- Sticky Primary "Choose seats" at the bottom (disabled until a time is selected).

### 4b Showtimes
- TopBar "Showtimes", caption with the film title, date Chips row (7 days), then a Card per cinema: headline name, caption "Area · Screen N", then a row of time Chips with prices. A cancelled cinema shows "Cancelled today" (callout, statusError) instead of chips.
- Sticky Primary "Choose seats".
- Empty day: "No showtimes on this day. Try another date."

## 4. Booking

### 5a Waiting room
- TopBar "Waiting room". Film row: poster 48 x 72, title (headline), caption "Today · 17:30 · Marigold Screenhouse".
- Overline "YOUR PLACE IN LINE" (textAccent). The position as a very large number (display font at 96 size, line 100). Title2 "Lots of people want this showing." Body (textSecondary) "About N minutes left. We will take you to the seat map as soon as it is your turn."
- Progress bar: track 8 tall (surfaceRaised, radius full), fill accentDefault. Under it, caption row: "Checking every few seconds" left, "Updated N s ago" right.
- Card: callout "Keep this screen open", caption "If you leave, you lose your place and join the back of the line."
- Bottom: Ghost "Leave the line".

### 5b Seat selection
- TopBar "Choose seats" with the hold timer at the right (clock icon + "mm:ss", textAccent; statusError under 2:00). Caption under it: "The Long Night Ahead · Today 17:30 · Screen 1".
- SeatMap (zoomable) with legend, then hint caption "Pinch to zoom · Tap a seat to hold it for 10 minutes".
- Bottom: BottomSheet collapsed (handle, "N seats · F7, F8" headline, "Held for mm:ss" caption, price per seat on the right, Primary "Continue"). With no seats: a footer Card "No seats yet" / "You can hold up to 8 seats. Seats are <price> each." with a disabled Continue.
- Toasts appear just above the sheet: success "Seats held for 10 minutes"; error "Someone just took F9." action "Pick another"; info "You can hold up to 8 seats per showtime." action "Got it".
- Other states: hold expired ("Your seats were released", Primary "Choose seats again"); busy; cancelled showtime.

## 5. Pay and tickets

### 6a Checkout
- TopBar "Checkout". Hold row (surfaceRaised, radius md, padding sm): clock icon, "Your seats are held for " (callout, textSecondary) + "07:42" (callout, textAccent).
- Order Card: row with poster 48 x 72 and text (headline title; caption "Today · 17:30 · Marigold Screenhouse"; caption "Screen 1 · Seats F7, F8"); divider; rows "2 × Standard seat" and "Booking fee" (body, label textSecondary, value textPrimary, right aligned); divider; row "Total (USD)" in headline.
- Card "Pay with Flutterwave" (headline) with caption "Card, bank transfer or USSD. You will finish paying on Flutterwave's secure page, then come back here."
- Info row: info icon 16 + caption "If the showtime is cancelled, we refund you in full."
- Bottom: Primary "Pay $19.44" and Ghost "Release my seats".
- 6b Hold expired: FormAlert error "Your hold ran out", body "We released seats F7 and F8 so other people can book them. You have not been charged.", Primary "Pick seats again".
- Payment failed (11e): FormAlert error "Payment did not go through", body, and the actions per the Phase 8d prompt.

### 7 Confirming
- No top bar. Left aligned block at y about 180: progress ring 72 (track surfaceRaised, arc accentDefault, 6 thick), title1 "Confirming your payment", body, a Card with three steps (icon 20 + callout): "Payment sent to Flutterwave" (check-circle, statusSuccess), "Checking the amount and reference" (clock, textAccent), "Issuing your ticket" (ticket, textSecondary). Caption "Order <ref> · <total>".

### 8 Ticket
- Top: close or back button and overline "YOUR TICKET" (textAccent).
- Ticket card (surface, radius lg, full width minus margins):
  - Top band: poster 132 x 198 at left (radius sm) with title (title1), caption "Today · 17:30", status Badge; a dashed circular stamp (92, textAccent, rotated -14) reading "ADMIT" over the number word ("TWO").
  - Perforation: bg-coloured circles of 28 at both edges, dashed borderStrong line between.
  - Stub: three columns CINEMA / SCREEN / SEATS (overline labels, headline values); QR tile (white, radius 8, at least 240 pt) centred; caption "Show this code at the door · Ref <ref>".
- Bottom: Primary "Done".

### 9 My tickets
- Title "My tickets" (title1). Segmented control Upcoming | Past (surface track, radius full, padding 4; active segment surfaceRaised).
- Sections: overline "TONIGHT" (textAccent) and "LATER" (textSecondary).
- Ticket row: Card with poster 64 x 96, a Badge, title (headline), caption date line, caption "Screen N · seats", optional info note (caption, statusInfo) for cancelled orders, chevron at the right.
- Past: Cancelled and Refunded badges, note "Showtime cancelled. We refunded $19.44 to your card."
- Empty: EmptyState empty, Browse films button. TabBar (Tickets active).

## 6. Account and system states

### 10 Account
- Title "Account". Profile row: 56 initials avatar (accentDefault, textOnAccent), email (headline), "Signed in" (caption).
- Overline group titles, each followed by a Card of rows (row = icon 20, label body, optional value callout textSecondary, chevron 18; rows 16 horizontal and 14 vertical padding, hairline between rows). Supported groups: APP (Appearance, About Matinee), ACCOUNT (Log out, Log out of all devices; destructive items use statusError and have no chevron).
- Footer caption "Matinee <version> · Film data from TMDB". TabBar (Account active).
- About: TMDB logo + notice, app name and version.

### 11 System states
- 11a Busy: TopBar "Choose seats" + EmptyState busy centred, body "Lots of people are booking this showing. Your place is safe, we will try again in 5 seconds.", Button "Retry now", caption "Retrying in 5 s".
- 11b Offline: Home title + EmptyState offline + TabBar.
- 11c Error: TopBar "Film" + EmptyState error, body "We could not load this film. Check your connection and try again."
- 11d Stale listings: Home with Badge "Saved info" and info Toast "Showing saved listings. Times may have changed." action "Refresh".
- 11e Payment failed: see Checkout.

### 12 Component gallery
- Dev only. One long screen, a TopBar and a theme toggle, then one section per component with every state.

## 7. Light theme
- Same layouts. Only the token set changes. Amber text is never textAccent on bg in dark colours: in light, textAccent is amber/800.