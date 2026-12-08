import React, { useEffect, useState } from "react";
import { Animated, DimensionValue } from "react-native";

import { useTheme } from "../theme/useTheme";

type Props = {
  width?: DimensionValue;
  height: number;
  radius?: number;
};

export function Skeleton({ width = "100%", height, radius }: Props) {
  const theme = useTheme();
  const [pulse] = useState(() => new Animated.Value(0.5));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: theme.durations.skeleton,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.5,
          duration: theme.durations.skeleton,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, theme.durations.skeleton]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height,
        borderRadius: radius ?? theme.radii.sm,
        backgroundColor: theme.colors.border,
        opacity: pulse,
      }}
    />
  );
}
