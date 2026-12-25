import React from "react";
import { Stack } from "expo-router";

export default function OnboardingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="1a" />
      <Stack.Screen name="1b" />
      <Stack.Screen name="1c" />
    </Stack>
  );
}
