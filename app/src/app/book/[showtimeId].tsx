import React from "react";
import { StyleSheet, View } from "react-native";

import { Text } from "../../components/Text";
import { TopBar } from "../../components/TopBar";
import { router } from "expo-router";
import { useTheme } from "../../theme/useTheme";

export default function BookPlaceholderRoute() {
  const { color } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="Choose seats" onBack={() => router.back()} />
      <View style={styles.body}>
        <Text variant="headline" color="textPrimary">
          Booking coming in Phase 8c
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  body: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
