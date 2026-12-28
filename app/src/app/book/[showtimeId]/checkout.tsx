import React from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { Text } from "../../../components/Text";
import { TopBar } from "../../../components/TopBar";
import { useTheme } from "../../../theme/useTheme";

export default function CheckoutPlaceholderRoute() {
  const { color } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="Checkout" onBack={() => router.back()} />
      <View style={styles.body}>
        <Text variant="headline" color="textPrimary">Checkout</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, alignItems: "center", justifyContent: "center" },
});
