import React, { useMemo, useState } from "react";
import { Redirect } from "expo-router";
import { ScrollView, View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../../components/Text";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Badge } from "../../components/Badge";
import { Chip } from "../../components/Chip";
import { Input } from "../../components/Input";
import { EmptyState } from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import { ToastProvider, useToast } from "../../components/Toast";
import { BottomSheet } from "../../components/BottomSheet";
import { MovieCard } from "../../components/MovieCard";
import { PosterFade } from "../../components/PosterFade";
import { ProgressRing } from "../../components/ProgressRing";
import { SeatMap } from "../../components/SeatMap";
import { makeLargeSeatFixture } from "../../components/SeatMap/seatMap.logic";
import { PosterArt } from "../../components/PosterArt";
import { PageDots } from "../../components/PageDots";
import { FormAlert } from "../../components/FormAlert";
import { TopBar } from "../../components/TopBar";
import { Ticker } from "../../components/Ticker";
import { TabBar, type TabKey } from "../../components/TabBar";
import { HoldTimer } from "../../components/HoldTimer";
import { Segmented } from "../../components/Segmented";
import { TmdbLogo } from "../../components/TmdbLogo";
import { SettingsRow } from "../../components/SettingsRow";
import { SystemState } from "../../components/SystemState";
import { NetworkError } from "../../api/errors";

export default function GalleryRoute() {
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <ToastProvider>
      <Gallery />
    </ToastProvider>
  );
}

