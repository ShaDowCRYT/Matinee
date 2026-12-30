import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { router, useNavigation } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";

import { ApiError, mapApiError } from "../../api/errors";
import type { OrderResponse, SeatMapResult } from "../../api/types";
import { useSessionStore } from "../../features/auth/session";
import { fetchAvailability, fetchSeatMap } from "../../features/booking/api";
import { getOrder, cancelOrder, checkoutOrder } from "../../features/orders/api";
import { startCheckout } from "../../features/orders/checkoutStart";
import {
  forgetCheckoutUrl,
  rememberCheckoutUrl,
  useCheckoutUrlStore,
} from "../../features/orders/checkoutUrlStore";
import { createIdempotencyStore, type IdempotencyStore } from "../../features/orders/idempotency";
import {
  canRetryWithSameKey,
  checkoutErrorPhase,
  checkoutOrderTarget,
  holdExpiredBody,
  INCOMPLETE_PAYMENT_COPY,
  labelsForSeatIds,
  parseSeatIdsParam,
  PAYMENT_PROVIDER_BUSY_COPY,
  RELEASE_CONFIRM_BODY,
  RELEASE_CONFIRM_TITLE,
  seatLabelList,
  seatLabels,
} from "../../features/orders/logic";
import { openPaymentBrowser } from "../../features/orders/paymentBrowser";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { Skeleton } from "../../components/Skeleton";
import { Text } from "../../components/Text";
import { TopBar } from "../../components/TopBar";
import { formatMoney, formatShowtimeDateLabel } from "../../lib/format";
import { formatRemaining, remainingMs } from "../../lib/serverClock";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

type CheckoutPhase =
  | "loading"
  | "ready"
  | "paying"
  | "expired"
  | "failed"
  | "refund"
  | "provider_unavailable"
  | "order_in_progress"
  | "offline"
  | "busy"
  | "error";

export type CheckoutScreenProps = {
  showtimeId?: string;
  seatIdsParam?: string;
  orderIdParam?: string;
};

