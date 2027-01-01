import React from "react";
import { StyleSheet, View } from "react-native";

import type { HealthResponse } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Screen } from "../components/Screen";
import { Skeleton } from "../components/Skeleton";
import { SystemState } from "../components/SystemState";
import { Text } from "../components/Text";
import { useHealth } from "../features/health/useHealth";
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
        <SystemState
          error={error}
          onRetry={refresh}
          errorTitle="Could not load server status"
          busyTitle="Server status is busy right now"
        />
      ) : null}

      {!isPending && !error && !data ? (
        <Text variant="body" color="textSecondary">
          No server status yet. Pull down to refresh.
        </Text>
      ) : null}

      {!isPending && !error && data ? <HealthCard data={data} onRefresh={refresh} /> : null}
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

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
});
