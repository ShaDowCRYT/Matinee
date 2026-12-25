import React, { useEffect, useState } from "react";
import { Animated, View } from "react-native";
import { useRouter } from "expo-router";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { PosterArt } from "../../components/PosterArt";
import { PosterFade } from "../../components/PosterFade";
import { Text } from "../../components/Text";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { useReducedMotion } from "../../lib/useReducedMotion";

const KINDS = ["sun", "moon", "ember"] as const;

export function WelcomeScreen() {
  const router = useRouter();
  const { color } = useTheme();
  const reduceMotion = useReducedMotion();
  const [drift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) return;
    const animation = Animated.loop(
      Animated.timing(drift, {
        toValue: -tokens.space["3xl"],
        duration: 20000,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [drift, reduceMotion]);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <View style={{ height: tokens.space["3xl"] * 12 }} accessible={false} importantForAccessibility="no-hide-descendants">
        <Animated.View style={{ transform: [{ translateY: drift }] }}>
          {[0, 1, 2, 3].map((row) => (
            <View key={row} style={{ flexDirection: "row", gap: tokens.space.sm, paddingLeft: row % 2 === 0 ? 0 : tokens.space["3xl"] }}>
              {[0, 1, 2, 3].map((col) => (
                <PosterArt
                  key={col}
                  kind={KINDS[(row + col) % KINDS.length]}
                  width={120}
                  height={180}
                  style={{ opacity: 0.7, borderRadius: tokens.radius.md }}
                />
              ))}
            </View>
          ))}
        </Animated.View>
        <PosterFade height={tokens.space["3xl"] * 8} />
      </View>

      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: tokens.space.md, paddingHorizontal: tokens.space.lg }}>
        <View style={{ width: 56, height: 56, borderRadius: tokens.radius.lg, backgroundColor: color.accentDefault, alignItems: "center", justifyContent: "center" }}>
          <Icon name="ticket" size="lg" color="textOnAccent" accessibilityLabel="Matinee ticket" />
        </View>
        <Text variant="display" color="textPrimary">Matinee</Text>
        <Text variant="body" color="textSecondary">Every seat in Lagos, one tap away.</Text>
      </View>

      <View style={{ paddingHorizontal: tokens.space.lg, paddingBottom: tokens.space.lg, gap: tokens.space.sm }}>
        <Button label="Create account" onPress={() => router.push("/(auth)/sign-up")} accessibilityLabel="Create account" />
        <Button label="Sign in" variant="secondary" onPress={() => router.push("/(auth)/sign-in")} accessibilityLabel="Sign in" />
        <Button label="Browse films as a guest" variant="ghost" onPress={() => router.replace("/(tabs)")} accessibilityLabel="Browse films as a guest" />
      </View>
    </View>
  );
}
