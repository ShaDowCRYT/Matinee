import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";

import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { Chip } from "../../components/Chip";
import { Icon } from "../../components/Icon";
import { PosterFade } from "../../components/PosterFade";
import { Skeleton } from "../../components/Skeleton";
import { SystemState } from "../../components/SystemState";
import { Text } from "../../components/Text";
import { TopBar } from "../../components/TopBar";
import { useMovie } from "../../features/movies/hooks";
import { useMovieShowtimes } from "../../features/showtimes/hooks";
import { selectFirstCinemaForDate } from "../../features/showtimes/selectFirstCinema";
import {
  formatDateChip,
  formatMoney,
  formatRating,
  formatRuntime,
  formatTime,
  getInitials,
} from "../../lib/format";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

export type FilmDetailScreenProps = {
  tmdbId: number;
  initialDate?: string;
  initialShowtimeId?: string;
};

export function FilmDetailScreen({
  tmdbId,
  initialDate,
  initialShowtimeId,
}: FilmDetailScreenProps) {
  const { color } = useTheme();
  const movieQuery = useMovie(tmdbId);
  const showtimesQuery = useMovieShowtimes(tmdbId, 7);

  const [expanded, setExpanded] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(initialDate ?? null);
  const [selectedShowtimeId, setSelectedShowtimeId] = useState<string | null>(
    initialShowtimeId ?? null,
  );

  const dates = showtimesQuery.data?.dates.slice(0, 7) ?? [];
  const firstCinema = useMemo(
    () => selectFirstCinemaForDate(dates, selectedDate),
    [dates, selectedDate],
  );
  const activeDate = firstCinema?.date ?? selectedDate ?? dates[0]?.date ?? null;

  if (movieQuery.isLoading) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <Skeleton shape="block" width="100%" height={280} />
        <View style={styles.loadingBody}>
          <Skeleton shape="line" width="40%" />
          <Skeleton shape="line" width="80%" height={28} />
          <Skeleton shape="line" width="100%" />
          <Skeleton shape="line" width="90%" />
        </View>
      </View>
    );
  }

  if (movieQuery.isError || !movieQuery.data) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Film" showBack onBack={() => router.back()} />
        <View style={styles.centered}>
          <SystemState
            error={movieQuery.error}
            onRetry={() => {
              void movieQuery.refetch();
            }}
            busyTitle="Film details are busy right now"
            errorBody="We could not load this film. Check your connection and try again."
            fatalAction={{ label: "Go back", onPress: () => router.back() }}
          />
        </View>
      </View>
    );
  }

  const movie = movieQuery.data.data;
  const runtime = formatRuntime(movie.runtimeMinutes);
  const metaParts = [
    runtime,
    movie.genres.slice(0, 2).join(", ") || null,
    movie.certification ?? null,
  ].filter((part): part is string => Boolean(part));

  const handleChooseSeats = () => {
    if (!selectedShowtimeId) return;
    router.push(`/book/${selectedShowtimeId}`);
  };

  const handleAllShowtimes = () => {
    const params = new URLSearchParams();
    if (activeDate) params.set("date", activeDate);
    if (selectedShowtimeId) params.set("showtimeId", selectedShowtimeId);
    const query = params.toString();
    router.push(`/movie/${tmdbId}/showtimes${query ? `?${query}` : ""}`);
  };

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.backdrop, { backgroundColor: color.surfaceRaised }]}>
          {movie.backdropUrl ?? movie.posterUrl ? (
            <Image
              source={{ uri: movie.backdropUrl ?? movie.posterUrl ?? undefined }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              accessibilityLabel={`${movie.title} backdrop`}
            />
          ) : (
            <View style={styles.noBackdrop}>
              <Icon name="film" size="lg" color="textSecondary" />
            </View>
          )}
          <PosterFade height={120} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            style={[styles.backButton, { backgroundColor: color.overlayScrim }]}
          >
            <Icon name="chevron-left" size="md" color="textPrimary" />
          </Pressable>
        </View>

        <View style={styles.body}>
          <View style={styles.metaRow}>
            <Badge
              type="rating"
              label={formatRating(movie.rating)}
              accessibilityLabel={`Rating ${formatRating(movie.rating)}`}
            />
            {metaParts.length > 0 ? (
              <Text variant="caption" color="textSecondary" numberOfLines={1} style={styles.metaText}>
                {metaParts.join(" · ")}
              </Text>
            ) : null}
          </View>

          <Text variant="display" color="textPrimary">
            {movie.title}
          </Text>

          {movie.overview ? (
            <View style={styles.overviewWrap}>
              <Text
                variant="body"
                color="textSecondary"
                numberOfLines={expanded ? undefined : 3}
              >
                {movie.overview}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={expanded ? "Show less" : "Show more"}
                onPress={() => setExpanded((prev) => !prev)}
                style={styles.moreButton}
              >
                <Text variant="caption" color="textAccent">
                  {expanded ? "Less" : "More"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.showtimesSection}>
            {showtimesQuery.isLoading ? (
              <View style={styles.skeletonChips}>
                <Skeleton shape="block" width={56} height={56} />
                <Skeleton shape="block" width={56} height={56} />
                <Skeleton shape="block" width={56} height={56} />
              </View>
            ) : showtimesQuery.isError ? (
              <SystemState
                error={showtimesQuery.error}
                onRetry={() => {
                  void showtimesQuery.refetch();
                }}
                errorTitle="Could not load showtimes"
                busyTitle="Showtimes are busy right now"
              />
            ) : dates.length === 0 ? (
              <Text variant="body" color="textSecondary">
                No showtimes this week. Check back soon.
              </Text>
            ) : (
              <>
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

                {firstCinema ? (
                  <View style={styles.cinemaBlock}>
                    <Text variant="overline" color="textSecondary">
                      {firstCinema.cinemaGroup.cinema.name.toUpperCase()} ·{" "}
                      {firstCinema.cinemaGroup.cinema.area.toUpperCase()}
                    </Text>
                    <View style={styles.timeRow}>
                      {firstCinema.cinemaGroup.showtimes.map((showtime) => {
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
                  </View>
                ) : null}

                <View style={styles.allCinemasWrap}>
                  <Button
                    label="All cinemas and times"
                    variant="ghost"
                    size="small"
                    onPress={handleAllShowtimes}
                    accessibilityLabel="View all cinemas and showtimes"
                  />
                </View>
              </>
            )}
          </View>

          {movie.cast.length > 0 ? (
            <View style={styles.castSection}>
              <Text variant="headline" color="textPrimary">
                Cast
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.castRow}
              >
                {movie.cast.map((member, index) => (
                  <View key={`${member.name}-${index}`} style={styles.castItem}>
                    {member.profileUrl ? (
                      <Image
                        source={{ uri: member.profileUrl }}
                        style={[styles.castAvatar, { backgroundColor: color.surfaceRaised }]}
                        contentFit="cover"
                        accessibilityLabel={member.name}
                      />
                    ) : (
                      <View
                        style={[styles.castAvatar, styles.castFallback, { backgroundColor: color.surfaceRaised }]}
                      >
                        <Text variant="caption" color="textSecondary">
                          {getInitials(member.name)}
                        </Text>
                      </View>
                    )}
                    <Text
                      variant="caption"
                      color="textPrimary"
                      numberOfLines={2}
                      align="center"
                    >
                      {member.name}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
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
  scrollContent: {
    paddingBottom: tokens.space["2xl"],
  },
  loadingBody: {
    padding: tokens.space.lg,
    gap: tokens.space.sm,
  },
  backdrop: {
    height: 280,
    overflow: "hidden",
  },
  noBackdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  backButton: {
    position: "absolute",
    top: tokens.space.md,
    left: tokens.space.md,
    width: 44,
    height: 44,
    borderRadius: tokens.radius.full,
    justifyContent: "center",
    alignItems: "center",
  },
  body: {
    paddingHorizontal: tokens.space.lg,
    gap: tokens.space.md,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  metaText: {
    flex: 1,
  },
  overviewWrap: {
    gap: tokens.space.xxs,
  },
  moreButton: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
  },
  showtimesSection: {
    gap: tokens.space.md,
  },
  skeletonChips: {
    flexDirection: "row",
    gap: tokens.space.xs,
  },
  chipRow: {
    gap: tokens.space.xs,
  },
  cinemaBlock: {
    gap: tokens.space.sm,
  },
  timeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tokens.space.xs,
  },
  allCinemasWrap: {
    alignSelf: "flex-start",
  },
  castSection: {
    gap: tokens.space.sm,
    marginTop: tokens.space.xs,
  },
  castRow: {
    gap: tokens.space.md,
  },
  castItem: {
    width: 68,
    alignItems: "center",
    gap: tokens.space.xs,
  },
  castAvatar: {
    width: 56,
    height: 56,
    borderRadius: tokens.radius.full,
  },
  castFallback: {
    justifyContent: "center",
    alignItems: "center",
  },
  stickyFooter: {
    paddingHorizontal: tokens.space.lg,
    paddingVertical: tokens.space.sm,
    borderTopWidth: 1,
  },
});
