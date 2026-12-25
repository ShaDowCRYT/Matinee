import React from "react";
import { View } from "react-native";

import { Text } from "../../components/Text";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

export default function AccountTab() {
  const { color } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: color.bg, padding: tokens.space.lg }}>
      <Text variant="title2" color="textPrimary">Account</Text>
    </View>
  );
}

