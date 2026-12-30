import { apiFetch } from "../../api/client";
import { readApiFailure } from "../../api/errors";
import type {
  CheckoutResponse,
  FetchLike,
  OrderResponse,
} from "../../api/types";

export async function checkoutOrder(
  input: { showtimeId: string; seatIds: readonly string[]; idempotencyKey: string },
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<CheckoutResponse> {
  const path = "/orders/checkout";
  const response = await fetcher(path, {
    method: "POST",
    auth: "required",
    idempotencyKey: input.idempotencyKey,
    json: { showtimeId: input.showtimeId, seatIds: [...input.seatIds] },
    signal,
  } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "POST");
  return (await response.json()) as CheckoutResponse;
}

export async function getOrder(
  orderId: string,
  fetcher: FetchLike = apiFetch,
  signal?: AbortSignal,
): Promise<OrderResponse> {
  const path = `/orders/${orderId}`;
  const response = await fetcher(path, { method: "GET", auth: "required", signal } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "GET");
  return (await response.json()) as OrderResponse;
}

export async function cancelOrder(
  orderId: string,
  fetcher: FetchLike = apiFetch,
): Promise<OrderResponse> {
  const path = `/orders/${orderId}/cancel`;
  const response = await fetcher(path, { method: "POST", auth: "required" } as RequestInit);
  if (!response.ok) throw await readApiFailure(response, path, "POST");
  return (await response.json()) as OrderResponse;
}
