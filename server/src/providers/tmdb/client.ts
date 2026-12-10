import { getErrorMessage } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { TmdbNotFoundError, TmdbUnavailableError } from "./mapper.js";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface TmdbClientOptions {
  baseUrl: string;
  token: string;
  fetchFn?: FetchLike;
  timeoutMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const dateMs = Date.parse(value);
  if (Number.isNaN(dateMs)) return null;
  return Math.max(0, dateMs - Date.now());
}

function backoffMs(attempt: number, random: () => number): number {
  const base = Math.min(2000, 200 * 2 ** attempt);
  const jitter = Math.floor(random() * 100);
  return base + jitter;
}

export function createTmdbClient(options: TmdbClientOptions) {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 4000;
  const maxAttempts = options.maxAttempts ?? 3;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const random = options.random ?? Math.random;
  const baseUrl = options.baseUrl.replace(/\/$/, "");

  async function getJson(path: string, query: Record<string, string | number | undefined>): Promise<unknown> {
    const url = new URL(`${baseUrl}${path.startsWith("/") ? "" : "/"}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const response = await fetchFn(url, {
          method: "GET",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${options.token}`,
          },
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (response.status === 404) {
          throw new TmdbNotFoundError();
        }

        if (!response.ok) {
          if (response.status === 429) {
            const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
            if (retryAfterMs !== null && retryAfterMs <= 5000 && attempt < maxAttempts - 1) {
              await sleep(retryAfterMs);
              continue;
            }
            throw new TmdbUnavailableError("TMDB rate limited");
          }
          if (!isRetryableStatus(response.status) || attempt === maxAttempts - 1) {
            throw new TmdbUnavailableError(`TMDB request failed with status ${response.status}`);
          }
          await sleep(backoffMs(attempt, random));
          continue;
        }

        return (await response.json()) as unknown;
      } catch (error) {
        if (error instanceof TmdbNotFoundError) throw error;
        if (error instanceof TmdbUnavailableError) throw error;
        lastError = error;
        const retryable =
          (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) ||
          error instanceof TypeError;
        if (!retryable || attempt === maxAttempts - 1) {
          logger.warn("tmdb request failed", { path, attempt: attempt + 1, error: getErrorMessage(error) });
          throw new TmdbUnavailableError("TMDB request failed");
        }
        await sleep(backoffMs(attempt, random));
      }
    }

    logger.warn("tmdb request failed after retries", { path, error: getErrorMessage(lastError) });
    throw new TmdbUnavailableError("TMDB request failed");
  }

  return { getJson };
}

export type TmdbClient = ReturnType<typeof createTmdbClient>;
