import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { TMDB_NOTICE } from "../../features/about/content";
import { APP_NAME, getAppVersion } from "../../lib/appInfo";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { Card } from "../../components/Card";
import { Text } from "../../components/Text";
import { TmdbLogo } from "../../components/TmdbLogo";
import { TopBar } from "../../components/TopBar";

export function AboutScreen() {
  const { color } = useTheme();
  const version = getAppVersion();

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="About" showBack onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <View style={styles.brandBlock}>
            <TmdbLogo width={140} />
            <Text variant="body" color="textSecondary" align="center">
              {TMDB_NOTICE}
            </Text>
          </View>
        </Card>

        <Card>
          <View style={styles.appBlock}>
            <Text variant="title2" color="textPrimary">
              {APP_NAME}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${APP_NAME} version ${version}`}
              onLongPress={__DEV__ ? () => router.push("/dev/gallery") : undefined}
              style={styles.versionButton}
            >
              <Text variant="caption" color="textSecondary">
                Version {version}
              </Text>
            </Pressable>
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.xl,
    gap: tokens.space.md,
  },
  brandBlock: {
    alignItems: "center",
    gap: tokens.space.md,
  },
  appBlock: {
    alignItems: "center",
    gap: tokens.space.xxs,
  },
  versionButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: tokens.space.sm,
  },
});
