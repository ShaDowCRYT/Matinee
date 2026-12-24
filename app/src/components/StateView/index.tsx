import React from "react";
import { View } from "react-native";
import { Text } from "../Text";
import { Button } from "../Button";
import { tokens } from "../../theme/tokens";
import type { StateViewProps } from "./types";

export function StateView({ emptyMessage, errorMessage, onRetry }: StateViewProps) {
  if (errorMessage) {
    return (
      <View style={{ alignItems: "center", justifyContent: "center", padding: tokens.space.xl }}>
        <Text variant="headline" align="center">Something went wrong</Text>
        <Text variant="body" color="textSecondary" align="center" style={{ marginTop: tokens.space.sm }}>{errorMessage}</Text>
        {onRetry ? <Button label="Retry" onPress={onRetry} accessibilityLabel="Retry" style={{ marginTop: tokens.space.lg }} /> : null}
      </View>
    );
  }
  if (emptyMessage) {
    return (
      <View style={{ alignItems: "center", justifyContent: "center", padding: tokens.space.xl }}>
        <Text variant="body" color="textSecondary" align="center">{emptyMessage}</Text>
      </View>
    );
  }
  return null;
}

export type { StateViewProps } from "./types";
