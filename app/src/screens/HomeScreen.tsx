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
import { useTheme } from "../theme/useTheme";

export function HomeScreen() {
  const theme = useTheme();
  const { data, error, isPending, isRefetching, refetch } = useHealth();

  const refresh = () => {
    void refetch();
  };

  return (
    <Screen refreshing={isRefetching && !isPending} onRefresh={refresh}>
      <View>
        <Text variant="title">Matinee</Text>
        <Text variant="body" color={theme.colors.textMuted} style={{ marginTop: theme.spacing.xs }}>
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
    </Screen>
  );
}

function HealthSkeleton() {
  const theme = useTheme();
  return (
    <Card>
      <Skeleton width="40%" height={theme.typeScale.heading.lineHeight} />
      <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.sm }}>
        <Skeleton height={theme.typeScale.label.lineHeight} />
        <Skeleton height={theme.typeScale.label.lineHeight} />
      </View>
      <View style={{ marginTop: theme.spacing.lg }}>
        <Skeleton height={theme.sizes.touchTargetMin} radius={theme.radii.md} />
      </View>
    </Card>
  );
}

function HealthCard({ data, onRefresh }: { data: HealthResponse; onRefresh: () => void }) {
  const theme = useTheme();
  return (
    <Card>
      <Text variant="heading">Ready</Text>
      <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.sm }}>
        <StatusRow label="Database" value={data.database} />
        <StatusRow label="Redis" value={data.redis} />
      </View>
      <Button
        label="Refresh"
        variant="secondary"
        onPress={onRefresh}
        accessibilityLabel="Refresh server status"
        style={{ marginTop: theme.spacing.lg }}
      />
    </Card>
  );
}

function StatusRow({ label, value }: { label: string; value: HealthResponse["database"] }) {
  const theme = useTheme();
  const isOk = value === "ok";
  return (
    <View style={styles.row}>
      <Text variant="label">{label}</Text>
      <Text variant="label" color={isOk ? theme.colors.success : theme.colors.error}>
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
