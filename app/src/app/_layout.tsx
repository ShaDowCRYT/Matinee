// Copied from rota: app/src/app/_layout.tsx (9eb0544). Changes: Phase 0 shell only; dropped non-Phase-0 routes and startup side effects; stack renders the health screen.
import React from "react";
import { StatusBar } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { useTheme } from "../theme/useTheme";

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

export default function RootLayout() {
  const theme = useTheme();

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <SafeAreaView
          style={{ flex: theme.layout.fill, backgroundColor: theme.colors.background }}
          edges={["top", "bottom"]}
        >
          <StatusBar barStyle={theme.name === "dark" ? "light-content" : "dark-content"} />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
          </Stack>
        </SafeAreaView>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
