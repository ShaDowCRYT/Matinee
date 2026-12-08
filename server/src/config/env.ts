// Copied from rota: server/src/config/env.ts (9eb0544). Changes: loads server/.env; Phase 0 flags only; logs only worker state.
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { getErrorMessage } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { parseEnvironment, type Environment } from "./envSchema.js";

// The .env file lives in server/. Both src/config and dist/config sit two
// levels below it, so this path works for dev and built output.
const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({
  path: path.resolve(currentDir, "../../.env"),
  quiet: true,
});

let parsed: Environment;

try {
  parsed = parseEnvironment(process.env);
} catch (error) {
  process.stderr.write(`${getErrorMessage(error)}\n`);
  process.exit(1);
}

export const env = parsed;

logger.info(env.RUN_WORKER ? "worker: on" : "worker: off");

export type { Environment };
