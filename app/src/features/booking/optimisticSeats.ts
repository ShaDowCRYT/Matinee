import type { AvailabilityResult } from "../../api/types";
import type { SeatStates } from "../../components/SeatMap/types";
import { buildSeatStateMap, selectedIdsFromMyHolds } from "./logic";

export type SeatOperation = "add" | "remove";
export type PendingMap = Record<string, SeatOperation>;

export type OptimisticState = {
  server: AvailabilityResult | null;
  pending: PendingMap;
  inFlight: Record<string, true>;
  epoch: number;
};

export function createOptimisticState(): OptimisticState {
  return { server: null, pending: {}, inFlight: {}, epoch: 0 };
}

export function beginSeatRequest(
  state: OptimisticState,
  seatId: string,
  op: SeatOperation,
): { state: OptimisticState; accepted: boolean } {
  if (state.inFlight[seatId]) return { state, accepted: false };
  return {
    accepted: true,
    state: {
      ...state,
      pending: { ...state.pending, [seatId]: op },
      inFlight: { ...state.inFlight, [seatId]: true },
    },
  };
}

export function settleSeatRequest(
  state: OptimisticState,
  seatId: string,
  confirmed: boolean,
  hold?: { expiresAt: string },
): OptimisticState {
  const pending = { ...state.pending };
  delete pending[seatId];
  const inFlight = { ...state.inFlight };
  delete inFlight[seatId];

  let server = state.server;
  if (confirmed && server) {
    if (hold) {
      const myHolds = [
        ...server.myHolds.filter((h) => h.seatId !== seatId),
        { seatId, expiresAt: hold.expiresAt },
      ];
      server = {
        ...server,
        myHolds,
        heldSeatIds: server.heldSeatIds.filter((id) => id !== seatId),
      };
    } else {
      server = {
        ...server,
        myHolds: server.myHolds.filter((h) => h.seatId !== seatId),
      };
    }
  }

  return {
    server,
    pending,
    inFlight,
    epoch: confirmed ? state.epoch + 1 : state.epoch,
  };
}

export function acceptAvailability(
  state: OptimisticState,
  response: AvailabilityResult,
  requestEpoch: number,
): OptimisticState {
  if (requestEpoch !== state.epoch) return state;
  return { ...state, server: response };
}

export function optimisticSelection(state: OptimisticState): string[] {
  const set = new Set(state.server ? selectedIdsFromMyHolds(state.server.myHolds) : []);
  for (const [seatId, op] of Object.entries(state.pending)) {
    if (op === "add") set.add(seatId);
    else set.delete(seatId);
  }
  return [...set];
}

export function optimisticSeatStates(state: OptimisticState): SeatStates {
  const map = state.server ? buildSeatStateMap(state.server) : {};
  for (const [seatId, op] of Object.entries(state.pending)) {
    if (op === "add") {
      if (map[seatId] !== "sold") map[seatId] = "heldByMe";
    } else if (map[seatId] === "heldByMe" || map[seatId] === "available") {
      map[seatId] = "available";
    }
  }
  return map;
}