export function CheckoutScreen({ showtimeId, seatIdsParam, orderIdParam }: CheckoutScreenProps) {
  const { color } = useTheme();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const sessionStatus = useSessionStore((state) => state.status);

  const initialOrderId = useMemo(() => {
    if (typeof orderIdParam !== "string") return undefined;
    const trimmed = orderIdParam.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }, [orderIdParam]);
  const existingOrderMode = Boolean(initialOrderId);
  const paramSeatIds = useMemo(() => parseSeatIdsParam(seatIdsParam), [seatIdsParam]);

  const [phase, setPhase] = useState<CheckoutPhase>("loading");
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [seatMap, setSeatMap] = useState<SeatMapResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [seatIdsAttempted, setSeatIdsAttempted] = useState<string[]>(paramSeatIds);
  const [holdExpiresAt, setHoldExpiresAt] = useState<string | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [confirmReleaseOpen, setConfirmReleaseOpen] = useState(false);
  const [releaseError, setReleaseError] = useState<unknown>(null);

  const urls = useCheckoutUrlStore((state) => state.urls);
  const payUrlKey = order?.orderId ?? initialOrderId;
  const payUrl = payUrlKey ? urls[payUrlKey] : undefined;

  const serverOffsetRef = useRef(0);
  const idempotencyRef = useRef<IdempotencyStore | null>(null);
  if (idempotencyRef.current === null) {
    idempotencyRef.current = createIdempotencyStore();
  }
  const attemptRef = useRef<{ seatIds: string[]; idempotencyKey: string } | null>(null);
  const orderIdRef = useRef<string | null>(initialOrderId ?? null);
  const paymentStartedRef = useRef(existingOrderMode);
  const allowLeaveRef = useRef(false);
  const phaseRef = useRef<CheckoutPhase>("loading");

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const applyHoldExpiry = useCallback((iso: string) => {
    setHoldExpiresAt(iso);
    setRemaining(remainingMs(iso, Date.now(), serverOffsetRef.current));
  }, []);

  const applyOrderStatus = useCallback((next: OrderResponse): boolean => {
    const target = checkoutOrderTarget(next.status);
    if (target === "ticket") {
      allowLeaveRef.current = true;
      router.replace(`/ticket/${next.orderId}` as never);
      return true;
    }
    if (target === "failed") {
      setPhase("failed");
      return true;
    }
    if (target === "expired") {
      setPhase("expired");
      return true;
    }
    if (target === "refund") {
      setPhase("refund");
      return true;
    }
    return false;
  }, []);

  const handleStartFailure = useCallback((caught: unknown) => {
    setError(caught);
    const kind = checkoutErrorPhase(caught);
    if (!canRetryWithSameKey(kind)) {
      attemptRef.current = null;
      idempotencyRef.current?.reset();
    }
    if (kind === "hold_expired") setPhase("expired");
    else if (kind === "order_in_progress") setPhase("order_in_progress");
    else if (kind === "provider_unavailable") setPhase("provider_unavailable");
    else if (kind === "offline") setPhase("offline");
    else if (kind === "busy") setPhase("busy");
    else setPhase("error");
  }, []);

  const prepare = useCallback(async () => {
    if (!showtimeId) {
      setPhase("error");
      return;
    }
    setPhase("loading");
    setError(null);
    try {
      const result = await startCheckout({
        showtimeId,
        existingOrderId: initialOrderId,
        paramSeatIds,
        idempotency: idempotencyRef.current!,
        now: () => Date.now(),
        onSeatMap: (map) => setSeatMap(map),
        onServerOffset: (offset) => {
          serverOffsetRef.current = offset;
          setServerOffset(offset);
        },
        onAttempt: (attempt) => {
          attemptRef.current = attempt;
        },
        deps: {
          fetchSeatMap: (id, signal) =>
            queryClient.fetchQuery({
              queryKey: ["seat-map", id],
              queryFn: ({ signal: querySignal }) =>
                fetchSeatMap(id, undefined, signal ?? querySignal),
              staleTime: 10 * 60 * 1000,
            }),
          fetchAvailability: (id) => fetchAvailability(id),
          getOrder: (id) => getOrder(id),
          checkoutOrder: (input) => checkoutOrder(input),
        },
      });
      if (result.mode === "hold_expired") {
        attemptRef.current = null;
        setSeatIdsAttempted(result.seatIds);
        setPhase("expired");
        return;
      }
      if (result.mode === "existing") {
        orderIdRef.current = result.order.orderId;
        setOrder(result.order);
        applyHoldExpiry(result.order.holdExpiresAt);
        if (applyOrderStatus(result.order)) return;
        setPhase("ready");
        return;
      }
      orderIdRef.current = result.order.orderId;
      rememberCheckoutUrl(result.order.orderId, result.checkout.checkoutUrl);
      setOrder(result.order);
      applyHoldExpiry(result.order.holdExpiresAt);
      setPhase("ready");
    } catch (caught) {
      handleStartFailure(caught);
    }
  }, [
    showtimeId,
    initialOrderId,
    paramSeatIds,
    queryClient,
    applyHoldExpiry,
    applyOrderStatus,
    handleStartFailure,
  ]);

  const createOrderWith = useCallback(
    async (seatIds: string[], idempotencyKey: string) => {
      if (!showtimeId) return;
      setPhase("loading");
      setError(null);
      try {
        const created = await checkoutOrder({ showtimeId, seatIds, idempotencyKey });
        orderIdRef.current = created.orderId;
        rememberCheckoutUrl(created.orderId, created.checkoutUrl);
        applyHoldExpiry(created.holdExpiresAt);
        const loaded = await getOrder(created.orderId);
        setOrder(loaded);
        applyHoldExpiry(loaded.holdExpiresAt);
        setPhase("ready");
      } catch (caught) {
        handleStartFailure(caught);
      }
    },
    [showtimeId, applyHoldExpiry, handleStartFailure],
  );

  useEffect(() => {
    if (!showtimeId || sessionStatus !== "signedIn") return;
    const timer = setTimeout(() => {
      void prepare();
    }, 0);
    return () => clearTimeout(timer);
  }, [showtimeId, sessionStatus, prepare]);

  const retryCreate = useCallback(() => {
    const attempt = attemptRef.current;
    if (attempt) {
      void createOrderWith(attempt.seatIds, attempt.idempotencyKey);
    } else {
      void prepare();
    }
  }, [createOrderWith, prepare]);

  const onPay = useCallback(async () => {
    if (!payUrl || !orderIdRef.current) return;
    if (phaseRef.current !== "ready") return;
    paymentStartedRef.current = true;
    setPhase("paying");
    await openPaymentBrowser(payUrl);
    const id = orderIdRef.current;
    if (!id) {
      setPhase("ready");
      return;
    }
    allowLeaveRef.current = true;
    router.replace(`/book/order/${id}/confirming` as never);
  }, [payUrl]);

  useEffect(() => {
    if (!holdExpiresAt) return;
    const tick = () => {
      const value = remainingMs(holdExpiresAt, Date.now(), serverOffset);
      setRemaining(value);
      if (value <= 0 && phaseRef.current === "ready" && !existingOrderMode) {
        setPhase("expired");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt, serverOffset, existingOrderMode]);

  useEffect(() => {
    if (!existingOrderMode || phase !== "ready") return;
    const id = orderIdRef.current;
    if (!id) return;
    let active = true;
    const timer = setInterval(() => {
      void getOrder(id)
        .then((next) => {
          if (!active) return;
          setOrder(next);
          applyHoldExpiry(next.holdExpiresAt);
          const target = checkoutOrderTarget(next.status);
          if (target === "ticket") {
            active = false;
            clearInterval(timer);
            allowLeaveRef.current = true;
            router.replace(`/ticket/${id}` as never);
          } else if (target === "failed") {
            active = false;
            clearInterval(timer);
            setPhase("failed");
          } else if (target === "expired") {
            active = false;
            clearInterval(timer);
            setPhase("expired");
          } else if (target === "refund") {
            active = false;
            clearInterval(timer);
            setPhase("refund");
          }
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [existingOrderMode, phase, applyHoldExpiry]);

  const needsReleaseConfirm = useCallback(() => {
    if (!paymentStartedRef.current) return false;
    if (!orderIdRef.current) return false;
    return phaseRef.current === "ready" || phaseRef.current === "paying";
  }, []);

  const openReleaseConfirm = useCallback(() => {
    setReleaseError(null);
    setConfirmReleaseOpen(true);
  }, []);

  const handleBack = useCallback(async () => {
    if (allowLeaveRef.current) return;
    if (needsReleaseConfirm()) {
      openReleaseConfirm();
      return;
    }
    const id = orderIdRef.current;
    const skipCancel =
      phaseRef.current === "expired" ||
      phaseRef.current === "failed" ||
      phaseRef.current === "refund" ||
      phaseRef.current === "order_in_progress";
    if (id && !paymentStartedRef.current && !skipCancel) {
      try {
        await cancelOrder(id);
        forgetCheckoutUrl(id);
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === "ORDER_NOT_CANCELLABLE") {
          allowLeaveRef.current = true;
          router.replace(`/book/order/${id}/confirming` as never);
          return;
        }
      }
    }
    allowLeaveRef.current = true;
    router.back();
  }, [needsReleaseConfirm, openReleaseConfirm]);

  const onReleaseSeats = useCallback(async () => {
    if (cancelling) return;
    if (needsReleaseConfirm()) {
      openReleaseConfirm();
      return;
    }
    const id = orderIdRef.current;
    setCancelling(true);
    try {
      if (id) {
        try {
          await cancelOrder(id);
          forgetCheckoutUrl(id);
        } catch (caught) {
          if (caught instanceof ApiError && caught.code === "ORDER_NOT_CANCELLABLE") {
            allowLeaveRef.current = true;
            router.replace(`/book/order/${id}/confirming` as never);
            return;
          }
        }
      }
      allowLeaveRef.current = true;
      router.back();
    } finally {
      setCancelling(false);
    }
  }, [cancelling, needsReleaseConfirm, openReleaseConfirm]);

  const onWaitForTicket = useCallback(() => {
    setConfirmReleaseOpen(false);
    const id = orderIdRef.current;
    if (!id) return;
    allowLeaveRef.current = true;
    router.replace(`/book/order/${id}/confirming` as never);
  }, []);

  const onReleaseAnyway = useCallback(async () => {
    if (cancelling) return;
    const id = orderIdRef.current;
    if (!id) {
      setConfirmReleaseOpen(false);
      return;
    }
    setCancelling(true);
    setReleaseError(null);
    try {
      await cancelOrder(id);
      forgetCheckoutUrl(id);
      setConfirmReleaseOpen(false);
      allowLeaveRef.current = true;
      const targetShowtimeId = showtimeId ?? order?.showtimeId;
      if (targetShowtimeId) router.replace(`/book/${targetShowtimeId}/seats` as never);
      else router.back();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "ORDER_NOT_CANCELLABLE") {
        setConfirmReleaseOpen(false);
        allowLeaveRef.current = true;
        router.replace(`/book/order/${id}/confirming` as never);
        return;
      }
      setReleaseError(caught);
    } finally {
      setCancelling(false);
    }
  }, [cancelling, order, showtimeId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (allowLeaveRef.current) return false;
      void handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  useEffect(() => {
    const unsub = (
      navigation as unknown as {
        addListener: (event: string, cb: (event: { preventDefault: () => void }) => void) => () => void;
      }
    ).addListener("beforeRemove", (event) => {
      if (allowLeaveRef.current) return;
      event.preventDefault();
      void handleBack();
    });
    return unsub;
  }, [navigation, handleBack]);

  const expiredLabels = useMemo(() => {
    if (order && order.seats.length > 0) return seatLabelList(order.seats);
    if (seatIdsAttempted.length > 0 && seatMap) {
      return labelsForSeatIds(seatIdsAttempted, seatMap.layout.seats);
    }
    if (paramSeatIds.length > 0 && seatMap) {
      return labelsForSeatIds(paramSeatIds, seatMap.layout.seats);
    }
    return [];
  }, [order, seatIdsAttempted, paramSeatIds, seatMap]);

  const goBackToShowtimes = useCallback(() => {
    allowLeaveRef.current = true;
    const tmdbId = seatMap?.showtime.movie.tmdbId;
    if (tmdbId && showtimeId) {
      router.replace(`/movie/${tmdbId}/showtimes?showtimeId=${encodeURIComponent(showtimeId)}` as never);
    } else {
      router.replace("/(tabs)" as never);
    }
  }, [seatMap, showtimeId]);

  const goToSeats = useCallback(() => {
    allowLeaveRef.current = true;
    if (showtimeId) router.replace(`/book/${showtimeId}/seats` as never);
    else router.replace("/(tabs)" as never);
  }, [showtimeId]);

  const checkoutPath = useMemo(() => {
    if (!showtimeId) return "/book";
    const query = paramSeatIds.length > 0 ? `?seatIds=${encodeURIComponent(paramSeatIds.join(","))}` : "";
    return `/book/${showtimeId}/checkout${query}`;
  }, [showtimeId, paramSeatIds]);

  const releaseSheet = (
    <BottomSheet
      open={confirmReleaseOpen}
      onClose={() => setConfirmReleaseOpen(false)}
      title={RELEASE_CONFIRM_TITLE}
      accessibilityLabel={RELEASE_CONFIRM_TITLE}
    >
      <View style={styles.sheetGap}>
        <Text variant="body" color="textSecondary">{RELEASE_CONFIRM_BODY}</Text>
        {releaseError ? <FormAlert tone="error" message={mapApiError(releaseError).copy} /> : null}
        <Button
          label="Wait for my ticket"
          onPress={onWaitForTicket}
          accessibilityLabel="Wait for my ticket"
        />
        <Button
          label="Release anyway"
          variant="ghost"
          onPress={() => { void onReleaseAnyway(); }}
          loading={cancelling}
          accessibilityLabel="Release anyway"
        />
      </View>
    </BottomSheet>
  );

  if (!showtimeId) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState
            type="error"
            title="Showtime not found"
            body="This showtime isn't available."
            actionLabel="Go back"
            onAction={() => router.back()}
          />
        </View>
      </View>
    );
  }

  if (sessionStatus !== "signedIn") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="Sign in to pay"
            body="You need an account to complete your booking."
            actionLabel="Sign in"
            onAction={() => router.push(`/(auth)/sign-in?next=${encodeURIComponent(checkoutPath)}` as never)}
          />
        </View>
      </View>
    );
  }

  if (phase === "order_in_progress") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="Order already in progress"
            body="You already have an order in progress for this showing. It will expire in a few minutes."
            actionLabel="Back to showtimes"
            onAction={goBackToShowtimes}
          />
        </View>
      </View>
    );
  }

  if (phase === "provider_unavailable") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <View style={styles.centered}>
          <View style={styles.stateStack}>
            <FormAlert tone="busy" message={PAYMENT_PROVIDER_BUSY_COPY} />
            <Button
              label="Choose seats again"
              onPress={goToSeats}
              accessibilityLabel="Choose seats again"
            />
          </View>
        </View>
      </View>
    );
  }

  if (phase === "offline" || phase === "busy" || phase === "error") {
    const mapped = mapApiError(error);
    const emptyType = phase === "offline" ? "offline" : phase === "busy" ? "busy" : "error";
    const title =
      phase === "offline" ? "You're offline" : phase === "busy" ? "Busy right now" : "Could not prepare checkout";
    const fatal = mapped.kind === "fatal";
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <View style={styles.centered}>
          <EmptyState
            type={emptyType}
            title={title}
            body={mapped.copy}
            actionLabel={fatal ? "Go back" : "Retry"}
            onAction={
              fatal
                ? () => { allowLeaveRef.current = true; router.back(); }
                : retryCreate
            }
          />
        </View>
      </View>
    );
  }

  if (phase === "expired") {
    const mapShowtime = seatMap?.showtime;
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <ScrollView contentContainerStyle={styles.content}>
          <FormAlert tone="error" message="Your hold ran out" />
          <Text variant="body" color="textSecondary">{holdExpiredBody(expiredLabels)}</Text>
          {mapShowtime ? (
            <Card>
              <View style={styles.filmRow}>
                <Poster posterUrl={mapShowtime.movie.posterUrl} title={mapShowtime.movie.title} />
                <View style={styles.filmMeta}>
                  <Text variant="headline" color="textPrimary" numberOfLines={2}>{mapShowtime.movie.title}</Text>
                  <Text variant="caption" color="textSecondary">
                    {formatShowtimeDateLabel(mapShowtime.startsAt)} · {mapShowtime.cinema.name}
                  </Text>
                  <Text variant="caption" color="textSecondary">
                    {mapShowtime.screen.name}
                    {expiredLabels.length > 0 ? ` · Seats ${expiredLabels.join(", ")}` : ""}
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}
        </ScrollView>
        <View style={styles.footer}>
          <Button label="Pick seats again" onPress={goToSeats} accessibilityLabel="Pick seats again" />
        </View>
      </View>
    );
  }

  if (phase === "failed") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <ScrollView contentContainerStyle={styles.content}>
          <FormAlert tone="error" message="Payment did not go through" />
          <Text variant="body" color="textSecondary">You have not been charged. Your seats were released.</Text>
        </ScrollView>
        <View style={styles.footer}>
          <Button label="Choose seats again" onPress={goToSeats} accessibilityLabel="Choose seats again" />
        </View>
      </View>
    );
  }

  if (phase === "refund") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="We could not book your seats."
            body="Your refund is on its way."
            actionLabel="Back to films"
            onAction={() => { allowLeaveRef.current = true; router.replace("/(tabs)" as never); }}
          />
        </View>
      </View>
    );
  }

  if (phase === "loading" || !order) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
        <View style={styles.loadingWrap}>
          <Skeleton shape="block" height={44} />
          <Skeleton shape="block" height={200} />
          <Skeleton shape="block" height={96} />
          <Skeleton shape="line" width="70%" />
        </View>
        <View style={styles.footer}>
          <Button label="Pay" onPress={() => {}} disabled accessibilityLabel="Pay, preparing checkout" />
        </View>
      </View>
    );
  }

  const mapShowtime = seatMap?.showtime;
  const orderSeats = order.seats;
  const labelsComma = seatLabels(orderSeats);
  const dateLine = formatShowtimeDateLabel(order.showtime.startsAt);
  const isPaying = phase === "paying";
  const payLabel = isPaying
    ? "Opening secure payment…"
    : `Pay ${formatMoney(order.totalCents, order.currency)}`;
  const showPay = !existingOrderMode || Boolean(payUrl);

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="Checkout" showBack onBack={() => { void handleBack(); }} />
      <ScrollView contentContainerStyle={styles.content}>
        {existingOrderMode ? (
          <FormAlert tone="busy" message={INCOMPLETE_PAYMENT_COPY} />
        ) : null}
        <View
          accessible
          accessibilityRole="timer"
          accessibilityLabel={`Your seats are held for ${formatRemaining(remaining)}`}
          style={[styles.holdRow, { backgroundColor: color.surfaceRaised }]}
        >
          <Icon name="clock" size="sm" color="textAccent" />
          <Text variant="callout" color="textSecondary">Your seats are held for </Text>
          <Text variant="callout" color="textAccent">{formatRemaining(remaining)}</Text>
        </View>
        <Card>
          <View style={styles.filmRow}>
            <Poster
              posterUrl={mapShowtime?.movie.posterUrl ?? null}
              title={mapShowtime?.movie.title ?? "Your booking"}
            />
            <View style={styles.filmMeta}>
              <Text variant="headline" color="textPrimary" numberOfLines={2}>
                {mapShowtime?.movie.title ?? "Your booking"}
              </Text>
              <Text variant="caption" color="textSecondary">
                {dateLine}
                {mapShowtime ? ` · ${mapShowtime.cinema.name}` : ""}
              </Text>
              <Text variant="caption" color="textSecondary">
                {mapShowtime ? `${mapShowtime.screen.name} · ` : ""}Seats {labelsComma}
              </Text>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: color.borderSubtle }]} />
          <View style={styles.amountRow}>
            <Text variant="body" color="textSecondary">{orderSeats.length} × Standard seat</Text>
            <Text variant="body" color="textPrimary">{formatMoney(order.subtotalCents, order.currency)}</Text>
          </View>
          <View style={styles.amountRow}>
            <Text variant="body" color="textSecondary">Booking fee</Text>
            <Text variant="body" color="textPrimary">{formatMoney(order.serviceFeeCents, order.currency)}</Text>
          </View>
          <View style={[styles.divider, { backgroundColor: color.borderSubtle }]} />
          <View style={styles.amountRow}>
            <Text variant="headline" color="textPrimary">Total ({order.currency})</Text>
            <Text variant="headline" color="textPrimary">{formatMoney(order.totalCents, order.currency)}</Text>
          </View>
        </Card>
        <Card>
          <Text variant="headline" color="textPrimary">Pay with Flutterwave</Text>
          <Text variant="caption" color="textSecondary" style={{ marginTop: tokens.space.xs }}>
            Card, bank transfer or USSD. You will finish paying on Flutterwave&apos;s secure page, then come back here.
          </Text>
        </Card>
        <View style={styles.infoRow}>
          <Icon name="info" size="sm" color="textSecondary" />
          <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
            If the showtime is cancelled, we refund you in full.
          </Text>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {showPay ? (
          <Button
            label={payLabel}
            onPress={() => { void onPay(); }}
            loading={isPaying}
            disabled={isPaying || !payUrl}
            accessibilityLabel={payLabel}
          />
        ) : null}
        <Button
          label="Release my seats"
          variant="ghost"
          onPress={() => { void onReleaseSeats(); }}
          loading={cancelling}
          disabled={isPaying}
          accessibilityLabel="Release my seats"
        />
      </View>
      {releaseSheet}
    </View>
  );
}

