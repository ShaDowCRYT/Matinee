import * as Sentry from "@sentry/react-native";

import { scrubSentryPayload } from "./sentryScrub";

export function initSentry(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn) return;

  Sentry.init({
    dsn,
    beforeSend(event) {
      return scrubSentryPayload(event) as Sentry.ErrorEvent;
    },
  });
}

export function captureBoundaryError(): void {
  try {
    Sentry.captureException(new Error("App error boundary caught a render error"), {
      tags: { source: "error-boundary" },
    });
  } catch {
    // Error reporting must never break the fallback UI.
  }
}

