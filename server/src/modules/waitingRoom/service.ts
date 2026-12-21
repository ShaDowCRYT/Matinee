import { getErrorMessage, HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { WaitingRoomRepository, WaitingRoomView } from "./types.js";
import type { WaitingRoomStore } from "./store.js";

export interface WaitingRoomServiceOptions {
  repository: WaitingRoomRepository;
  store: WaitingRoomStore;
  admitPerSecond: number;
  now?: () => Date;
}

export function createWaitingRoomService(options: WaitingRoomServiceOptions) {
  const now = options.now ?? (() => new Date());

  async function assertShowtime(showtimeId: string): Promise<void> {
    const showtime = await options.repository.findShowtime(showtimeId);
    if (showtime === undefined) {
      throw new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND");
    }
    if (showtime.status !== "scheduled") {
      throw new HttpError(409, "Showtime is cancelled", "SHOWTIME_CANCELLED");
    }
    if (showtime.startsAt.getTime() <= now().getTime()) {
      throw new HttpError(409, "Showtime has started", "SHOWTIME_CLOSED");
    }
  }

  function toView(result: Awaited<ReturnType<WaitingRoomStore["status"]>>): WaitingRoomView {
    if (result.status === "admitted") {
      return { status: "admitted", admittedUntil: new Date(result.admittedUntilMs).toISOString() };
    }
    if (result.status === "queued") {
      return {
        status: "queued",
        position: result.position,
        estimatedWaitSeconds: Math.ceil(result.position / options.admitPerSecond),
        pollAfterSeconds: options.store.pollAfterSeconds,
      };
    }
    return { status: "not_in_queue" };
  }

  function unavailable(error: unknown): never {
    logger.warn("waiting room unavailable", { error: getErrorMessage(error) });
    throw new HttpError(503, "Waiting room is temporarily unavailable", "WAITING_ROOM_UNAVAILABLE");
  }

  return {
    async enter(input: { userId: string; showtimeId: string }): Promise<WaitingRoomView> {
      await assertShowtime(input.showtimeId);
      try {
        return toView(await options.store.enter(input.showtimeId, input.userId));
      } catch (error) {
        if (error instanceof HttpError) throw error;
        unavailable(error);
      }
    },
    async status(input: { userId: string; showtimeId: string }): Promise<WaitingRoomView> {
      await assertShowtime(input.showtimeId);
      try {
        return toView(await options.store.status(input.showtimeId, input.userId));
      } catch (error) {
        if (error instanceof HttpError) throw error;
        unavailable(error);
      }
    },
    async leave(input: { userId: string; showtimeId: string }): Promise<void> {
      await assertShowtime(input.showtimeId);
      try {
        await options.store.leave(input.showtimeId, input.userId);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        unavailable(error);
      }
    },
  };
}

export type WaitingRoomService = ReturnType<typeof createWaitingRoomService>;
