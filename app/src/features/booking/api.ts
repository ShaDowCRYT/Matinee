import { apiFetch } from "../../api/client";
import { readApiFailure } from "../../api/errors";
import type {
  AvailabilityResult,
  FetchLike,
  HoldResponse,
  SeatMapResult,
  WaitingRoomView,
} from "../../api/types";

export async function fetchSeatMap(
  showtimeId: string,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<SeatMapResult> {
  const path = `/showtimes/${showtimeId}/seat-map`;
  const response = await fetcher(path, { method: "GET", auth: "none", signal } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "GET");
  return (await response.json()) as SeatMapResult;
}

export async function fetchAvailability(
  showtimeId: string,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<AvailabilityResult> {
  const path = `/showtimes/${showtimeId}/availability`;
  const response = await fetcher(path, { method: "GET", auth: "optional", signal } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "GET");
  return (await response.json()) as AvailabilityResult;
}

export async function enterWaitingRoom(
  showtimeId: string,
  fetcher: FetchLike = apiFetch,
): Promise<WaitingRoomView> {
  const path = `/showtimes/${showtimeId}/waiting-room/enter`;
  const response = await fetcher(path, { method: "POST", auth: "required" } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "POST");
  return (await response.json()) as WaitingRoomView;
}

export async function getWaitingRoomStatus(
  showtimeId: string,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<WaitingRoomView> {
  const path = `/showtimes/${showtimeId}/waiting-room/status`;
  const response = await fetcher(path, { method: "GET", auth: "required", signal } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "GET");
  return (await response.json()) as WaitingRoomView;
}

export async function leaveWaitingRoom(
  showtimeId: string,
  fetcher: FetchLike = apiFetch,
): Promise<void> {
  const path = `/showtimes/${showtimeId}/waiting-room/leave`;
  const response = await fetcher(path, { method: "POST", auth: "required" } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "POST");
}

export async function createHold(
  showtimeId: string,
  seatId: string,
  fetcher: FetchLike = apiFetch,
): Promise<HoldResponse> {
  const path = `/showtimes/${showtimeId}/holds`;
  const response = await fetcher(path, {
    method: "POST",
    auth: "required",
    json: { seatId },
  } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "POST");
  return (await response.json()) as HoldResponse;
}

export async function releaseHold(
  showtimeId: string,
  seatId: string,
  fetcher: FetchLike = apiFetch,
): Promise<void> {
  const path = `/showtimes/${showtimeId}/holds/${seatId}`;
  const response = await fetcher(path, { method: "DELETE", auth: "required" } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "DELETE");
}
