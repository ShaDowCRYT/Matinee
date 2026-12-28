export type HapticKind = "light" | "selection" | "success" | "warning";

export async function haptic(kind: HapticKind, reduceMotionEnabled: boolean): Promise<void> {
  if (reduceMotionEnabled) return;
  try {
    const Haptics = await import("expo-haptics");
    if (kind === "selection") {
      await Haptics.selectionAsync();
      return;
    }
    if (kind === "success") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    if (kind === "warning") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    return;
  }
}
