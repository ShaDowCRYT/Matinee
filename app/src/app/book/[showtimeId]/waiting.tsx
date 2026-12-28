import React, { useCallback, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";

import { mapApiError } from "../../../api/errors";
import { Button } from "../../../components/Button";
import { Card } from "../../../components/Card";
import { EmptyState } from "../../../components/EmptyState";
import { Skeleton } from "../../../components/Skeleton";
import { Text } from "../../../components/Text";
import { TopBar } from "../../../components/TopBar";
import { enterWaitingRoom, fetchSeatMap, getWaitingRoomStatus, leaveWaitingRoom } from "../../../features/booking/api";
import { formatEstimatedWait, waitingRoomProgress } from "../../../features/booking/logic";
import { createPollController } from "../../../features/booking/polling";
import { formatDateChip, formatTime } from "../../../lib/format";
import { haptic } from "../../../lib/haptics";
import { useReducedMotion } from "../../../lib/useReducedMotion";
import { tokens } from "../../../theme/tokens";
import { useTheme } from "../../../theme/useTheme";
import type { SeatMapResult, WaitingRoomView } from "../../../api/types";

export default function WaitingRoomRoute() {
  const { color } = useTheme();
  const reduceMotion = useReducedMotion();
  const { showtimeId } = useLocalSearchParams<{ showtimeId: string }>();
  const [seatMap, setSeatMap] = useState<SeatMapResult | null>(null);
  const [status, setStatus] = useState<WaitingRoomView | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [initialPosition, setInitialPosition] = useState<number | null>(null);
  const initialPositionRef = useRef<number | null>(null);
  const statusRef = useRef<WaitingRoomView | null>(null);

  const loadSeatMap = useCallback(async () => {
    if (!showtimeId) return;
    try {
      const data = await fetchSeatMap(showtimeId);
      setSeatMap(data);
    } catch {
      // seat map info is decorative for this screen; keep polling status
    }
  }, [showtimeId]);

  const applyStatus = useCallback((next: WaitingRoomView) => {
    statusRef.current = next;
    setStatus(next);
    setLastUpdatedAt(Date.now());
    if (next.status === "queued") {
      const current = initialPositionRef.current;
      const nextInitial = current === null ? next.position : Math.max(current, next.position);
      initialPositionRef.current = nextInitial;
      setInitialPosition(nextInitial);
    }
  }, []);

  const pollOnce = useCallback(async () => {
    if (!showtimeId) return;
    try {
      const next = await getWaitingRoomStatus(showtimeId);
      setError(null);
      const prev = statusRef.current;
      applyStatus(next);
      if (next.status === "admitted" && prev?.status !== "admitted") {
        void haptic("success", reduceMotion);
        router.replace(`/book/${showtimeId}/seats` as never);
      }
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [showtimeId, applyStatus, reduceMotion]);

  useFocusEffect(
    useCallback(() => {
      void loadSeatMap();
      if (!showtimeId) return;
      let active = true;
      const clock = setInterval(() => setNowMs(Date.now()), 1000);
      const controller = createPollController({
        tick: () => { if (active) void pollOnce(); },
        getIntervalMs: () => {
          const s = statusRef.current;
          return s && s.status === "queued" ? s.pollAfterSeconds * 1000 : 3000;
        },
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (id) => clearTimeout(id),
      });
      void pollOnce();
      controller.start();

      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") controller.resume();
        else controller.pause();
      });

      return () => {
        active = false;
        clearInterval(clock);
        sub.remove();
        controller.stop();
      };
    }, [showtimeId, pollOnce, loadSeatMap]),
  );

  const onLeave = async () => {
    if (!showtimeId || busyAction) return;
    setBusyAction(true);
    try {
      await leaveWaitingRoom(showtimeId);
    } catch {
      // best effort; still leave screen
    } finally {
      setBusyAction(false);
      router.back();
    }
  };

  const onJoinAgain = async () => {
    if (!showtimeId) return;
    setBusyAction(true);
    setError(null);
    try {
      const next = await enterWaitingRoom(showtimeId);
      initialPositionRef.current = null;
      setInitialPosition(null);
      applyStatus(next);
      if (next.status === "admitted") {
        void haptic("success", reduceMotion);
        router.replace(`/book/${showtimeId}/seats` as never);
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusyAction(false);
    }
  };

  const mapped = error ? mapApiError(error) : null;
  const busy = mapped?.kind === "busy";

  if (loading && !status) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Waiting room" onBack={() => router.back()} />
        <View style={styles.content}><Skeleton shape="block" width="100%" height={120} /><Skeleton shape="line" width="60%" /></View>
      </View>
    );
  }

  if (error && !status) {
    return (
      <View style={[styles.screen, { backgroundColor: color.bg }]}>
        <TopBar title="Waiting room" onBack={() => router.back()} />
        <View style={styles.centered}>
          <EmptyState
            type={busy ? "busy" : "error"}
            title={busy ? "Busy right now" : "Could not load waiting room"}
            body={mapped?.copy ?? "Something went wrong."}
            actionLabel="Retry"
            onAction={() => { setError(null); setLoading(true); void pollOnce(); }}
          />
        </View>
      </View>
    );
  }

  const movie = seatMap?.showtime.movie;
  const cinema = seatMap?.showtime.cinema;
  const startsAt = seatMap?.showtime.startsAt;
  const dateChip = startsAt ? formatDateChip(startsAt) : null;
  const dateLabel = dateChip ? (dateChip.isToday ? "Today" : `${dateChip.day} ${dateChip.dateNumber}`) : "";
  const timeLabel = startsAt ? formatTime(startsAt) : "";
  const queued = status?.status === "queued" ? status : null;
  const notInQueue = status?.status === "not_in_queue";
  const updatedSecondsAgo = lastUpdatedAt ? Math.max(0, Math.floor((nowMs - lastUpdatedAt) / 1000)) : 0;
  const progress = queued ? waitingRoomProgress({ initialPosition, position: queued.position }) : 0;

  return (
    <View style={[styles.screen, { backgroundColor: color.bg }]}>
      <TopBar title="Waiting room" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.filmRow}>
          {movie?.posterUrl ? (
            <Image source={{ uri: movie.posterUrl }} style={[styles.poster, { backgroundColor: color.surfaceRaised }]} contentFit="cover" accessibilityLabel={`${movie.title} poster`} />
          ) : (
            <View style={[styles.poster, { backgroundColor: color.surfaceRaised }]} />
          )}
          <View style={styles.filmMeta}>
            <Text variant="headline" color="textPrimary" numberOfLines={2}>{movie?.title ?? "Showtime"}</Text>
            <Text variant="caption" color="textSecondary">
              {[dateLabel, timeLabel, cinema?.name].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </View>

        {notInQueue ? (
          <Card>
            <View style={{ gap: tokens.space.sm }}>
              <Text variant="title2" color="textPrimary">You lost your place</Text>
              <Text variant="body" color="textSecondary">You are no longer in line for this showing.</Text>
              <Button label="Join the line again" onPress={() => void onJoinAgain()} loading={busyAction} accessibilityLabel="Join the line again" />
            </View>
          </Card>
        ) : queued ? (
          <>
            <Text variant="overline" color="textAccent">YOUR PLACE IN LINE</Text>
            <Text variant="position" color="textPrimary" accessibilityLabel={`Position ${queued.position}`}>{queued.position}</Text>
            <Text variant="title2" color="textPrimary">Lots of people want this showing.</Text>
            <Text variant="body" color="textSecondary">{formatEstimatedWait(queued.estimatedWaitSeconds)} We will take you to the seat map as soon as it is your turn.</Text>

            <View style={styles.progressWrap}>
              <View style={[styles.progressTrack, { backgroundColor: color.surfaceRaised }]}>
                <View style={[styles.progressFill, { backgroundColor: color.accentDefault, width: `${Math.round(progress * 100)}%` }]} />
              </View>
              <View style={styles.progressCaptionRow}>
                <Text variant="caption" color="textSecondary">Checking every few seconds</Text>
                <Text variant="caption" color="textSecondary">Updated {updatedSecondsAgo} s ago</Text>
              </View>
            </View>
          </>
        ) : (
          <Card>
            <Text variant="body" color="textSecondary">Checking your place in line...</Text>
          </Card>
        )}

        {busy && status ? (
          <EmptyState type="busy" title="Busy right now" body={mapped?.copy ?? "Try again in a moment."} actionLabel="Retry" onAction={() => { setError(null); void pollOnce(); }} />
        ) : null}

        <Card>
          <View style={{ gap: tokens.space.xxs }}>
            <Text variant="callout" color="textPrimary">Keep this screen open</Text>
            <Text variant="caption" color="textSecondary">If you leave, you lose your place and join the back of the line.</Text>
          </View>
        </Card>

        <View style={styles.leaveWrap}>
          <Button label="Leave the line" variant="ghost" onPress={() => void onLeave()} loading={busyAction} accessibilityLabel="Leave the line" />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.md, paddingBottom: tokens.space.xl, gap: tokens.space.md },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: tokens.space.lg },
  filmRow: { flexDirection: "row", gap: tokens.space.sm, alignItems: "center" },
  poster: { width: 48, height: 72, borderRadius: tokens.radius.sm },
  filmMeta: { flex: 1, gap: tokens.space.xxs },
  progressWrap: { gap: tokens.space.xs },
  progressTrack: { height: 8, borderRadius: tokens.radius.full, overflow: "hidden" },
  progressFill: { height: 8, borderRadius: tokens.radius.full },
  progressCaptionRow: { flexDirection: "row", justifyContent: "space-between", gap: tokens.space.sm },
  leaveWrap: { marginTop: tokens.space.sm, alignItems: "flex-start" },
});