function Gallery() {
  const { scheme, toggle, color } = useTheme();
  const { show } = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [password, setPassword] = useState("secret");
  const [selectedDate, setSelectedDate] = useState("sat");
  const [selectedTime, setSelectedTime] = useState("7pm");
  const seats = useMemo(() => makeLargeSeatFixture(), []);
  const [selectedSeats, setSelectedSeats] = useState<string[]>(["A-3", "A-4"]);
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [ticketFilter, setTicketFilter] = useState<"upcoming" | "past">("upcoming");
  const seatStates = useMemo(() => {
    const map: Record<string, "sold" | "held" | "available"> = {};
    seats.forEach((s, i) => { if (i < 30) map[s.id] = "sold"; else if (i < 37) map[s.id] = "held"; });
    return map;
  }, [seats]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }} contentContainerStyle={{ padding: tokens.space.lg, gap: tokens.space.lg, paddingBottom: tokens.space["4xl"] }}>
      <Text variant="display">Component gallery</Text>
      <Text variant="body" color="textSecondary">Dev-only gallery. Theme: {scheme}</Text>
      <Button label={scheme === "dark" ? "Switch to light" : "Switch to dark"} onPress={() => toggle?.()} accessibilityLabel="Toggle theme" variant="secondary" />

      <Section title="Buttons">
        <Button label="Primary" onPress={() => {}} accessibilityLabel="Primary button" />
        <Button label="Secondary" onPress={() => {}} accessibilityLabel="Secondary button" variant="secondary" />
        <Button label="Ghost" onPress={() => {}} accessibilityLabel="Ghost button" variant="ghost" />
        <Button label="Loading" onPress={() => {}} accessibilityLabel="Loading button" loading />
        <Button label="Disabled" onPress={() => {}} accessibilityLabel="Disabled button" disabled />
        <Button label="Small" onPress={() => {}} accessibilityLabel="Small button" size="small" />
      </Section>

      <Section title="Text">
        <Text variant="display">Display</Text>
        <Text variant="title1">Title 1</Text>
        <Text variant="title2">Title 2</Text>
        <Text variant="headline">Headline</Text>
        <Text variant="body">Body text</Text>
        <Text variant="callout">Callout</Text>
        <Text variant="caption" color="textSecondary">Caption</Text>
        <Text variant="overline" color="textSecondary">Overline</Text>
      </Section>

      <Section title="Badges">
        <Row><Badge type="paid" label="Paid" /><Badge type="refunded" label="Refunded" /><Badge type="cancelled" label="Cancelled" /></Row>
        <Row><Badge type="soldOut" label="Sold out" /><Badge type="stale" label="Stale" /><Badge type="rating" label="8.4" /></Row>
      </Section>

      <Section title="Chips">
        <Row>
          <Chip kind="date" label="Sat" sublabel="12" selected={selectedDate==="sat"} onPress={() => setSelectedDate("sat")} accessibilityLabel="Saturday 12" />
          <Chip kind="date" label="Sun" sublabel="13" selected={selectedDate==="sun"} onPress={() => setSelectedDate("sun")} accessibilityLabel="Sunday 13" />
          <Chip kind="date" label="Mon" sublabel="14" disabled accessibilityLabel="Monday 14 disabled" />
        </Row>
        <Row>
          <Chip kind="time" label="7:00 PM" sublabel="$12" selected={selectedTime==="7pm"} onPress={() => setSelectedTime("7pm")} accessibilityLabel="7 PM 12 dollars" />
          <Chip kind="time" label="9:30 PM" sublabel="$12" soldOut accessibilityLabel="9 30 PM sold out" />
        </Row>
      </Section>

      <Section title="Inputs">
        <Input label="Email" kind="text" value={query} onChangeText={setQuery} placeholder="you@example.com" accessibilityLabel="Email" />
        <Input label="Password" kind="password" value={password} onChangeText={setPassword} placeholder="Password" accessibilityLabel="Password" />
        <Input kind="search" value={query} onChangeText={setQuery} placeholder="Search films" accessibilityLabel="Search films" onClear={() => setQuery("")} />
        <Input label="Error" kind="text" value="" onChangeText={() => {}} placeholder="Required" error="This field is required" accessibilityLabel="Error field" />
      </Section>

      <Section title="Cards">
        <Card><Text variant="headline">Plain card</Text><Text variant="body" color="textSecondary">Uses tokens only.</Text></Card>
        <Card variant="tappable" onPress={() => {}} accessibilityLabel="Open tappable card"><Text variant="headline">Tappable card</Text><Text variant="body" color="textSecondary">Press me.</Text></Card>
      </Section>

      <Section title="Movie cards">
        <Row>
          <MovieCard layout="rail" title="The Long Night Ahead" ratingLabel="8.4" ratingValue={8.4} onPress={() => {}} />
          <MovieCard layout="rail" title="Night Train to Kano" loading onPress={() => {}} />
        </Row>
        <MovieCard layout="list" title="Midnight Market" ratingLabel="7.9" ratingValue={7.9} onPress={() => {}} />
        <MovieCard layout="list" title="Harmattan" onPress={() => {}} />
      </Section>

      <Section title="Skeleton">
        <Skeleton shape="line" />
        <Skeleton shape="block" height={80} />
        <Row><Skeleton shape="poster" /><Skeleton shape="movieCard" /></Row>
      </Section>

      <Section title="Toast / Bottom sheet">
        <Button label="Show success toast" onPress={() => show({ type: "success", message: "Seats held for 10 minutes." })} accessibilityLabel="Show success toast" variant="secondary" />
        <Button label="Show error toast" onPress={() => show({ type: "error", message: "Payment failed.", action: { label: "Retry", onPress: () => {} } })} accessibilityLabel="Show error toast" variant="secondary" />
        <Button label="Open bottom sheet" onPress={() => setSheetOpen(true)} accessibilityLabel="Open bottom sheet" />
      </Section>

      <Section title="Empty states">
        <EmptyState type="empty" title="No showtimes" body="Check back later for new films." actionLabel="Refresh" onAction={() => {}} />
        <EmptyState type="offline" title="You're offline" body="Reconnect to continue." caption="Retrying in 5 s" />
      </Section>

      <Section title="Progress / Poster fade">
        <Row><ProgressRing progress={0.72} accessibilityLabel="72 percent complete" /><ProgressRing progress={0.25} accessibilityLabel="25 percent complete" /></Row>
        <View style={{ height: 120, borderRadius: tokens.radius.md, overflow: "hidden", backgroundColor: color.surfaceRaised }}>
          <PosterFade height={80} />
        </View>
      </Section>

      <Section title="Seat map (352 seats)">
        <SeatMap
          seats={seats}
          seatStates={seatStates}
          selectedIds={selectedSeats}
          onToggleSeat={(id) => setSelectedSeats((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 8 ? prev : [...prev, id])}
          maxSelectable={8}
        />
      </Section>

      <Section title="Phase 8a components">
        <Row>
          <PosterArt kind="sun" width={120} height={180} />
          <PosterArt kind="moon" width={120} height={180} />
          <PosterArt kind="ember" width={120} height={180} />
        </Row>
        <PageDots count={3} activeIndex={1} />
        <FormAlert tone="error" message="That email and password don't match. Check them and try again." />
        <FormAlert tone="busy" message="Too many attempts. Try again in 2 minutes." />
        <TopBar showBack rightLabel="MATINEE" />
        <Ticker titles={["The Long Night Ahead", "Midnight in Lagos"]} />
        <TabBar activeKey={activeTab} onSelect={setActiveTab} />
      </Section>

      <Section title="Phase 8c components">
        <Row>
          <HoldTimer remainingMs={9 * 60 * 1000 + 30 * 1000} />
          <HoldTimer remainingMs={90 * 1000} />
        </Row>
        <Text variant="caption" color="textSecondary">Hold timer turns error color under 2 minutes.</Text>
      </Section>

      <Section title="Phase 8d components">
        <Segmented
          options={[
            { key: "upcoming", label: "Upcoming" },
            { key: "past", label: "Past" },
          ]}
          value={ticketFilter}
          onChange={setTicketFilter}
          accessibilityLabel="Ticket timeframe"
        />
        <Row>
          <ProgressRing size={72} strokeWidth={6} progress={0.72} showValue={false} accessibilityLabel="72 percent complete" />
          <Button label="Opening secure payment…" onPress={() => {}} loading accessibilityLabel="Opening secure payment…" />
        </Row>
        <Text variant="caption" color="textSecondary">Segmented switches Upcoming and Past tickets; loading buttons show a spinner beside the label.</Text>
      </Section>

      <Section title="Phase 8e components">
        <TmdbLogo width={140} />
        <Card>
          <SettingsRow
            icon="sliders"
            label="Appearance"
            value="System"
            onPress={() => {}}
            showDivider
          />
          <SettingsRow icon="info" label="About Matinee" onPress={() => {}} />
          <SettingsRow
            icon="log-out"
            label="Log out"
            destructive
            onPress={() => {}}
          />
        </Card>
        <SystemState
          kind="busy"
          title="It is busy right now"
          body="Lots of people are booking this showing. Your place is safe, we will try again in 5 seconds."
          retryAfterSeconds={5}
          onRetry={() => {}}
        />
        <SystemState error={new NetworkError()} onRetry={() => {}} />
        <SystemState
          error={new Error("gallery error")}
          onRetry={() => {}}
          errorBody="We could not load this film. Check your connection and try again."
        />
        <Text variant="caption" color="textSecondary">
          SystemState maps busy, offline and error states. ErrorBoundary wraps the root app.
        </Text>
      </Section>

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Order summary">
        <Text variant="body" color="textSecondary">The Long Night Ahead</Text>
        <Text variant="headline" style={{ marginTop: tokens.space.sm }}>2 seats · $24.00</Text>
        <Button label="Continue" onPress={() => setSheetOpen(false)} accessibilityLabel="Continue from sheet" style={{ marginTop: tokens.space.lg }} />
      </BottomSheet>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: tokens.space.sm }}>
      <Text variant="title2">{title}</Text>
      {children}
    </View>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", gap: tokens.space.sm, flexWrap: "wrap", alignItems: "flex-start" }}>{children}</View>;
}
