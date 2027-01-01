import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { ApiError } from "../../../api/errors";
import { BottomSheet } from "../../../components/BottomSheet";
import { Button } from "../../../components/Button";
import { Card } from "../../../components/Card";
import { Skeleton } from "../../../components/Skeleton";
import { SystemState } from "../../../components/SystemState";
import { Text } from "../../../components/Text";
import { TopBar } from "../../../components/TopBar";
import { enterWaitingRoom } from "../../../features/booking/api";
import { useSessionStore } from "../../../features/auth/session";
import { tokens } from "../../../theme/tokens";
import { useTheme } from "../../../theme/useTheme";

export default function BookGateRoute() {
  const { color } = useTheme();
  const { showtimeId } = useLocalSearchParams<{ showtimeId: string }>();
  const status = useSessionStore((s) => s.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const next = typeof showtimeId === "string" ? `/book/${showtimeId}` : "/(tabs)";

  const doEnter = useCallback(async () => {
    if (!showtimeId) return;
    setBusy(true);
    setError(null);
    try {
      const result = await enterWaitingRoom(showtimeId);
      if (result.status === "admitted") {
        router.replace(`/book/${showtimeId}/seats` as never);
      } else {
        router.replace(`/book/${showtimeId}/waiting` as never);
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }, [showtimeId]);

  useEffect(() => {
    if (status === "signedIn" && !busy && !error) {
      const t = setTimeout(() => { void doEnter(); }, 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [status, busy, error, doEnter]);

  if (!showtimeId) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" onBack={() => router.back()} />
        <SystemState
          kind="error"
          title="Showtime not found"
          body="This showtime isn't available."
          onRetry={() => router.back()}
        />
      </View>
    );
  }

  if (status !== "signedIn") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" onBack={() => router.back()} />
        <View style={styles.body}>
          <Card>
            <Text variant="headline" color="textPrimary">Sign in to hold seats</Text>
            <Text variant="body" color="textSecondary" style={{ marginTop: tokens.space.xs }}>
              You need an account to join the waiting room and hold seats.
            </Text>
          </Card>
        </View>
        <BottomSheet open title="Sign in to hold seats" onClose={() => router.back()} accessibilityLabel="Sign in to hold seats">
          <View style={styles.sheetGap}>
            <Text variant="body" color="textSecondary">Create an account or sign in so we can save your place in line.</Text>
            <Button label="Sign in" onPress={() => router.push(`/(auth)/sign-in?next=${encodeURIComponent(next)}` as never)} accessibilityLabel="Sign in" />
            <Button label="Create account" variant="secondary" onPress={() => router.push(`/(auth)/sign-up?next=${encodeURIComponent(next)}` as never)} accessibilityLabel="Create account" />
            <Button label="Not now" variant="ghost" onPress={() => router.back()} accessibilityLabel="Not now" />
          </View>
        </BottomSheet>
      </View>
    );
  }

  const showNotFound = error instanceof ApiError && (error.code === "SHOWTIME_NOT_FOUND" || error.code === "SHOWTIME_CANCELLED" || error.code === "SHOWTIME_CLOSED");

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="Choose seats" onBack={() => router.back()} />
      <View style={styles.body}>
        {busy && !error ? (
          <View style={{ gap: tokens.space.md }}>
            <Skeleton shape="block" width="100%" height={120} />
            <Skeleton shape="line" width="60%" />
            <Skeleton shape="line" width="80%" />
          </View>
        ) : error ? (
          <SystemState
            error={error}
            onRetry={() => { void doEnter(); }}
            errorTitle={showNotFound ? "Showtime not found" : "Could not open booking"}
            busyTitle="Booking is busy right now"
            fatalAction={showNotFound ? { label: "Go back", onPress: () => router.back() } : undefined}
          />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <Skeleton shape="block" width="100%" height={120} />
            <Skeleton shape="line" width="60%" />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.lg },
  sheetGap: { gap: tokens.space.sm },
});