function Poster({ posterUrl, title }: { posterUrl: string | null; title: string }) {
  const { color } = useTheme();
  if (!posterUrl) {
    return (
      <View style={[styles.poster, styles.posterPlaceholder, { backgroundColor: color.surfaceRaised }]}>
        <Icon name="film" size="sm" color="textSecondary" />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: posterUrl }}
      style={[styles.poster, { backgroundColor: color.surfaceRaised }]}
      contentFit="cover"
      transition={200}
      cachePolicy="disk"
      accessibilityLabel={`${title} poster`}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.md, paddingBottom: tokens.space.xl, gap: tokens.space.md },
  loadingWrap: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.md, gap: tokens.space.md },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: tokens.space.lg },
  stateStack: { gap: tokens.space.md },
  footer: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.sm, paddingBottom: tokens.space.lg, gap: tokens.space.xs },
  holdRow: { flexDirection: "row", alignItems: "center", gap: tokens.space.xs, borderRadius: tokens.radius.md, padding: tokens.space.sm, minHeight: 44 },
  filmRow: { flexDirection: "row", alignItems: "center", gap: tokens.space.sm },
  filmMeta: { flex: 1, gap: tokens.space.xxs },
  poster: { width: 48, height: 72, borderRadius: tokens.radius.sm, overflow: "hidden" },
  posterPlaceholder: { alignItems: "center", justifyContent: "center" },
  divider: { height: 1, marginVertical: tokens.space.sm },
  amountRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: tokens.space.sm, paddingVertical: tokens.space.xxs },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: tokens.space.xs },
  sheetGap: { gap: tokens.space.sm },
});
