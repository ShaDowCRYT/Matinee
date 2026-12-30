import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { ApiError, mapApiError } from "../../../api/errors";
import type { AvailabilityResult } from "../../../api/types";
import { BottomSheet } from "../../../components/BottomSheet";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { HoldTimer } from "../../../components/HoldTimer";
import { Icon } from "../../../components/Icon";
import { SeatMap } from "../../../components/SeatMap";
import { Skeleton } from "../../../components/Skeleton";
import { Text } from "../../../components/Text";
import { TopBar } from "../../../components/TopBar";
import { useToast } from "../../../components/Toast";
import { fetchAvailability, fetchSeatMap, createHold, releaseHold } from "../../../features/booking/api";
import {
  buildSeatItems,
  compressSeatLabels,
  earliestExpiresAt,
  holdErrorOutcome,
} from "../../../features/booking/logic";
import {
  acceptAvailability,
  beginSeatRequest,
  createOptimisticState,
  optimisticSeatStates,
  optimisticSelection,
  settleSeatRequest,
} from "../../../features/booking/optimisticSeats";
import { formatDateChip, formatMoney, formatTime } from "../../../lib/format";
import { haptic } from "../../../lib/haptics";
import { formatRemaining, remainingMs, serverOffsetMs } from "../../../lib/serverClock";
import { useReducedMotion } from "../../../lib/useReducedMotion";
import { tokens } from "../../../theme/tokens";
import { useTheme } from "../../../theme/useTheme";

const DEFAULT_POLL_MS = 3000;
const MAX_SEATS = 8;

