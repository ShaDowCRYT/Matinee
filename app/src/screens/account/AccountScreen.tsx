import React, { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { accountFooterLabel, emailInitials } from "../../features/account/logic";
import { authActions } from "../../features/auth/actions";
import { useSessionStore } from "../../features/auth/session";
import {
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCE_OPTIONS,
  type ThemePreference,
} from "../../features/settings/themePreference";
import { getAppVersion } from "../../lib/appInfo";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Segmented } from "../../components/Segmented";
import { SettingsRow } from "../../components/SettingsRow";
import { Text } from "../../components/Text";

export function AccountScreen() {
  const { color, preference, setPreference } = useTheme();
  const status = useSessionStore((state) => state.status);
  const user = useSessionStore((state) => state.user);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const signedIn = status === "signedIn" && user !== null;

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await authActions.signOut();
      router.replace("/welcome");
    } finally {
      setLoggingOut(false);
    }
  }, [loggingOut]);

  const handleLogoutAll = useCallback(async () => {
    if (loggingOutAll) return;
    setLoggingOutAll(true);
    try {
      await authActions.signOutAll();
      setLogoutAllOpen(false);
      router.replace("/welcome");
    } finally {
      setLoggingOutAll(false);
    }
  }, [loggingOutAll]);

  const openSignIn = () => {
    router.push(`/(auth)/sign-in?next=${encodeURIComponent("/(tabs)/account")}` as never);
  };
  const openSignUp = () => {
    router.push(`/(auth)/sign-up?next=${encodeURIComponent("/(tabs)/account")}` as never);
  };

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="title1" color="textPrimary">
          Account
        </Text>

        {signedIn ? (
          <View style={styles.profileRow}>
            <View style={[styles.avatar, { backgroundColor: color.accentDefault }]}>
              <Text variant="headline" color="textOnAccent">
                {emailInitials(user.email)}
              </Text>
            </View>
            <View style={styles.profileMeta}>
              <Text variant="headline" color="textPrimary" numberOfLines={2}>
                {user.email}
              </Text>
              <Text variant="caption" color="textSecondary">
                Signed in
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.guestActions}>
            <Button label="Sign in" onPress={openSignIn} accessibilityLabel="Sign in" />
            <Button
              label="Create account"
              variant="secondary"
              onPress={openSignUp}
              accessibilityLabel="Create account"
            />
          </View>
        )}

        <View style={styles.group}>
          <Text variant="overline" color="textSecondary">
            APP
          </Text>
          <Card>
            <SettingsRow
              icon="sliders"
              label="Appearance"
              value={THEME_PREFERENCE_LABELS[preference]}
              onPress={() => setAppearanceOpen(true)}
              showDivider
            />
            <SettingsRow
              icon="info"
              label="About Matinee"
              onPress={() => router.push("/about")}
            />
          </Card>
        </View>

        {signedIn ? (
          <View style={styles.group}>
            <Text variant="overline" color="textSecondary">
              ACCOUNT
            </Text>
            <Card>
              <SettingsRow
                icon="log-out"
                label="Log out"
                destructive
                disabled={loggingOut}
                onPress={() => {
                  void handleLogout();
                }}
                showDivider
              />
              <SettingsRow
                icon="log-out"
                label="Log out of all devices"
                destructive
                disabled={loggingOutAll}
                onPress={() => setLogoutAllOpen(true)}
              />
            </Card>
          </View>
        ) : null}

        <Text variant="caption" color="textSecondary" style={styles.footer}>
          {accountFooterLabel(getAppVersion())}
        </Text>
      </ScrollView>

      <BottomSheet
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
        title="Appearance"
      >
        <View style={styles.sheetBody}>
          <Text variant="body" color="textSecondary">
            Choose how Matinee looks. System follows your phone setting.
          </Text>
          <Segmented<ThemePreference>
            options={THEME_PREFERENCE_OPTIONS}
            value={preference}
            onChange={(next) => setPreference(next)}
            accessibilityLabel="Appearance"
          />
        </View>
      </BottomSheet>

      <BottomSheet
        open={logoutAllOpen}
        onClose={() => setLogoutAllOpen(false)}
        title="Log out everywhere?"
      >
        <View style={styles.sheetBody}>
          <Text variant="body" color="textSecondary">
            You&apos;ll need to sign in again on every device.
          </Text>
          <Button
            label="Log out everywhere"
            onPress={() => {
              void handleLogoutAll();
            }}
            loading={loggingOutAll}
            disabled={loggingOutAll}
            accessibilityLabel="Log out everywhere"
          />
          <Button
            label="Cancel"
            variant="ghost"
            onPress={() => setLogoutAllOpen(false)}
            disabled={loggingOutAll}
            accessibilityLabel="Cancel"
          />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.xl,
    gap: tokens.space.lg,
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: tokens.radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  profileMeta: {
    flex: 1,
    gap: tokens.space.xxs,
  },
  guestActions: {
    gap: tokens.space.sm,
  },
  group: {
    gap: tokens.space.xs,
  },
  footer: {
    marginTop: tokens.space.xs,
  },
  sheetBody: {
    gap: tokens.space.sm,
  },
});
