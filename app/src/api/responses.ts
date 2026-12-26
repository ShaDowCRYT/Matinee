// Copied from rota: app/src/api/responses.ts (9eb0544). Changes: removed reason parsing (not used by Matinee); throws ApiError with status/code/message shape.
import type { FetchResponse } from "./types";

import { ApiError, readApiFailure } from "./errors";

export { isRecord, parseRetryAfter } from "./responseUtils";

export async function ensureOk(
  response: FetchResponse,
  endpoint?: string,
  method?: string,
): Promise<void> {
  if (!response.ok) {
    throw await readApiFailure(response, endpoint, method);
  }
}

export async function parseJson(response: FetchResponse): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ApiError(response.status, "UNKNOWN_ERROR");
  }
}