export default function SeatSelectionRoute() {
  const { color } = useTheme();
  const { show } = useToast();
  const reduceMotion = useReducedMotion();
  const navigation = useNavigation();
  const { showtimeId } = useLocalSearchParams<{ showtimeId: string }>();
  const [optimistic, setOptimistic] = useState(createOptimisticState);
  const epochRef = useRef(0);
  const [availabilityError, setAvailabilityError] = useState<unknown>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [expandedSeats, setExpandedSeats] = useState(false);
  const [busyState, setBusyState] = useState<{ message: string; retryAfterSeconds?: number } | null>(null);
  const hadHoldsRef = useRef(false);
  const expiryCheckedForRef = useRef<string | null>(null);
  const [firstHoldToastShown, setFirstHoldToastShown] = useState(false);
  const [holdExpired, setHoldExpired] = useState(false);
  const [isFocused, setIsFocused] = useState(true);
  const [remaining, setRemaining] = useState(0);
  const allowLeaveRef = useRef(false);

  const acceptIncoming = useCallback((data: AvailabilityResult, requestEpoch: number) => {
    if (requestEpoch !== epochRef.current) return;
    setOptimistic((prev) => acceptAvailability(prev, data, requestEpoch));
    setAvailabilityError(null);
  }, []);

  const failIncoming = useCallback((error: unknown, requestEpoch: number) => {
    if (requestEpoch !== epochRef.current) return;
    setAvailabilityError(error);
  }, []);

  const seatMapQuery = useQuery({
    queryKey: ["seat-map", showtimeId],
    queryFn: ({ signal }) => fetchSeatMap(showtimeId!, undefined, signal),
    enabled: Boolean(showtimeId),
    staleTime: 10 * 60 * 1000,
  });

  const availabilityQuery = useQuery({
    queryKey: ["availability", showtimeId],
    queryFn: async ({ signal }) => {
      const requestEpoch = epochRef.current;
      try {
        const data = await fetchAvailability(showtimeId!, undefined, signal);
        acceptIncoming(data, requestEpoch);
        return data;
      } catch (e) {
        failIncoming(e, requestEpoch);
        throw e;
      }
    },
    enabled: Boolean(showtimeId) && isFocused && !busyState,
    refetchInterval: isFocused && !busyState ? (query) => (query.state.data?.pollAfterMs ?? DEFAULT_POLL_MS) : false,
    staleTime: 0,
  });
  const refetchAvailability = availabilityQuery.refetch;
  const availabilityFetching = availabilityQuery.isFetching;

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      void refetchAvailability();
      return () => setIsFocused(false);
    }, [refetchAvailability]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      const focused = state === "active";
      setIsFocused(focused);
      if (focused) void refetchAvailability();
    });
    return () => sub.remove();
  }, [refetchAvailability]);

  const server = optimistic.server;
  const myHolds = server?.myHolds ?? [];
  const earliest = earliestExpiresAt(myHolds);
  const serverTime = server?.serverTime ?? null;
  const selectedIds = optimisticSelection(optimistic);
  const seatStates = optimisticSeatStates(optimistic);

  useEffect(() => {
    if (myHolds.length > 0) hadHoldsRef.current = true;
  }, [myHolds.length]);

  useEffect(() => {
    if (!earliest) return;
    const tick = () => {
      const offset = serverTime ? serverOffsetMs(serverTime, Date.now()) : 0;
      setRemaining(remainingMs(earliest, Date.now(), offset));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [earliest, serverTime]);

  useEffect(() => {
    if (!hadHoldsRef.current || earliest === null || remaining > 0 || availabilityFetching) return;
    if (server && server.myHolds.length === 0) {
      const t = setTimeout(() => setHoldExpired(true), 0);
      return () => clearTimeout(t);
    }
    if (expiryCheckedForRef.current === earliest) return;
    expiryCheckedForRef.current = earliest;
    void refetchAvailability();
    return undefined;
  }, [earliest, remaining, availabilityFetching, server, refetchAvailability]);

  const seatItems = useMemo(() => buildSeatItems(seatMapQuery.data?.layout.seats ?? []), [seatMapQuery.data]);
  const seatById = useMemo(() => {
    const out: Record<string, { rowLabel: string; seatNumber: number }> = {};
    for (const s of seatItems) out[s.id] = { rowLabel: s.rowLabel, seatNumber: s.seatNumber };
    return out;
  }, [seatItems]);

  const selectedLabels = useMemo(() => compressSeatLabels(selectedIds, seatById), [selectedIds, seatById]);
  const showtime = seatMapQuery.data?.showtime;
  const priceLabel = showtime ? formatMoney(showtime.priceCents, showtime.currency) : "";
  const hasHeldSeats = selectedIds.length > 0;

  const confirmLeave = useCallback(() => {
    setLeaveOpen(true);
  }, []);

  const releaseAllBestEffort = useCallback(async () => {
    if (!showtimeId) return;
    const ids = [...selectedIds];
    await Promise.all(ids.map((id) => releaseHold(showtimeId, id).catch(() => undefined)));
  }, [showtimeId, selectedIds]);

  const doLeave = useCallback(async () => {
    setLeaveOpen(false);
    allowLeaveRef.current = true;
    await releaseAllBestEffort();
    router.back();
  }, [releaseAllBestEffort]);

  useEffect(() => {
    const onBack = () => {
      if (allowLeaveRef.current) return false;
      if (hasHeldSeats) {
        confirmLeave();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, [hasHeldSeats, confirmLeave]);

  useEffect(() => {
    const unsub = (navigation as unknown as { addListener: (event: string, cb: (e: { preventDefault: () => void }) => void) => () => void }).addListener(
      "beforeRemove",
      (e) => {
        if (allowLeaveRef.current || !hasHeldSeats) return;
        e.preventDefault();
        confirmLeave();
      },
    );
    return unsub;
  }, [navigation, hasHeldSeats, confirmLeave]);

  const onToggleSeat = useCallback(async (seatId: string) => {
    if (!showtimeId || !optimistic.server) return;
    const currentSelection = optimisticSelection(optimistic);
    const isSelected = currentSelection.includes(seatId);
    const state = seatStates[seatId] ?? "available";
    if (!isSelected && (state === "sold" || state === "held")) return;
    if (!isSelected && currentSelection.length >= MAX_SEATS) {
      show({ type: "info", message: "You can hold up to 8 seats per showtime.", action: { label: "Got it", onPress: () => {} } });
      return;
    }

    const op = isSelected ? "remove" : "add";
    const started = beginSeatRequest(optimistic, seatId, op);
    if (!started.accepted) return;
    setOptimistic(started.state);

    let shouldRefetch = true;
    try {
      if (op === "add") {
        const hold = await createHold(showtimeId, seatId);
        epochRef.current += 1;
        setOptimistic((prev) =>
          settleSeatRequest({ ...prev, epoch: epochRef.current }, seatId, true, { expiresAt: hold.expiresAt }),
        );
        if (!firstHoldToastShown && optimistic.server.myHolds.length === 0) {
          setFirstHoldToastShown(true);
          show({ type: "success", message: "Seats held for 10 minutes" });
        }
        void haptic("light", reduceMotion);
      } else {
        await releaseHold(showtimeId, seatId);
        epochRef.current += 1;
        setOptimistic((prev) => settleSeatRequest({ ...prev, epoch: epochRef.current }, seatId, true));
      }
    } catch (e) {
      setOptimistic((prev) => settleSeatRequest(prev, seatId, false));
      if (e instanceof ApiError) {
        const outcome = holdErrorOutcome(e.code);
        if (outcome.kind === "seat-taken") {
          void haptic("warning", reduceMotion);
          const label = seatById[seatId] ? `${seatById[seatId]!.rowLabel}${seatById[seatId]!.seatNumber}` : "that seat";
          show({ type: "error", message: `Someone just took ${label}.`, action: { label: "Pick another", onPress: () => {} } });
        } else if (outcome.kind === "limit") {
          show({ type: "info", message: "You can hold up to 8 seats per showtime.", action: { label: "Got it", onPress: () => {} } });
        } else if (outcome.kind === "not-admitted") {
          shouldRefetch = false;
          router.replace(`/book/${showtimeId}/waiting` as never);
          return;
        } else if (outcome.kind === "unavailable") {
          shouldRefetch = false;
          setBusyState({ message: mapApiError(e).copy, retryAfterSeconds: e.retryAfterSeconds });
        } else if (outcome.kind === "rate-limited") {
          show({ type: "error", message: "You're going too fast. Try again in a moment." });
        } else {
          const mapped = mapApiError(e);
          show({ type: "error", message: mapped.copy });
        }
      } else {
        show({ type: "error", message: mapApiError(e).copy });
      }
    } finally {
      if (shouldRefetch) void refetchAvailability();
    }
  }, [showtimeId, optimistic, seatStates, firstHoldToastShown, reduceMotion, show, refetchAvailability, seatById]);

  useEffect(() => {
    if (!busyState) return;
    const ms = Math.max(1, (busyState.retryAfterSeconds ?? 2)) * 1000;
    const t = setTimeout(() => {
      setBusyState(null);
      void refetchAvailability();
    }, ms);
    return () => clearTimeout(t);
  }, [busyState, refetchAvailability]);

  if (!showtimeId) {
    return <View style={[styles.screen, { backgroundColor: color.bg }]}><TopBar title="Choose seats" onBack={() => router.back()} /><EmptyState type="error" title="Showtime not found" body="This showtime isn't available." actionLabel="Go back" onAction={() => router.back()} /></View>;
  }

  if (seatMapQuery.isLoading) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" showBack onBack={() => router.back()} />
        <View style={styles.loadingWrap}>
          <Skeleton shape="line" width="70%" />
          <Skeleton shape="block" width="100%" height={320} />
          <Skeleton shape="line" width="50%" />
        </View>
      </View>
    );
  }

  if (seatMapQuery.isError || !seatMapQuery.data) {
    const mapped = mapApiError(seatMapQuery.error);
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState type={mapped.kind === "offline" ? "offline" : mapped.kind === "busy" ? "busy" : "error"} title="Could not load seats" body={mapped.copy} actionLabel="Retry" onAction={() => { void seatMapQuery.refetch(); void refetchAvailability(); }} />
        </View>
      </View>
    );
  }

  const isCancelled = showtime?.status === "cancelled";
  if (isCancelled) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState type="empty" title="This showing was cancelled" body="This showtime is no longer available." actionLabel="Back to showtimes" onAction={() => router.back()} />
        </View>
      </View>
    );
  }

  if (holdExpired) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState type="empty" title="Your seats were released" body="Your hold expired. You can choose seats again." actionLabel="Choose seats again" onAction={() => { hadHoldsRef.current = false; expiryCheckedForRef.current = null; setHoldExpired(false); setFirstHoldToastShown(false); void refetchAvailability(); }} />
        </View>
      </View>
    );
  }

  if (busyState) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState type="busy" title="Busy right now" body={busyState.message} actionLabel="Retry now" onAction={() => { setBusyState(null); void refetchAvailability(); }} />
        </View>
      </View>
    );
  }

  const mappedAvailabilityError = availabilityError ? mapApiError(availabilityError) : null;
  if (mappedAvailabilityError && !server) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Choose seats" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState type={mappedAvailabilityError.kind === "offline" ? "offline" : mappedAvailabilityError.kind === "busy" ? "busy" : "error"} title="Could not load seats" body={mappedAvailabilityError.copy} actionLabel="Retry" onAction={() => { setAvailabilityError(null); void refetchAvailability(); }} />
        </View>
      </View>
    );
  }

  const dateChip = showtime ? formatDateChip(showtime.startsAt) : null;
  const dateLabel = dateChip ? (dateChip.isToday ? "Today" : `${dateChip.day} ${dateChip.dateNumber}`) : "";
  const showtimeCaption = showtime ? `${showtime.movie.title} · ${dateLabel} ${formatTime(showtime.startsAt)} · ${showtime.screen.name}` : "";
  const hasSelection = selectedIds.length > 0;
  const remainingDisplay = earliest ? remaining : 0;

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar
        title="Choose seats"
        showBack
        onBack={() => {
          if (hasHeldSeats) confirmLeave();
          else router.back();
        }}
        right={earliest && hasSelection ? <HoldTimer remainingMs={remainingDisplay} /> : undefined}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="caption" color="textSecondary" style={{ marginBottom: tokens.space.md }}>{showtimeCaption}</Text>

        <SeatMap
          seats={seatItems}
          seatStates={seatStates}
          selectedIds={selectedIds}
          onToggleSeat={(id) => { void onToggleSeat(id); }}
          maxSelectable={MAX_SEATS}
        />

        <Text variant="caption" color="textSecondary" align="center" style={{ marginTop: tokens.space.sm }}>
          Pinch to zoom · Tap a seat to hold it for 10 minutes
        </Text>
      </ScrollView>

      {hasSelection ? (
        <View style={[styles.footer, { backgroundColor: color.surface, borderTopColor: color.borderSubtle }]}>
          <Pressable onPress={() => setExpandedSeats(true)} accessibilityRole="button" accessibilityLabel="Show selected seats" style={styles.footerTop}>
            <View style={{ flex: 1 }}>
              <Text variant="headline" color="textPrimary">{selectedIds.length} {selectedIds.length === 1 ? "seat" : "seats"} · {selectedLabels}</Text>
              <Text variant="caption" color="textSecondary">{earliest ? `Held for ${formatRemaining(remainingDisplay)}` : ""}</Text>
            </View>
            <Text variant="callout" color="textSecondary">{priceLabel} per seat</Text>
          </Pressable>
          <Button label="Continue" onPress={() => router.push(`/book/${showtimeId}/checkout?seatIds=${encodeURIComponent(selectedIds.join(","))}` as never)} accessibilityLabel="Continue to checkout" />
        </View>
      ) : (
        <View style={[styles.footer, { backgroundColor: color.surface, borderTopColor: color.borderSubtle }]}>
          <View style={{ gap: tokens.space.xxs, marginBottom: tokens.space.sm }}>
            <Text variant="headline" color="textPrimary">No seats yet</Text>
            <Text variant="caption" color="textSecondary">You can hold up to 8 seats. Seats are {priceLabel} each.</Text>
          </View>
          <Button label="Continue" disabled onPress={() => {}} accessibilityLabel="Continue to checkout" />
        </View>
      )}

      <BottomSheet open={expandedSeats} onClose={() => setExpandedSeats(false)} title="Selected seats">
        <View style={{ gap: tokens.space.sm }}>
          {selectedIds.map((id) => {
            const seat = seatById[id];
            const label = seat ? `${seat.rowLabel}${seat.seatNumber}` : id;
            return (
              <View key={id} style={styles.seatRow}>
                <Text variant="body" color="textPrimary" style={{ flex: 1 }}>Seat {label}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove seat ${label}`}
                  onPress={() => { void onToggleSeat(id); }}
                  hitSlop={8}
                  style={styles.removeBtn}
                >
                  <Icon name="close" color="textSecondary" />
                </Pressable>
              </View>
            );
          })}
        </View>
      </BottomSheet>

      <BottomSheet open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Leave seat selection?">
        <View style={{ gap: tokens.space.sm }}>
          <Text variant="body" color="textSecondary">Your seats will be released.</Text>
          <Button label="Stay" onPress={() => setLeaveOpen(false)} accessibilityLabel="Stay on seat selection" />
          <Button label="Leave" variant="ghost" onPress={() => { void doLeave(); }} accessibilityLabel="Leave and release seats" />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.sm, paddingBottom: tokens.space.xl },
  loadingWrap: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.lg, gap: tokens.space.md },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: tokens.space.lg },
  footer: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.sm, paddingBottom: tokens.space.md, borderTopWidth: 1 },
  footerTop: { flexDirection: "row", alignItems: "flex-start", gap: tokens.space.sm, marginBottom: tokens.space.sm },
  seatRow: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  removeBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
