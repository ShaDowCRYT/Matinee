import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { ApiError, mapApiError } from "../../../api/errors";
import { BottomSheet } from "../../../components/BottomSheet";
import { Button } from "../../../components/Button";
import { Card } from "../../../components/Card";
import { EmptyState } from "../../../components/EmptyState";
import { Skeleton } from "../../../components/Skeleton";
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
        <EmptyState type="error" title="Showtime not found" body="This showtime isn't available." actionLabel="Go back" onAction={() => router.back()} />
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

  const mapped = error ? mapApiError(error) : null;
  const isBusy = mapped?.kind === "busy";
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
          <EmptyState
            type={isBusy ? "busy" : showNotFound ? "error" : "error"}
            title={showNotFound ? mapped?.copy ?? "This showtime isn't available." : isBusy ? "Busy right now" : "Could not open booking"}
            body={isBusy ? "Lots of people are booking right now. Try again in a moment." : mapped?.copy ?? "Something went wrong. Try again."}
            actionLabel={isBusy || !showNotFound ? "Retry" : "Go back"}
            onAction={() => {
              if (isBusy || !showNotFound) void doEnter();
              else router.back();
            }}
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
