// Copied from rota: server/src/config/envSchema.ts (9eb0544). Changes: Phase 0 variables, Phase 5 payment and ticket settings; PORT default 3100.
import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown =>
  value === "" ? undefined : value;

function hasUrlScheme(value: string, schemes: readonly string[]): boolean {
  if (!schemes.some((scheme) => value.startsWith(scheme))) {
    return false;
  }

  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function isPostgresUrl(value: string): boolean {
  return hasUrlScheme(value, ["postgres://", "postgresql://"]);
}

function isRedisUrl(value: string): boolean {
  return hasUrlScheme(value, ["redis://", "rediss://"]);
}

export const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "test", "production"]).default("development"),
  ),
  PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65535).default(3100),
  ),
  DATABASE_URL: z.preprocess(
    (value) => (value === undefined ? "" : value),
    z
      .string()
      .trim()
      .min(1, "DATABASE_URL is required")
      .refine(
        isPostgresUrl,
        "DATABASE_URL must be a valid postgres:// or postgresql:// URL",
      ),
  ),
  DATABASE_URL_DIRECT: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .refine(
        isPostgresUrl,
        "DATABASE_URL_DIRECT must be a valid postgres:// or postgresql:// URL",
      )
      .optional(),
  ),
  DATABASE_READ_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .refine(
        isPostgresUrl,
        "DATABASE_READ_URL must be a valid postgres:// or postgresql:// URL",
      )
      .optional(),
  ),
  REDIS_URL: z.preprocess(
    (value) => (value === undefined ? "" : value),
    z
      .string()
      .trim()
      .min(1, "REDIS_URL is required")
      .refine(
        isRedisUrl,
        "REDIS_URL must be a valid redis:// or rediss:// URL",
      ),
  ),
  TRUST_PROXY_HOPS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(3).default(0),
  ),
  SENTRY_DSN: z.preprocess(
    emptyToUndefined,
    z.url("SENTRY_DSN must be a valid URL").optional(),
  ),
  PUBLIC_API_URL: z.preprocess(
    emptyToUndefined,
    z.url("PUBLIC_API_URL must be a valid URL").optional(),
  ),
  CACHE_ENABLED: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .default(true),
  ),
  RUN_WORKER: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .default(true),
  ),
  JWT_ACCESS_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(32, "JWT_ACCESS_SECRET must be at least 32 characters").optional(),
  ),
  TICKET_SIGNING_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(32, "TICKET_SIGNING_SECRET must be at least 32 characters")
      .optional(),
  ),
  TMDB_API_READ_TOKEN: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  TMDB_BASE_URL: z.preprocess(
    emptyToUndefined,
    z.url("TMDB_BASE_URL must be a valid URL").default("https://api.themoviedb.org/3"),
  ),
  TMDB_IMAGE_BASE_URL: z.preprocess(
    emptyToUndefined,
    z.url("TMDB_IMAGE_BASE_URL must be a valid URL").default("https://image.tmdb.org/t/p"),
  ),
  TMDB_REGION: z.preprocess(emptyToUndefined, z.string().trim().min(2).default("NG")),
  TMDB_LANGUAGE: z.preprocess(emptyToUndefined, z.string().trim().min(2).default("en-US")),
  HOLD_TTL_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(60).max(3600).default(600),
  ),
  HOLD_MAX_SEATS_PER_SHOWTIME: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(20).default(8),
  ),
  WAITING_ROOM_ACTIVE_LIMIT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(10_000).default(200),
  ),
  WAITING_ROOM_ADMIT_PER_SECOND: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(1000).default(5),
  ),
  WAITING_ROOM_ADMISSION_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(30).max(7200).default(600),
  ),
  MAX_INFLIGHT_REQUESTS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(10_000).default(200),
  ),
  RATE_LIMIT_HOLD_USER_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(30)),
  RATE_LIMIT_HOLD_IP_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(120)),
  RATE_LIMIT_RELEASE_USER_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(30)),
  RATE_LIMIT_RELEASE_IP_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(120)),
  RATE_LIMIT_CHECKOUT_USER_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(10)),
  RATE_LIMIT_CHECKOUT_IP_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(30)),
  RATE_LIMIT_SEARCH_IP_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(60)),
  RATE_LIMIT_WR_ENTER_USER_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(20)),
  RATE_LIMIT_WR_ENTER_IP_PER_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(120)),
  SERVICE_FEE_PERCENT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(100).default(8),
  ),
  SERVICE_FEE_MIN_CENTS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(100_000).default(50),
  ),
  FLUTTERWAVE_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  FLUTTERWAVE_SECRET_HASH: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  PASSWORD_BREACH_CHECK: z.preprocess(emptyToUndefined, z.enum(["on", "off"]).optional()),
});

export type Environment = Omit<z.infer<typeof envSchema>, "PASSWORD_BREACH_CHECK"> & {
  PASSWORD_BREACH_CHECK: boolean;
};

export class EnvironmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvironmentError";
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function parseEnvironment(values: NodeJS.ProcessEnv): Environment {
  const parsed = envSchema.safeParse(values);

  if (!parsed.success) {
    throw new EnvironmentError(
      `Invalid environment configuration:\n${z.prettifyError(parsed.error)}`,
    );
  }

  const env = parsed.data;
  if (env.NODE_ENV === "production" && env.PUBLIC_API_URL !== undefined) {
    if (!isHttpsUrl(env.PUBLIC_API_URL)) {
      throw new EnvironmentError(
        "Invalid environment configuration:\nPUBLIC_API_URL must use https in production",
      );
    }
  }
  if (env.NODE_ENV === "production" && env.JWT_ACCESS_SECRET === undefined) {
    throw new EnvironmentError(
      "Invalid environment configuration:\nJWT_ACCESS_SECRET is required in production",
    );
  }
  if (env.NODE_ENV === "production" && env.TICKET_SIGNING_SECRET === undefined) {
    throw new EnvironmentError(
      "Invalid environment configuration:\nTICKET_SIGNING_SECRET is required in production",
    );
  }
  if (env.NODE_ENV === "production" && env.TMDB_API_READ_TOKEN === undefined) {
    throw new EnvironmentError(
      "Invalid environment configuration:\nTMDB_API_READ_TOKEN is required in production",
    );
  }
  if (env.NODE_ENV === "production" && env.PUBLIC_API_URL === undefined) {
    throw new EnvironmentError(
      "Invalid environment configuration:\nPUBLIC_API_URL is required in production",
    );
  }
  if (env.NODE_ENV === "production" && env.FLUTTERWAVE_SECRET_KEY === undefined) {
    throw new EnvironmentError(
      "Invalid environment configuration:\nFLUTTERWAVE_SECRET_KEY is required in production",
    );
  }
  if (env.NODE_ENV === "production" && env.FLUTTERWAVE_SECRET_HASH === undefined) {
    throw new EnvironmentError(
      "Invalid environment configuration:\nFLUTTERWAVE_SECRET_HASH is required in production",
    );
  }

  return {
    ...env,
    PASSWORD_BREACH_CHECK:
      env.PASSWORD_BREACH_CHECK === "on" ||
      (env.PASSWORD_BREACH_CHECK === undefined && env.NODE_ENV === "production"),
  };
}
