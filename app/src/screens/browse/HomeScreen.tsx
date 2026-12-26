import React, { useCallback, useEffect } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { router } from "expo-router";

import { mapApiError } from "../../api/errors";
import type { MovieSummary } from "../../api/types";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { MovieCard } from "../../components/MovieCard";
import { PosterFade } from "../../components/PosterFade";
import { Skeleton } from "../../components/Skeleton";
import { Text } from "../../components/Text";
import { useToast } from "../../components/Toast";
import { claimStaleToastSlot, useNowPlaying, useUpcoming } from "../../features/movies/hooks";
import { formatRating } from "../../lib/format";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

const SKELETON_ITEMS = [1, 2, 3, 4];

function openMovie(tmdbId: number) {
  router.push(`/movie/${tmdbId}`);
}

export function HomeScreen() {
  const { color } = useTheme();
  const toast = useToast();
  const nowPlaying = useNowPlaying();
  const upcoming = useUpcoming();

  const isStale = Boolean(nowPlaying.data?.stale || upcoming.data?.stale);
  const hero = nowPlaying.data?.data.results[0] ?? null;
  const nowPlayingList = nowPlaying.data?.data.results ?? [];
  const upcomingList = upcoming.data?.data.results ?? [];

  const handleRefresh = useCallback(async () => {
    await Promise.all([nowPlaying.refetch(), upcoming.refetch()]);
  }, [nowPlaying, upcoming]);

  useEffect(() => {
    if (isStale && claimStaleToastSlot()) {
      toast.show({
        type: "info",
        message: "Showing saved listings. Times may have changed.",
        action: {
          label: "Refresh",
          onPress: () => {
            void handleRefresh();
          },
        },
      });
    }
  }, [isStale, toast, handleRefresh]);

  const isLoading = nowPlaying.isLoading && upcoming.isLoading;
  const hasError = nowPlaying.isError && upcoming.isError && !hero;

  if (hasError) {
    const mapped = mapApiError(nowPlaying.error ?? upcoming.error);
    const emptyType =
      mapped.kind === "offline" ? "offline" : mapped.kind === "busy" ? "busy" : "error";
    return (
      <View style={[styles.centered, { backgroundColor: color.bg }]}>
        <EmptyState
          type={emptyType}
          title={
            emptyType === "offline"
              ? "You're offline"
              : emptyType === "busy"
                ? "Listings are busy right now"
                : "Could not load films"
          }
          body={mapped.copy}
          actionLabel="Retry"
          onAction={() => {
            void handleRefresh();
          }}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: color.bg }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={nowPlaying.isRefetching || upcoming.isRefetching}
          onRefresh={() => {
            void handleRefresh();
          }}
          tintColor={color.accentDefault}
        />
      }
    >
      {isLoading ? (
        <Skeleton shape="block" width="100%" height={340} />
      ) : hero ? (
        <View style={[styles.hero, { backgroundColor: color.surfaceRaised }]}>
          {hero.backdropUrl ?? hero.posterUrl ? (
            <Image
              source={{ uri: hero.backdropUrl ?? hero.posterUrl ?? undefined }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              accessibilityLabel={`${hero.title} featured backdrop`}
            />
          ) : null}
          <PosterFade height={160} />
          {isStale ? (
            <View style={styles.staleBadge}>
              <Badge type="stale" label="Saved info" />
            </View>
          ) : null}
          <View style={styles.heroOverlay}>
            <Text variant="overline" color="textAccent">
              FEATURED · NOW SHOWING
            </Text>
            <Text variant="display" color="textPrimary" numberOfLines={2}>
              {hero.title}
            </Text>
            <Text variant="caption" color="textSecondary" numberOfLines={1}>
              {hero.genres.slice(0, 2).join(", ") || formatRating(hero.rating)}
            </Text>
            <View style={styles.heroButtonWrap}>
              <Button
                label="Get tickets"
                variant="primary"
                size="small"
                onPress={() => openMovie(hero.id)}
                accessibilityLabel={`Get tickets for ${hero.title}`}
              />
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text variant="headline" color="textPrimary" style={styles.sectionTitle}>
          Now playing
        </Text>
        {nowPlaying.isLoading ? (
          <View style={styles.skeletonRail}>
            {SKELETON_ITEMS.map((item) => (
              <MovieCard key={item} title="" layout="rail" loading />
            ))}
          </View>
        ) : (
          <FlashList<MovieSummary>
            data={nowPlayingList}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.railContent}
            ItemSeparatorComponent={() => <View style={styles.railGap} />}
            renderItem={({ item }) => (
              <MovieCard
                layout="rail"
                title={item.title}
                posterUrl={item.posterUrl}
                ratingLabel={formatRating(item.rating)}
                ratingValue={Number(formatRating(item.rating))}
                onPress={() => openMovie(item.id)}
              />
            )}
          />
        )}
      </View>

      {upcoming.isLoading || upcomingList.length > 0 ? (
        <View style={styles.section}>
          <Text variant="headline" color="textPrimary" style={styles.sectionTitle}>
            Coming soon
          </Text>
          {upcoming.isLoading ? (
            <View style={styles.skeletonRail}>
              {SKELETON_ITEMS.map((item) => (
                <MovieCard key={item} title="" layout="rail" loading />
              ))}
            </View>
          ) : (
            <FlashList<MovieSummary>
              data={upcomingList}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={styles.railContent}
              ItemSeparatorComponent={() => <View style={styles.railGap} />}
              renderItem={({ item }) => (
                <MovieCard
                  layout="rail"
                  title={item.title}
                  posterUrl={item.posterUrl}
                  ratingLabel={formatRating(item.rating)}
                  ratingValue={Number(formatRating(item.rating))}
                  onPress={() => openMovie(item.id)}
                />
              )}
            />
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingBottom: tokens.space["2xl"],
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: tokens.space.lg,
  },
  hero: {
    height: 340,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  staleBadge: {
    position: "absolute",
    top: tokens.space.md,
    left: tokens.space.md,
  },
  heroOverlay: {
    paddingHorizontal: tokens.space.lg,
    paddingBottom: tokens.space.lg,
    gap: tokens.space.xs,
  },
  heroButtonWrap: {
    alignSelf: "flex-start",
    marginTop: tokens.space.xs,
  },
  section: {
    marginTop: tokens.space.lg,
    gap: tokens.space.sm,
  },
  sectionTitle: {
    paddingHorizontal: tokens.space.lg,
  },
  railContent: {
    paddingHorizontal: tokens.space.lg,
  },
  railGap: {
    width: tokens.space.sm,
  },
  skeletonRail: {
    flexDirection: "row",
    gap: tokens.space.sm,
    paddingHorizontal: tokens.space.lg,
  },
});
