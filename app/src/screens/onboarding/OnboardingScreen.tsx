import React, { useRef, useState } from "react";
import { Dimensions, FlatList, View } from "react-native";
import { useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";

import { Button } from "../../components/Button";
import { PageDots } from "../../components/PageDots";
import { PosterArt } from "../../components/PosterArt";
import { Seat } from "../../components/Seat";
import { Text } from "../../components/Text";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { authStorage } from "../../features/auth/actions";
import { useSessionStore } from "../../features/auth/session";

const SLIDES = [
  {
    title: "What's on, beautifully",
    body: "Browse films showing across Lagos with posters, cast and times in one place.",
    action: "Next",
  },
  {
    title: "Pick your exact seat",
    body: "See which seats are free right now and hold them for 10 minutes while you pay.",
    action: "Next",
  },
  {
    title: "Your ticket, in your pocket",
    body: "Pay securely and show the QR code at the door. No printing, no queue.",
    action: "Get started",
  },
] as const;

export function OnboardingScreen() {
  const router = useRouter();
  const { color } = useTheme();
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<(typeof SLIDES)[number]>>(null);

  async function finish(): Promise<void> {
    await authStorage.markOnboarded();
    useSessionStore.getState().setHasOnboarded(true);
    router.replace("/welcome");
  }

  function next(): void {
    if (index < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: index + 1, animated: true });
      return;
    }
    void finish();
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <View style={{ height: tokens.space.lg + tokens.space.xs, alignItems: "flex-end", paddingHorizontal: tokens.space.lg }}>
        {index < SLIDES.length - 1 ? (
          <Button label="Skip" variant="ghost" size="small" onPress={() => void finish()} accessibilityLabel="Skip onboarding" />
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={[...SLIDES]}
        keyExtractor={(_, i) => String(i)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          const width = event.nativeEvent.layoutMeasurement.width;
          if (width > 0) setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
        }}
        renderItem={({ item, index: slideIndex }) => (
          <View style={{ width: Dimensions.get("window").width, flex: 1 }}>
            <Hero index={slideIndex} />
            <View style={{ paddingHorizontal: tokens.space.lg, gap: tokens.space.md, marginTop: tokens.space.lg }}>
              <PageDots count={SLIDES.length} activeIndex={slideIndex} />
              <Text variant="title1" color="textPrimary">{item.title}</Text>
              <Text variant="body" color="textSecondary">{item.body}</Text>
            </View>
          </View>
        )}
      />

      <View style={{ paddingHorizontal: tokens.space.lg, paddingBottom: tokens.space.lg }}>
        <Button label={SLIDES[index].action} onPress={next} accessibilityLabel={SLIDES[index].action} />
      </View>
    </View>
  );
}

function Hero({ index }: { index: number }) {
  const { color } = useTheme();
  if (index === 0) {
    return (
      <View style={{ height: tokens.space["3xl"] * 7 + tokens.space.xxs * 9, alignItems: "center", justifyContent: "center" }} accessible={false} importantForAccessibility="no-hide-descendants">
        <View style={{ position: "absolute", width: 240, height: 140, borderRadius: tokens.radius.full, backgroundColor: `${color.accentDefault}24` }} />
        <View style={{ position: "absolute", left: -36, transform: [{ rotate: "10deg" }, { translateY: 28 }] }}>
          <PosterArt kind="moon" width={180} height={270} />
        </View>
        <View style={{ position: "absolute", right: -36, transform: [{ rotate: "-10deg" }, { translateY: 28 }] }}>
          <PosterArt kind="ember" width={180} height={270} />
        </View>
        <PosterArt kind="sun" width={180} height={270} />
      </View>
    );
  }

  if (index === 1) {
    const states: ("available" | "sold" | "held" | "selected" | "wheelchair")[] = [
      "available", "available", "available", "available", "available",
      "available", "sold", "sold", "available", "available",
      "available", "available", "held", "available", "available",
      "available", "available", "available", "sold", "available",
      "available", "selected", "selected", "available", "available",
      "wheelchair", "available", "available", "available", "wheelchair",
    ];
    return (
      <View style={{ height: tokens.space["3xl"] * 7 + tokens.space.xxs * 9, alignItems: "center", justifyContent: "center" }} accessible={false} importantForAccessibility="no-hide-descendants">
        <View style={{ width: 240, height: 3, borderRadius: tokens.radius.full, backgroundColor: color.accentDefault, marginBottom: tokens.space.lg }} />
        <View style={{ gap: tokens.space.xxs + 2 }}>
          {[0, 1, 2, 3, 4].map((row) => (
            <View key={row} style={{ flexDirection: "row", gap: tokens.space.xxs + 2 }}>
              {[0, 1, 2, 3, 4].map((col) => {
                const i = row * 5 + col;
                const state = states[i];
                return (
                  <View key={col} style={{ marginLeft: col === 3 ? tokens.space.sm : 0 }}>
                    <Seat
                      id={`demo-${row}-${col}`}
                      rowLabel={String.fromCharCode(65 + row)}
                      seatNumber={col + 1}
                      type={state === "wheelchair" ? "wheelchair" : "standard"}
                      state={state === "wheelchair" ? "wheelchair" : state}
                      selected={state === "selected"}
                      onPress={() => undefined}
                      disabled
                    />
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={{ height: tokens.space["3xl"] * 7 + tokens.space.xxs * 9, alignItems: "center", justifyContent: "center" }} accessible={false} importantForAccessibility="no-hide-descendants">
      <View
        style={{
          width: 240,
          height: 360,
          borderRadius: tokens.radius.lg,
          backgroundColor: color.surface,
          transform: [{ rotate: "-6deg" }],
          shadowColor: tokens.elevation.toast.color,
          shadowOffset: { width: 0, height: tokens.elevation.toast.offsetY },
          shadowOpacity: tokens.elevation.toast.opacity,
          shadowRadius: tokens.elevation.toast.blur / 2,
          elevation: tokens.elevation.toast.offsetY,
          overflow: "hidden",
        }}
      >
        <PosterArt kind="sun" width={240} height={150} style={{ borderRadius: tokens.radius.none }} />
        <View style={{ padding: tokens.space.md, gap: tokens.space.xs }}>
          <Text variant="overline" color="textAccent">ADMIT ONE · ROW F · SEAT 10</Text>
          <Text variant="headline" color="textPrimary">Your Matinee ticket</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginVertical: tokens.space.md }}>
          <View style={{ width: tokens.space["3xl"] / 2, height: tokens.space["3xl"] / 2, borderRadius: tokens.radius.full, backgroundColor: color.bg, marginLeft: -tokens.space["3xl"] / 4 }} />
          <View style={{ flex: 1, borderWidth: 1, borderStyle: "dashed", borderColor: color.borderStrong }} />
          <View style={{ width: tokens.space["3xl"] / 2, height: tokens.space["3xl"] / 2, borderRadius: tokens.radius.full, backgroundColor: color.bg, marginRight: -tokens.space["3xl"] / 4 }} />
        </View>
        <View style={{ alignItems: "center" }}>
          <View style={{ width: 80, height: 80, backgroundColor: color.surface, borderRadius: tokens.radius.sm, padding: tokens.space.xxs, alignItems: "center", justifyContent: "center" }}>
            <QRCode value="MATINEE-SAMPLE-TICKET" size={72} color={color.textPrimary} backgroundColor={color.surface} />
          </View>
        </View>
      </View>
    </View>
  );
}
