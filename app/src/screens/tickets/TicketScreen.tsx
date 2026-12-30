import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import QRCode from "react-native-qrcode-svg";

import { mapApiError } from "../../api/errors";
import { useSessionStore } from "../../features/auth/session";
import { useTicketDetail } from "../../features/tickets/hooks";
import { buildTicketViewModel } from "../../features/tickets/viewModel";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { Skeleton } from "../../components/Skeleton";
import { Text } from "../../components/Text";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

export type TicketScreenProps = {
  orderId?: string;
};

export function TicketScreen({ orderId }: TicketScreenProps) {
  const { color } = useTheme();
  const sessionStatus = useSessionStore((state) => state.status);
  const detailQuery = useTicketDetail(sessionStatus === "signedIn" ? orderId : undefined);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/tickets" as never);
  };

  if (sessionStatus !== "signedIn") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={goBack}
            style={[styles.backButton, { backgroundColor: color.surfaceRaised }]}
          >
            <Icon name="chevron-left" size="md" color="textPrimary" />
          </Pressable>
          <Text variant="overline" color="textAccent">YOUR TICKET</Text>
        </View>
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="Sign in to see your ticket"
            body="You need an account to view this ticket."
            actionLabel="Sign in"
            onAction={() =>
              router.push(
                `/(auth)/sign-in?next=${encodeURIComponent(orderId ? `/ticket/${orderId}` : "/(tabs)/tickets")}` as never,
              )
            }
          />
        </View>
      </View>
    );
  }

  if (!orderId) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <Header onBack={goBack} />
        <View style={styles.centered}>
          <EmptyState
            type="error"
            title="Ticket not found"
            body="We could not find this ticket."
            actionLabel="Back to my tickets"
            onAction={() => router.replace("/(tabs)/tickets" as never)}
          />
        </View>
      </View>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <Header onBack={goBack} />
        <View style={styles.loadingWrap}>
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={320} />
          <Skeleton shape="block" height={264} />
        </View>
        <View style={styles.footer}>
          <Button label="Done" onPress={() => {}} disabled accessibilityLabel="Done" />
        </View>
      </View>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const mapped = mapApiError(detailQuery.error);
    const fatal = mapped.kind === "fatal";
    const emptyType = mapped.kind === "offline" ? "offline" : mapped.kind === "busy" ? "busy" : "error";
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <Header onBack={goBack} />
        <View style={styles.centered}>
          <EmptyState
            type={emptyType}
            title={fatal ? "Ticket not found" : "Could not load ticket"}
            body={mapped.copy}
            actionLabel={fatal ? "Back to my tickets" : "Retry"}
            onAction={
              fatal
                ? () => router.replace("/(tabs)/tickets" as never)
                : () => { void detailQuery.refetch(); }
            }
          />
        </View>
      </View>
    );
  }

  const { order, ticket } = detailQuery.data;
  const vm = buildTicketViewModel({ order, ticket });

  if (!vm.isTicket) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <Header onBack={goBack} />
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="This ticket isn't ready yet."
            body="We will show it here once payment is complete."
            actionLabel="Back to my tickets"
            onAction={() => router.replace("/(tabs)/tickets" as never)}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <Header onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        {vm.banner ? <FormAlert tone="busy" message={vm.banner} /> : null}
        <Card>
          <View style={styles.topBand}>
            {vm.posterUrl ? (
              <Image
                source={{ uri: vm.posterUrl }}
                style={[styles.poster, { backgroundColor: color.surfaceRaised }]}
                contentFit="cover"
                transition={200}
                cachePolicy="disk"
                accessibilityLabel={`${vm.film} poster`}
              />
            ) : (
              <View style={[styles.poster, styles.posterPlaceholder, { backgroundColor: color.surfaceRaised }]}>
                <Icon name="film" size="lg" color="textSecondary" />
              </View>
            )}
            <View style={styles.topMeta}>
              <Text variant="title1" color="textPrimary" numberOfLines={3}>{vm.film}</Text>
              <Text variant="caption" color="textSecondary">{vm.dateLine}</Text>
              {vm.badge ? <Badge type={vm.badge.type} label={vm.badge.label} /> : null}
              <View
                accessible
                accessibilityLabel={`Admit ${vm.admitWord.toLowerCase()}`}
                style={[styles.stamp, { borderColor: color.textAccent }]}
              >
                <Text variant="overline" color="textAccent">ADMIT</Text>
                <Text variant="title2" color="textAccent">{vm.admitWord}</Text>
              </View>
            </View>
          </View>

          <View style={styles.perforationRow}>
            <View style={[styles.notch, { left: -NOTCH_HALF - tokens.space.md, backgroundColor: color.bg }]} />
            <View style={[styles.perforationLine, { borderColor: color.borderStrong }]} />
            <View style={[styles.notch, { right: -NOTCH_HALF - tokens.space.md, backgroundColor: color.bg }]} />
          </View>

          <View style={styles.stubColumns}>
            <View style={styles.stubColumn}>
              <Text variant="overline" color="textSecondary">CINEMA</Text>
              <Text variant="headline" color="textPrimary" numberOfLines={2}>{vm.cinema || "—"}</Text>
            </View>
            <View style={styles.stubColumn}>
              <Text variant="overline" color="textSecondary">SCREEN</Text>
              <Text variant="headline" color="textPrimary">{vm.screen || "—"}</Text>
            </View>
            <View style={styles.stubColumn}>
              <Text variant="overline" color="textSecondary">SEATS</Text>
              <Text variant="headline" color="textPrimary">{vm.seatLabels || "—"}</Text>
            </View>
          </View>

          {vm.qr ? (
            <View style={styles.qrWrap}>
              <View
                accessible
                accessibilityLabel="Ticket QR code"
                style={[
                  styles.qrTile,
                  { backgroundColor: tokens.color.light.surface, opacity: vm.qr.dimmed ? 0.35 : 1 },
                ]}
              >
                <QRCode
                  value={vm.qr.value}
                  size={240}
                  ecl="L"
                  quietZone={10}
                  color={tokens.color.light.textPrimary}
                  backgroundColor={tokens.color.light.surface}
                />
              </View>
              <Text variant="caption" color="textSecondary" align="center">
                Show this code at the door · Ref {vm.ref}
              </Text>
            </View>
          ) : vm.qrPlaceholder ? (
            <View style={styles.qrWrap}>
              <View
                accessible
                accessibilityLabel="QR code unavailable"
                style={[
                  styles.qrTile,
                  styles.qrPlaceholder,
                  { backgroundColor: color.surfaceRaised, borderColor: color.borderSubtle },
                ]}
              >
                <Icon name="ticket" size="lg" color="textSecondary" />
              </View>
            </View>
          ) : null}
        </Card>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label="Done"
          onPress={() => router.replace("/(tabs)/tickets" as never)}
          accessibilityLabel="Done, go to my tickets"
        />
      </View>
    </View>
  );
}

