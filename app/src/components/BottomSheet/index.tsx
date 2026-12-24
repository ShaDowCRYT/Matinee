import React, { useEffect } from "react";
import { AccessibilityInfo, Modal, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import { Icon } from "../Icon";
import type { BottomSheetProps } from "./types";

export function BottomSheet({ open, onClose, title, children, accessibilityLabel }: BottomSheetProps) {
  const { color } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const collapsed = Math.round(windowHeight * 0.45);
  const expanded = Math.round(windowHeight * 0.86);
  const height = useSharedValue(collapsed);
  const start = useSharedValue(collapsed);
  const [reduceMotion, setReduceMotion] = React.useState(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (mounted) setReduceMotion(v); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);

  const pan = Gesture.Pan()
    .onBegin(() => { start.value = height.value; })
    .onUpdate((e) => {
      const next = start.value - e.translationY;
      height.value = Math.max(collapsed * 0.5, Math.min(expanded, next));
    })
    .onEnd((e) => {
      const shouldClose = e.velocityY > 900 || height.value < collapsed * 0.7;
      const goExpanded = !shouldClose && (e.velocityY < -600 || height.value > (collapsed + expanded) / 2);
      if (shouldClose) {
        runOnJS(onClose)();
        return;
      }
      height.value = withTiming(goExpanded ? expanded : collapsed, { duration: reduceMotion ? 1 : tokens.motion.base });
    });

  useEffect(() => {
    if (open) height.value = withTiming(collapsed, { duration: reduceMotion ? 1 : tokens.motion.base });
  }, [open, collapsed, height, reduceMotion]);

  const sheetStyle = useAnimatedStyle(() => ({ height: height.value }));

  return (
    <Modal visible={open} transparent animationType={reduceMotion ? "none" : "fade"} onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close sheet backdrop" onPress={onClose} style={[styles.scrim, { backgroundColor: color.overlayScrim }]} />
        <GestureDetector gesture={pan}>
          <Animated.View
            accessibilityLabel={accessibilityLabel ?? title}
            style={[styles.sheet, { backgroundColor: color.surface, borderColor: color.borderSubtle, borderTopLeftRadius: tokens.radius.xl, borderTopRightRadius: tokens.radius.xl }, sheetStyle]}
          >
            <View style={styles.handleRow}>
              <View style={{ width: 36, height: tokens.space.xxs, borderRadius: tokens.radius.full, backgroundColor: color.borderStrong }} />
            </View>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text variant="headline">{title}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={onClose} hitSlop={8} style={styles.closeBtn}>
                <Icon name="close" color="textSecondary" />
              </Pressable>
            </View>
            <View style={styles.content}>{children}</View>
          </Animated.View>
        </GestureDetector>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  scrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  sheet: { borderTopWidth: 1, overflow: "hidden" },
  handleRow: { alignItems: "center", paddingTop: tokens.space.xs, paddingBottom: tokens.space.xs },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: tokens.space.md, paddingBottom: tokens.space.xs },
  closeBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  content: { flex: 1, paddingHorizontal: tokens.space.md, paddingBottom: tokens.space.md },
});

export type { BottomSheetProps } from "./types";
