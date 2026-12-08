// Copied from rota: app/src/components/StateView.tsx (9eb0544). Changes: removed the spinner loading branch; screens use Skeleton for loading.
import React from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Text } from "./Text";

type Props = {
  emptyMessage?: string;
  errorMessage?: string;
  onRetry?: () => void;
};

export function StateView({ emptyMessage, errorMessage, onRetry }: Props) {
  const theme = useTheme();

  if (errorMessage) {
    return (
      <View style={[styles.container, { padding: theme.spacing.xl }]}>
        <Text variant="heading" align="center">
          Something went wrong
        </Text>
        <Text
          variant="body"
          color={theme.colors.textMuted}
          align="center"
          style={{ marginTop: theme.spacing.sm }}
        >
          {errorMessage}
        </Text>
        {onRetry ? (
          <Button
            label="Retry"
            onPress={onRetry}
            accessibilityLabel="Retry"
            style={{ marginTop: theme.spacing.lg }}
          />
        ) : null}
      </View>
    );
  }

  if (emptyMessage) {
    return (
      <View style={[styles.container, { padding: theme.spacing.xl }]}>
        <Text variant="body" color={theme.colors.textMuted} align="center">
          {emptyMessage}
        </Text>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
});
