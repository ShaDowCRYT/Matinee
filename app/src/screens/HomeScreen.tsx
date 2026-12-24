import React from "react";
import { StyleSheet, View } from "react-native";

import { ApiError, HealthResponse } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Screen } from "../components/Screen";
import { Skeleton } from "../components/Skeleton";
import { StateView } from "../components/StateView";
import { Text } from "../components/Text";
import { useHealth } from "../features/health/useHealth";
import { router } from "expo-router";
import { tokens } from "../theme/tokens";

export function HomeScreen() {
  const { data, error, isPending, isRefetching, refetch } = useHealth();

  const refresh = () => {
    void refetch();
  };

  return (
    <Screen refreshing={isRefetching && !isPending} onRefresh={refresh}>
      <View>
        <Text variant="display">Matinee</Text>
        <Text variant="body" color="textSecondary" style={{ marginTop: tokens.space.xs }}>
          Server status
        </Text>
      </View>

      {isPending ? <HealthSkeleton /> : null}

      {!isPending && error ? (
        <StateView errorMessage={friendlyErrorMessage(error)} onRetry={refresh} />
      ) : null}

      {!isPending && !error && !data ? (
        <StateView emptyMessage="No server status yet. Pull down to refresh." />
      ) : null}

      {!isPending && !error && data ? <HealthCard data={data} onRefresh={refresh} /> : null}

      {__DEV__ ? (
        <Button
          label="Component gallery"
          variant="ghost"
          onPress={() => router.push("/dev/gallery")}
          accessibilityLabel="Open component gallery"
        />
      ) : null}
    </Screen>
  );
}

function HealthSkeleton() {
  return (
    <Card>
      <Skeleton width="40%" height={tokens.type.title2.lineHeight} />
      <View style={{ marginTop: tokens.space.md, gap: tokens.space.sm }}>
        <Skeleton height={tokens.type.callout.lineHeight} />
        <Skeleton height={tokens.type.callout.lineHeight} />
      </View>
      <View style={{ marginTop: tokens.space.lg }}>
        <Skeleton height={48} radius={tokens.radius.md} />
      </View>
    </Card>
  );
}

function HealthCard({ data, onRefresh }: { data: HealthResponse; onRefresh: () => void }) {
  return (
    <Card>
      <Text variant="title2">Ready</Text>
      <View style={{ marginTop: tokens.space.md, gap: tokens.space.sm }}>
        <StatusRow label="Database" value={data.database} />
        <StatusRow label="Redis" value={data.redis} />
      </View>
      <Button
        label="Refresh"
        variant="secondary"
        onPress={onRefresh}
        accessibilityLabel="Refresh server status"
        style={{ marginTop: tokens.space.lg }}
      />
    </Card>
  );
}

function StatusRow({ label, value }: { label: string; value: HealthResponse["database"] }) {
  const isOk = value === "ok";
  return (
    <View style={styles.row}>
      <Text variant="callout">{label}</Text>
      <Text variant="callout" color={isOk ? "statusSuccess" : "statusError"}>
        {isOk ? "OK" : "Unavailable"}
      </Text>
    </View>
  );
}

function friendlyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === "unreachable") {
      return "Can't reach the server. Check your connection and try again.";
    }
    if (error.kind === "timeout") {
      return "The server took too long to answer. Try again.";
    }
    if (error.kind === "service_unavailable") {
      return formatServiceUnavailable(error.details);
    }
  }
  return "Something went wrong. Try again.";
}

function formatServiceUnavailable(details?: HealthResponse): string {
  if (!details) {
    return "The server is up but a service is down.";
  }
  const unavailable: string[] = [];
  if (details.database !== "ok") unavailable.push("Database: unavailable");
  if (details.redis !== "ok") unavailable.push("Redis: unavailable");
  const services = unavailable.length > 0 ? unavailable.join(", ") : "A service is unavailable";
  return `${services}. The server is up but a service is down.`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
});
