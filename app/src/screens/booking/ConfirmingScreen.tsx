import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { mapApiError } from "../../api/errors";
import type { OrderResponse } from "../../api/types";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { ProgressRing } from "../../components/ProgressRing";
import { Skeleton } from "../../components/Skeleton";
import { Text } from "../../components/Text";
import {
  createConfirmingPoller,
  type ConfirmingPoller,
} from "../../features/orders/confirmingPoller";
import { getOrder } from "../../features/orders/api";
import { createDelayedReveal } from "../../features/orders/delayedReveal";
import {
  confirmingSteps,
  holdExpiredBody,
  orderStatusToScreen,
  seatLabelList,
  shortOrderRef,
  type ConfirmingStepState,
} from "../../features/orders/logic";
import { formatMoney } from "../../lib/format";
import { haptic } from "../../lib/haptics";
import { useReducedMotion } from "../../lib/useReducedMotion";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

type ConfirmingView = "confirming" | "failed" | "expired" | "refund" | "timeout" | "error";

export type ConfirmingScreenProps = {
  orderId?: string;
};

export function ConfirmingScreen({ orderId }: ConfirmingScreenProps) {
  const { color } = useTheme();
  const reduceMotion = useReducedMotion();
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [view, setView] = useState<ConfirmingView>("confirming");
  const [error, setError] = useState<unknown>(null);
  const [showIncomplete, setShowIncomplete] = useState(false);
  const pollerRef = useRef<ConfirmingPoller | null>(null);
  const orderStatus = order?.status;
  const hasOrder = order !== null;

  useEffect(() => {
    if (!hasOrder || orderStatus !== "pending_payment") return;
    const reveal = createDelayedReveal({
      onReveal: () => setShowIncomplete(true),
    });
    reveal.start();
    return () => reveal.stop();
  }, [hasOrder, orderStatus]);

  const startPolling = useCallback(() => {
    if (!orderId) return;
    const id = orderId;
    pollerRef.current?.stop();
    setError(null);
    setView("confirming");
    const poller = createConfirmingPoller({
      fetchOrder: () => getOrder(id),
      onOrder: (next) => {
        setOrder(next as OrderResponse);
        if (next.status === "pending_payment") setView("confirming");
      },
      onFinal: (finalOrder) => {
        const full = finalOrder as OrderResponse;
        const target = orderStatusToScreen(full.status);
        if (target === "ticket") {
          void haptic("success", reduceMotion);
          router.replace(`/ticket/${id}` as never);
        } else if (target === "failed") {
          setView("failed");
        } else if (target === "hold_expired") {
          setView("expired");
        } else if (target === "refund") {
          setView("refund");
        }
      },
      onTimeout: () => setView("timeout"),
      onError: (caught) => {
        setError(caught);
        setView("error");
      },
    });
    pollerRef.current = poller;
    poller.start();
  }, [orderId, reduceMotion]);

  useEffect(() => {
    if (!orderId) return;
    const timer = setTimeout(() => {
      startPolling();
    }, 0);
    return () => {
      clearTimeout(timer);
      pollerRef.current?.stop();
    };
  }, [orderId, startPolling]);

  const chooseSeatsAgain = useCallback(() => {
    if (order?.showtimeId) {
      router.replace(`/book/${order.showtimeId}` as never);
      return;
    }
    router.replace("/(tabs)" as never);
  }, [order]);

  if (!orderId) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <View style={styles.centered}>
          <EmptyState
            type="error"
            title="Order not found"
            body="We could not find this order."
            actionLabel="Back to films"
            onAction={() => router.replace("/(tabs)" as never)}
          />
        </View>
      </View>
    );
  }

  if (view === "failed") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <ScrollView contentContainerStyle={styles.resultContent}>
          <FormAlert tone="error" message="Payment did not go through" />
          <Text variant="body" color="textSecondary">You have not been charged. Your seats were released.</Text>
        </ScrollView>
        <View style={styles.footer}>
          <Button label="Choose seats again" onPress={chooseSeatsAgain} accessibilityLabel="Choose seats again" />
        </View>
      </View>
    );
  }

  if (view === "expired") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <ScrollView contentContainerStyle={styles.resultContent}>
          <FormAlert tone="error" message="Your hold ran out" />
          <Text variant="body" color="textSecondary">
            {holdExpiredBody(order ? seatLabelList(order.seats) : [])}
          </Text>
        </ScrollView>
        <View style={styles.footer}>
          <Button label="Pick seats again" onPress={chooseSeatsAgain} accessibilityLabel="Pick seats again" />
        </View>
      </View>
    );
  }

  if (view === "refund") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="We could not book your seats."
            body="Your refund is on its way."
            actionLabel="Back to films"
            onAction={() => router.replace("/(tabs)" as never)}
          />
        </View>
      </View>
    );
  }

  if (view === "timeout") {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="Still confirming."
            body="We will update your tickets when it is done."
            actionLabel="Go to my tickets"
            onAction={() => router.replace("/(tabs)/tickets" as never)}
          />
        </View>
      </View>
    );
  }

  if (view === "error") {
    const mapped = mapApiError(error);
    const emptyType = mapped.kind === "offline" ? "offline" : mapped.kind === "busy" ? "busy" : "error";
    const fatal = mapped.kind === "fatal";
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <View style={styles.centered}>
          <EmptyState
            type={emptyType}
            title="Could not check your payment"
            body={mapped.copy}
            actionLabel={fatal ? "Back to films" : "Retry"}
            onAction={fatal ? () => router.replace("/(tabs)" as never) : startPolling}
          />
        </View>
      </View>
    );
  }

  const status = order?.status ?? "pending_payment";
  const steps = confirmingSteps(status);

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ProgressRing
          size={72}
          strokeWidth={6}
          progress={0.72}
          showValue={false}
          accessibilityLabel="Checking payment status"
        />
        <Text variant="title1" color="textPrimary">Confirming your payment</Text>
        <Text variant="body" color="textSecondary">
          This usually takes a few seconds. You can close the app. Your ticket will appear in My tickets when it is ready.
        </Text>
        <Card>
          <View style={styles.steps}>
            {steps.map((step) => (
              <View key={step.label} style={styles.stepRow}>
                <Icon
                  name={stepIcon(step.state)}
                  size="sm"
                  color={stepColor(step.state)}
                  accessibilityLabel={step.label}
                />
                <Text variant="callout" color={stepTextColor(step.state)} style={{ flex: 1 }}>
                  {step.label}
                </Text>
              </View>
            ))}
          </View>
        </Card>
        {order ? (
          <Text variant="caption" color="textSecondary">
            Order {shortOrderRef(order.orderId)} · {formatMoney(order.totalCents, order.currency)}
          </Text>
        ) : (
          <Skeleton shape="line" width="60%" />
        )}
        {showIncomplete && order && order.status === "pending_payment" ? (
          <Button
            label="I did not finish paying"
            variant="ghost"
            onPress={() =>
              router.replace(
                `/book/${order.showtimeId}/checkout?orderId=${encodeURIComponent(order.orderId)}` as never,
              )
            }
            accessibilityLabel="I did not finish paying"
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function stepIcon(state: ConfirmingStepState) {
  if (state === "done") return "check-circle" as const;
  if (state === "active") return "clock" as const;
  if (state === "error") return "alert" as const;
  return "ticket" as const;
}

function stepColor(state: ConfirmingStepState) {
  if (state === "done") return "statusSuccess" as const;
  if (state === "active") return "textAccent" as const;
  if (state === "error") return "statusError" as const;
  return "textSecondary" as const;
}

function stepTextColor(state: ConfirmingStepState) {
  if (state === "error") return "statusError" as const;
  if (state === "pending") return "textSecondary" as const;
  return "textPrimary" as const;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space["4xl"],
    paddingBottom: tokens.space.xl,
    gap: tokens.space.md,
  },
  resultContent: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space["4xl"],
    gap: tokens.space.md,
  },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: tokens.space.lg },
  footer: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.sm,
    paddingBottom: tokens.space.lg,
  },
  steps: { gap: tokens.space.sm },
  stepRow: { flexDirection: "row", alignItems: "center", gap: tokens.space.sm, minHeight: 44 },
});
