import React, { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { FlashList } from "@shopify/flash-list";

import { mapApiError } from "../../api/errors";
import type { TicketStatusFilter } from "../../api/types";
import { useSessionStore } from "../../features/auth/session";
import { useTicketsList } from "../../features/tickets/hooks";
import { flattenTicketPages } from "../../features/tickets/pagination";
import { buildTicketRows, type TicketRow } from "../../features/tickets/sections";
import { ticketStatusBadge, ticketStatusNote } from "../../features/tickets/viewModel";
import { seatLabels } from "../../features/orders/logic";
import { Badge } from "../../components/Badge";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { Segmented } from "../../components/Segmented";
import { Skeleton } from "../../components/Skeleton";
import { Text } from "../../components/Text";
import { formatShowtimeDateLabel } from "../../lib/format";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

const TIME_FILTER_OPTIONS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
] as const;

export function MyTicketsScreen() {
  const { color } = useTheme();
  const sessionStatus = useSessionStore((state) => state.status);
  const signedIn = sessionStatus === "signedIn";
  const [when, setWhen] = useState<TicketStatusFilter>("upcoming");
  const query = useTicketsList(when, signedIn);
  const nextLockRef = useRef(false);

  const tickets = useMemo(() => flattenTicketPages(query.data?.pages ?? []), [query.data]);
  const rows = useMemo(() => buildTicketRows(tickets, when, new Date()), [tickets, when]);

  const loadMore = useCallback(() => {
    if (nextLockRef.current || !query.hasNextPage || query.isFetchingNextPage) return;
    nextLockRef.current = true;
    void query
      .fetchNextPage()
      .catch(() => undefined)
      .finally(() => {
        nextLockRef.current = false;
      });
  }, [query]);

  const onRefresh = useCallback(() => {
    if (query.isRefetching) return;
    void query.refetch();
  }, [query]);

  const renderItem = useCallback(
    ({ item }: { item: TicketRow }) => {
      if (item.kind === "header") {
        return (
          <Text
            variant="overline"
            color={item.tone === "accent" ? "textAccent" : "textSecondary"}
            style={styles.sectionHeader}
          >
            {item.label}
          </Text>
        );
      }
      const ticket = item.ticket;
      const badge = ticketStatusBadge(ticket.status);
      const note = ticketStatusNote(ticket.status);
      const dateLine = `${formatShowtimeDateLabel(ticket.startsAt)} · ${ticket.cinema}`;
      const seats = seatLabels(ticket.seats);
      return (
        <View style={styles.rowWrap}>
          <Card
            variant="tappable"
            onPress={() => router.push(`/ticket/${ticket.orderId}` as never)}
            accessibilityLabel={`${ticket.film}, ${badge?.label ?? ticket.status}, ${dateLine}`}
          >
            <View style={styles.ticketRow}>
              {ticket.posterUrl ? (
                <Image
                  source={{ uri: ticket.posterUrl }}
                  style={[styles.poster, { backgroundColor: color.surfaceRaised }]}
                  contentFit="cover"
                  transition={200}
                  cachePolicy="disk"
                  accessibilityLabel={`${ticket.film} poster`}
                />
              ) : (
                <View style={[styles.poster, styles.posterPlaceholder, { backgroundColor: color.surfaceRaised }]}>
                  <Icon name="film" size="sm" color="textSecondary" />
                </View>
              )}
              <View style={styles.ticketMeta}>
                {badge ? <Badge type={badge.type} label={badge.label} /> : null}
                <Text variant="headline" color="textPrimary" numberOfLines={2}>{ticket.film}</Text>
                <Text variant="caption" color="textSecondary" numberOfLines={1}>{dateLine}</Text>
                <Text variant="caption" color="textSecondary" numberOfLines={1}>
                  {ticket.screen} · {seats}
                </Text>
                {note ? <Text variant="caption" color="statusInfo">{note}</Text> : null}
              </View>
            </View>
          </Card>
        </View>
      );
    },
    [color.surfaceRaised],
  );

  if (!signedIn) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <View style={styles.header}>
          <Text variant="title1" color="textPrimary">My tickets</Text>
        </View>
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="Sign in to see your tickets"
            body="Your tickets are saved to your account."
            actionLabel="Sign in"
            onAction={() =>
              router.push(`/(auth)/sign-in?next=${encodeURIComponent("/(tabs)/tickets")}` as never)
            }
          />
        </View>
      </View>
    );
  }

  const mappedError = query.isError ? mapApiError(query.error) : null;
  const showSkeletons = query.isLoading;
  const showError = query.isError && tickets.length === 0;
  const showEmpty = !showSkeletons && !showError && tickets.length === 0;

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <View style={styles.header}>
        <Text variant="title1" color="textPrimary">My tickets</Text>
        <Segmented
          options={TIME_FILTER_OPTIONS}
          value={when}
          onChange={setWhen}
          accessibilityLabel="Ticket timeframe"
        />
      </View>

      {showSkeletons ? (
        <View style={styles.skeletonWrap}>
          <Skeleton shape="block" height={112} />
          <Skeleton shape="block" height={112} />
          <Skeleton shape="block" height={112} />
        </View>
      ) : showError ? (
        <View style={styles.centered}>
          <EmptyState
            type={mappedError?.kind === "offline" ? "offline" : mappedError?.kind === "busy" ? "busy" : "error"}
            title="Could not load tickets"
            body={mappedError?.copy ?? "Something went wrong. Try again."}
            actionLabel="Retry"
            onAction={() => { void query.refetch(); }}
          />
        </View>
      ) : showEmpty ? (
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="No tickets yet"
            body="When you book a film, your tickets will appear here."
            actionLabel="Browse films"
            onAction={() => router.replace("/(tabs)" as never)}
          />
        </View>
      ) : (
        <FlashList
          data={rows}
          renderItem={renderItem}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.kind}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          onRefresh={onRefresh}
          refreshing={query.isRefetching && !query.isFetchingNextPage}
          contentContainerStyle={styles.listContent}
          ListFooterComponent={
            query.isFetchingNextPage ? (
              <View style={styles.footerWrap}>
                <Skeleton shape="block" height={112} />
              </View>
            ) : tickets.length > 0 && !query.hasNextPage ? (
              <Text variant="caption" color="textSecondary" align="center" style={styles.endCaption}>
                You&apos;re all caught up.
              </Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.md,
    gap: tokens.space.md,
  },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: tokens.space.lg },
  skeletonWrap: {
    paddingHorizontal: tokens.space.lg,
    gap: tokens.space.md,
  },
  listContent: {
    paddingHorizontal: tokens.space.lg,
    paddingBottom: tokens.space.xl,
  },
  sectionHeader: { marginTop: tokens.space.sm, marginBottom: tokens.space.xs },
  rowWrap: { paddingBottom: tokens.space.md },
  ticketRow: { flexDirection: "row", alignItems: "center", gap: tokens.space.md },
  poster: { width: 64, height: 96, borderRadius: tokens.radius.sm, overflow: "hidden" },
  posterPlaceholder: { alignItems: "center", justifyContent: "center" },
  ticketMeta: { flex: 1, gap: tokens.space.xxs },
  footerWrap: { paddingBottom: tokens.space.md },
  endCaption: { marginTop: tokens.space.sm, marginBottom: tokens.space.md },
});
