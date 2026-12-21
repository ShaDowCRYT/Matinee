import { HttpError, getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { createAvailabilityService, type AvailabilityService } from "./availability.js";
import type { HoldStore } from "./store.js";
import type { AdmissionChecker, HoldOutcome, HoldsRepository } from "./types.js";
import type { CacheStore } from "../../lib/cache.js";

export interface HoldsServiceOptions {
  repository: HoldsRepository;
  store: HoldStore;
  admission: AdmissionChecker;
  cacheStore?: CacheStore;
  now?: () => Date;
}

interface HoldResponse {
  seatId: string;
  expiresAt: string;
}

export function createHoldsService(options: HoldsServiceOptions) {
  const { repository, store, admission } = options;
  const now = options.now ?? (() => new Date());
  const availability: AvailabilityService = createAvailabilityService({
    repository,
    store,
    cacheStore: options.cacheStore,
    now,
  });

  function logOutcome(input: {
    outcome: HoldOutcome;
    requestId?: string | undefined;
    userId: string;
    showtimeId: string;
    seatId: string;
  }): void {
    logger.info("hold outcome", {
      outcome: input.outcome,
      requestId: input.requestId ?? null,
      userId: input.userId,
      showtimeId: input.showtimeId,
      seatId: input.seatId,
    });
  }

  async function refreshAdmissionBestEffort(input: {
    userId: string;
    showtimeId: string;
    requestId?: string;
  }): Promise<void> {
    if (admission.refresh === undefined) {
      return;
    }
    try {
      await admission.refresh(input.userId, input.showtimeId);
    } catch (error) {
      logger.warn("admission refresh failed", {
        requestId: input.requestId ?? null,
        userId: input.userId,
        showtimeId: input.showtimeId,
        error: getErrorMessage(error),
      });
    }
  }

  async function createHold(input: {
    userId: string;
    showtimeId: string;
    seatId: string;
    requestId?: string;
  }): Promise<{ status: number; body: HoldResponse }> {
    const showtime = await repository.findShowtime(input.showtimeId);
    if (showtime === undefined) {
      throw new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND");
    }
    if (showtime.status !== "scheduled") {
      throw new HttpError(409, "Showtime is cancelled", "SHOWTIME_CANCELLED");
    }
    if (showtime.startsAt.getTime() <= now().getTime()) {
      throw new HttpError(409, "Showtime has started", "SHOWTIME_CLOSED");
    }

    const seat = await repository.findSeat(input.seatId);
    if (seat === undefined || seat.screenId !== showtime.screenId) {
      throw new HttpError(404, "Seat not found", "SEAT_NOT_FOUND");
    }

    const admissionDecision = await admission.check(input.userId, input.showtimeId);
    if (!admissionDecision.admitted) {
      logOutcome({ ...input, outcome: "NOT_ADMITTED" });
      throw new HttpError(403, "Not admitted to this showtime", "NOT_ADMITTED");
    }

    const sold = await repository.isSeatSold(input.showtimeId, input.seatId);
    if (sold) {
      logOutcome({ ...input, outcome: "SEAT_SOLD" });
      throw new HttpError(409, "Seat is already sold", "SEAT_SOLD");
    }

    let result;
    try {
      result = await store.hold(input.showtimeId, input.seatId, input.userId);
    } catch (error) {
      logOutcome({ ...input, outcome: "UNAVAILABLE" });
      logger.warn("hold store unavailable", {
        requestId: input.requestId ?? null,
        userId: input.userId,
        showtimeId: input.showtimeId,
        seatId: input.seatId,
        error: getErrorMessage(error),
      });
      throw new HttpError(503, "Holds are temporarily unavailable", "HOLDS_UNAVAILABLE");
    }

    if (result.status === "TAKEN") {
      logOutcome({ ...input, outcome: "TAKEN" });
      throw new HttpError(409, "Seat is already held", "SEAT_TAKEN");
    }
    if (result.status === "HOLD_LIMIT") {
      logOutcome({ ...input, outcome: "HOLD_LIMIT" });
      throw new HttpError(409, "Seat hold limit reached", "HOLD_LIMIT");
    }

    logOutcome({ ...input, outcome: result.status });
    const response = {
      status: result.status === "OK" ? 201 : 200,
      body: { seatId: input.seatId, expiresAt: result.expiresAt.toISOString() },
    };
    if (response.status === 201) {
      await refreshAdmissionBestEffort({
        userId: input.userId,
        showtimeId: input.showtimeId,
        requestId: input.requestId,
      });
    }
    return response;
  }

  async function releaseHold(input: {
    userId: string;
    showtimeId: string;
    seatId: string;
    requestId?: string;
  }): Promise<void> {
    let result;
    try {
      result = await store.release(input.showtimeId, input.seatId, input.userId);
    } catch (error) {
      logOutcome({ ...input, outcome: "UNAVAILABLE" });
      logger.warn("hold release unavailable", {
        requestId: input.requestId ?? null,
        userId: input.userId,
        showtimeId: input.showtimeId,
        seatId: input.seatId,
        error: getErrorMessage(error),
      });
      throw new HttpError(503, "Holds are temporarily unavailable", "HOLDS_UNAVAILABLE");
    }

    if (result === "NOT_OWNER") {
      logOutcome({ ...input, outcome: "NOT_OWNER" as HoldOutcome });
      throw new HttpError(404, "Hold not found", "HOLD_NOT_FOUND");
    }
  }

  async function getAvailability(input: { showtimeId: string; userId?: string; requestId?: string }) {
    const showtime = await repository.findShowtime(input.showtimeId);
    if (showtime === undefined) {
      throw new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND");
    }

    const seatIds = await availability.listSeatIds(showtime.screenId);
    if (seatIds.length === 0) {
      const layout = await repository.getScreenLayoutForShowtime(showtime.screenId);
      if (layout === undefined) {
        throw new HttpError(404, "Showtime not found", "SHOWTIME_NOT_FOUND");
      }
    }

    try {
      const result = await availability.getAvailability({
        showtimeId: input.showtimeId,
        seatIds,
        userId: input.userId,
      });
      if (input.userId !== undefined) {
        await refreshAdmissionBestEffort({
          userId: input.userId,
          showtimeId: input.showtimeId,
          requestId: input.requestId,
        });
      }
      return result;
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }
      logger.warn("availability unavailable", {
        showtimeId: input.showtimeId,
        error: getErrorMessage(error),
      });
      throw new HttpError(503, "Availability is temporarily unavailable", "AVAILABILITY_UNAVAILABLE");
    }
  }

  return { createHold, releaseHold, getAvailability };
}

export type HoldsService = ReturnType<typeof createHoldsService>;