function Header({ onBack }: { onBack: () => void }) {
  const { color } = useTheme();
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={onBack}
        style={[styles.backButton, { backgroundColor: color.surfaceRaised }]}
      >
        <Icon name="chevron-left" size="md" color="textPrimary" />
      </Pressable>
      <Text variant="overline" color="textAccent">YOUR TICKET</Text>
    </View>
  );
}

const NOTCH_SIZE = 28;
const NOTCH_HALF = NOTCH_SIZE / 2;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.sm,
    paddingBottom: tokens.space.xs,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: tokens.radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: tokens.space.lg },
  loadingWrap: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.md,
    gap: tokens.space.md,
  },
  content: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.sm,
    paddingBottom: tokens.space.xl,
    gap: tokens.space.md,
  },
  footer: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.sm,
    paddingBottom: tokens.space.lg,
  },
  topBand: { flexDirection: "row", alignItems: "flex-start", gap: tokens.space.md },
  poster: { width: 132, height: 198, borderRadius: tokens.radius.sm, overflow: "hidden" },
  posterPlaceholder: { alignItems: "center", justifyContent: "center" },
  topMeta: { flex: 1, gap: tokens.space.xs },
  stamp: {
    alignSelf: "flex-end",
    width: 92,
    height: 92,
    borderRadius: tokens.radius.full,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    marginTop: tokens.space.xs,
    transform: [{ rotate: "-14deg" }],
  },
  perforationRow: {
    height: NOTCH_SIZE,
    justifyContent: "center",
    marginHorizontal: -tokens.space.md,
    marginTop: tokens.space.md,
    marginBottom: tokens.space.xs,
  },
  perforationLine: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    marginHorizontal: tokens.space.md,
  },
  notch: {
    position: "absolute",
    width: NOTCH_SIZE,
    height: NOTCH_SIZE,
    borderRadius: tokens.radius.full,
    top: 0,
  },
  stubColumns: { flexDirection: "row", gap: tokens.space.sm, marginTop: tokens.space.xs },
  stubColumn: { flex: 1, gap: tokens.space.xxs },
  qrWrap: { alignItems: "center", gap: tokens.space.sm, marginTop: tokens.space.md },
  qrTile: {
    width: 264,
    height: 264,
    borderRadius: tokens.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  qrPlaceholder: { borderWidth: 1, opacity: 0.35 },
});
