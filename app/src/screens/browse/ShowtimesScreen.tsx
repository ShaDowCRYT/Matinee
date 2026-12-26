import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { mapApiError } from "../../api/errors";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Chip } from "../../components/Chip";
import { EmptyState } from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import { Text } from "../../components/Text";
import { TopBar } from "../../components/TopBar";
import { useMovieShowtimes } from "../../features/showtimes/hooks";
import { formatDateChip, formatMoney, formatTime } from "../../lib/format";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

export type ShowtimesScreenProps = {
  tmdbId: number;
  initialDate?: string;
  initialShowtimeId?: string;
};

export function ShowtimesScreen({
  tmdbId,
  initialDate,
  initialShowtimeId,
}: ShowtimesScreenProps) {
  const { color } = useTheme();
  const showtimesQuery = useMovieShowtimes(tmdbId, 7);
  const [selectedDate, setSelectedDate] = useState<string | null>(initialDate ?? null);
  const [selectedShowtimeId, setSelectedShowtimeId] = useState<string | null>(
    initialShowtimeId ?? null,
  );

  const dates = showtimesQuery.data?.dates.slice(0, 7) ?? [];
  const activeGroup =
    (selectedDate ? dates.find((entry) => entry.date === selectedDate) : undefined) ??
    dates[0] ??
    null;
  const activeDate = activeGroup?.date ?? selectedDate ?? null;

  const handleChooseSeats = () => {
    if (!selectedShowtimeId) return;
    router.push(`/book/${selectedShowtimeId}`);
  };

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="Showtimes" onBack={() => router.back()} />

      {showtimesQuery.isLoading ? (
        <View style={styles.loadingWrap}>
          <Skeleton shape="line" width="50%" />
          <View style={styles.skeletonChips}>
            <Skeleton shape="block" width={56} height={56} />
            <Skeleton shape="block" width={56} height={56} />
            <Skeleton shape="block" width={56} height={56} />
          </View>
          <Skeleton shape="block" width="100%" height={120} />
          <Skeleton shape="block" width="100%" height={120} />
        </View>
      ) : showtimesQuery.isError || !showtimesQuery.data ? (
        (() => {
          const mapped = mapApiError(showtimesQuery.error);
          const emptyType =
            mapped.kind === "offline" ? "offline" : mapped.kind === "busy" ? "busy" : "error";
          return (
            <View style={styles.centered}>
              <EmptyState
                type={emptyType}
                title="Could not load showtimes"
                body={mapped.copy}
                actionLabel="Retry"
                onAction={() => {
                  void showtimesQuery.refetch();
                }}
              />
            </View>
          );
        })()
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <Text variant="caption" color="textSecondary" style={styles.filmTitle}>
              {showtimesQuery.data.movie.title}
            </Text>

            {dates.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {dates.map((entry) => {
                  const chip = formatDateChip(entry.date);
                  return (
                    <Chip
                      key={entry.date}
                      kind="date"
                      label={chip.day}
                      sublabel={chip.dateNumber}
                      selected={entry.date === activeDate}
                      onPress={() => {
                        setSelectedDate(entry.date);
                        setSelectedShowtimeId(null);
                      }}
                      accessibilityLabel={`${chip.day} ${chip.dateNumber}`}
                    />
                  );
                })}
              </ScrollView>
            ) : null}

            {!activeGroup || activeGroup.cinemas.length === 0 ? (
              <View style={styles.emptyDay}>
                <EmptyState
                  type="empty"
                  title="No showtimes on this day. Try another date."
                  body="Pick another date above to see available screenings."
                />
              </View>
            ) : (
              <View style={styles.cinemaList}>
                {activeGroup.cinemas.map((group) => {
                  const allCancelled =
                    group.showtimes.length > 0 &&
                    group.showtimes.every((s) => s.status === "cancelled");
                  const firstScreen = group.showtimes[0]?.screen ?? "";
                  return (
                    <Card key={group.cinema.id} variant="plain">
                      <View style={styles.cardBody}>
                        <Text variant="headline" color="textPrimary">
                          {group.cinema.name}
                        </Text>
                        <Text variant="caption" color="textSecondary">
                          {firstScreen
                            ? `${group.cinema.area} · ${firstScreen}`
                            : group.cinema.area}
                        </Text>
                        {allCancelled ? (
                          <Text variant="caption" color="statusError">
                            Cancelled today
                          </Text>
                        ) : (
                          <View style={styles.timeRow}>
                            {group.showtimes.map((showtime) => {
                              const isCancelled = showtime.status === "cancelled";
                              return (
                                <Chip
                                  key={showtime.id}
                                  kind="time"
                                  label={formatTime(showtime.startsAt)}
                                  sublabel={
                                    isCancelled
                                      ? "Cancelled"
                                      : formatMoney(showtime.priceCents, showtime.currency)
                                  }
                                  selected={showtime.id === selectedShowtimeId && !isCancelled}
                                  disabled={isCancelled}
                                  onPress={() => setSelectedShowtimeId(showtime.id)}
                                  accessibilityLabel={
                                    isCancelled
                                      ? `${formatTime(showtime.startsAt)}, cancelled`
                                      : `${formatTime(showtime.startsAt)}, ${formatMoney(showtime.priceCents, showtime.currency)}`
                                  }
                                />
                              );
                            })}
                          </View>
                        )}
                      </View>
                    </Card>
                  );
                })}
              </View>
            )}
          </ScrollView>

          <View style={[styles.stickyFooter, { backgroundColor: color.bg, borderTopColor: color.borderSubtle }]}>
            <Button
              label="Choose seats"
              variant="primary"
              disabled={!selectedShowtimeId}
              onPress={handleChooseSeats}
              accessibilityLabel="Choose seats for selected showtime"
            />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: tokens.space.lg,
  },
  loadingWrap: {
    paddingHorizontal: tokens.space.lg,
    gap: tokens.space.md,
  },
  skeletonChips: {
    flexDirection: "row",
    gap: tokens.space.xs,
  },
  scrollContent: {
    paddingHorizontal: tokens.space.lg,
    paddingBottom: tokens.space["2xl"],
    gap: tokens.space.md,
  },
  filmTitle: {
    marginTop: tokens.space.xxs,
  },
  chipRow: {
    gap: tokens.space.xs,
  },
  emptyDay: {
    paddingVertical: tokens.space.xl,
  },
  cinemaList: {
    gap: tokens.space.md,
  },
  cardBody: {
    gap: tokens.space.xs,
  },
  timeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tokens.space.xs,
    marginTop: tokens.space.xs,
  },
  stickyFooter: {
    paddingHorizontal: tokens.space.lg,
    paddingVertical: tokens.space.sm,
    borderTopWidth: 1,
  },
});
