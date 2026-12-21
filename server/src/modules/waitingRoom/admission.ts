import { getErrorMessage, HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { AdmissionChecker } from "../holds/types.js";
import type { WaitingRoomStore } from "./store.js";

export function createRedisAdmissionChecker(store: Pick<WaitingRoomStore, "isAdmitted" | "refreshAdmission">): AdmissionChecker {
  return {
    async check(userId: string, showtimeId: string) {
      try {
        return { admitted: await store.isAdmitted(showtimeId, userId) };
      } catch (error) {
        logger.warn("admission check unavailable", {
          userId,
          showtimeId,
          error: getErrorMessage(error),
        });
        throw new HttpError(503, "Holds are temporarily unavailable", "HOLDS_UNAVAILABLE");
      }
    },
    async refresh(userId: string, showtimeId: string): Promise<void> {
      await store.refreshAdmission(showtimeId, userId);
    },
  };
}
