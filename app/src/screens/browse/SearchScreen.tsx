import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";

import type { MovieSummary } from "../../api/types";
import { EmptyState } from "../../components/EmptyState";
import { Input } from "../../components/Input";
import { MovieCard } from "../../components/MovieCard";
import { SystemState } from "../../components/SystemState";
import { Text } from "../../components/Text";
import { useDebouncedValue } from "../../features/movies/debounce";
import { useSearch } from "../../features/movies/hooks";
import { formatRating } from "../../lib/format";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";

const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_ROWS = [1, 2, 3, 4];

export function SearchScreen() {
  const { color } = useTheme();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const search = useSearch(debouncedQuery);

  const results = search.data?.data.results ?? [];
  const isIdle = debouncedQuery.length === 0;
  const isNoResults = !isIdle && !search.isLoading && !search.isError && results.length === 0;

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <View style={styles.header}>
        <Text variant="title1" color="textPrimary">
          Search
        </Text>
        <Input
          kind="search"
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery("")}
          placeholder="Search films"
          accessibilityLabel="Search films"
          autoFocus
        />
      </View>

      {isIdle ? (
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title="Search for a film by title."
            body="Find films currently showing or coming soon."
          />
        </View>
      ) : search.isLoading ? (
        <View style={styles.skeletonList}>
          {SKELETON_ROWS.map((row) => (
            <MovieCard key={row} title="" layout="list" loading />
          ))}
        </View>
      ) : search.isError ? (
        <View style={styles.centered}>
          <SystemState
            error={search.error}
            onRetry={() => {
              void search.refetch();
            }}
            errorTitle="Could not search films"
            busyTitle="Search is busy right now"
          />
        </View>
      ) : isNoResults ? (
        <View style={styles.centered}>
          <EmptyState
            type="empty"
            title={`No films match "${debouncedQuery}"`}
            body="Check the spelling or try a shorter title."
            actionLabel="Clear search"
            onAction={() => setQuery("")}
          />
        </View>
      ) : (
        <View style={styles.resultsWrap}>
          <Text variant="overline" color="textSecondary" style={styles.resultCount}>
            {results.length} {results.length === 1 ? "RESULT" : "RESULTS"}
          </Text>
          <FlashList<MovieSummary>
            data={results}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.listGap} />}
            renderItem={({ item }) => (
              <MovieCard
                layout="list"
                title={item.title}
                posterUrl={item.posterUrl}
                ratingLabel={formatRating(item.rating)}
                ratingValue={Number(formatRating(item.rating))}
                onPress={() => router.push(`/movie/${item.id}`)}
              />
            )}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.sm,
    gap: tokens.space.md,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: tokens.space.lg,
  },
  skeletonList: {
    paddingHorizontal: tokens.space.lg,
    paddingTop: tokens.space.md,
    gap: tokens.space.md,
  },
  resultsWrap: {
    flex: 1,
  },
  resultCount: {
    paddingHorizontal: tokens.space.lg,
    paddingBottom: tokens.space.sm,
  },
  listContent: {
    paddingHorizontal: tokens.space.lg,
    paddingBottom: tokens.space["2xl"],
  },
  listGap: {
    height: tokens.space.md,
  },
});
