import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import {
  DMSerifDisplay_400Regular,
  DMSerifDisplay_400Regular_Italic,
} from "@expo-google-fonts/dm-serif-display";
import { SplashScreen, Stack, useRouter } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { tokens } from "../theme/tokens";
import { ThemeProvider, useTheme } from "../theme/useTheme";
import { ToastProvider, useToast } from "../components/Toast";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { authActions, authStorage, configureSessionClient } from "../features/auth/actions";
import { startBootGuard } from "../features/auth/bootRestore";
import { SESSION_ENDED_MESSAGE, SESSION_ENDED_ROUTE } from "../features/auth/sessionEnded";
import { useSessionStore } from "../features/auth/session";
import { initSentry } from "../lib/sentry";

try {
  initSentry();
} catch {
  // Never let Sentry init block app boot.
}
void SplashScreen.preventAutoHideAsync().catch(() => {
  // Ignore if splash screen is already prevented or unavailable.
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnReconnect: true,
      refetchOnWindowFocus: false,
    },
  },
});

function RootStack() {
  const { scheme, color } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top", "bottom"]}>
      <StatusBar barStyle={scheme === "dark" ? "light-content" : "dark-content"} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="welcome" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="movie/[tmdbId]" />
        <Stack.Screen name="movie/[tmdbId]/showtimes" />
        <Stack.Screen name="book/[showtimeId]" />
        <Stack.Screen name="book/order/[orderId]/confirming" />
        <Stack.Screen name="ticket/[orderId]" />
        <Stack.Screen name="about" />
        <Stack.Screen name="dev/gallery" />
        <Stack.Screen name="dev/health" />
      </Stack>
    </SafeAreaView>
  );
}

function SessionEndedWatcher() {
  const notice = useSessionStore((state) => state.sessionEndedNotice);
  const consume = useSessionStore((state) => state.consumeSessionEndedNotice);
  const { show } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!notice) return;
    show({ type: "info", message: SESSION_ENDED_MESSAGE });
    consume();
    router.replace(SESSION_ENDED_ROUTE as never);
  }, [notice, show, consume, router]);

  return null;
}

function BootErrorView({ onRetry }: { onRetry: () => void }) {
  const { scheme, color } = useTheme();
  return (
    <SafeAreaView style={[styles.errorRoot, { backgroundColor: color.bg }]} edges={["top", "bottom"]}>
      <StatusBar barStyle={scheme === "dark" ? "light-content" : "dark-content"} />
      <View style={styles.errorContent}>
        <Text style={[styles.errorTitle, { color: color.textPrimary }]}>Could not start Matinee</Text>
        <Text style={[styles.errorBody, { color: color.textSecondary }]}>
          Something went wrong while loading the app. Try again.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry starting Matinee"
          onPress={onRetry}
          style={[styles.retryButton, { backgroundColor: color.accentDefault }]}
        >
          <Text style={[styles.retryLabel, { color: color.textOnAccent }]}>Retry</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSerifDisplay_400Regular,
    DMSerifDisplay_400Regular_Italic,
  });
  const hydrated = useSessionStore((s) => s.hydrated);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [bootError, setBootError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const handleRetry = useCallback(() => {
    setBootError(false);
    setBootTimedOut(false);
    useSessionStore.getState().setHydrated(false);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(
    () =>
      startBootGuard({
        store: useSessionStore,
        restore: async (isActive) => {
          configureSessionClient();
          const onboarded = await authStorage.readOnboarded();
          if (isActive()) useSessionStore.getState().setHasOnboarded(onboarded);
          await authActions.restore();
        },
        onTimedOut: () => setBootTimedOut(true),
        onError: () => setBootError(true),
      }),
    [attempt],
  );

  const ready = (fontsLoaded || fontError || bootTimedOut) && (hydrated || bootTimedOut);
  const shouldHideSplash = ready || bootError;
  useEffect(() => {
    if (shouldHideSplash) {
      void SplashScreen.hideAsync().catch(() => {
        // Ignore if splash screen was already hidden.
      });
    }
  }, [shouldHideSplash]);

  if (!shouldHideSplash) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ToastProvider>
              <ErrorBoundary>
                {bootError ? (
                  <BootErrorView onRetry={handleRetry} />
                ) : (
                  <>
                    <SessionEndedWatcher />
                    <RootStack />
                  </>
                )}
              </ErrorBoundary>
            </ToastProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  errorRoot: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: tokens.space.lg,
  },
  errorContent: {
    gap: tokens.space.sm,
    alignItems: "flex-start",
  },
  errorTitle: {
    ...tokens.type.display,
    fontWeight: "600",
  },
  errorBody: {
    ...tokens.type.body,
  },
  retryButton: {
    minHeight: tokens.space["3xl"],
    minWidth: tokens.space["3xl"],
    paddingHorizontal: tokens.space.lg,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: tokens.radius.md,
    marginTop: tokens.space.xs,
  },
  retryLabel: {
    ...tokens.type.callout,
    fontWeight: "600",
  },
});
