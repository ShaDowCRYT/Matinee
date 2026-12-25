import React from "react";
import { Redirect } from "expo-router";

import { initialRoute } from "../features/auth/route";
import { useSessionStore } from "../features/auth/session";

export default function IndexScreen() {
  const hydrated = useSessionStore((s) => s.hydrated);
  const hasOnboarded = useSessionStore((s) => s.hasOnboarded);
  const status = useSessionStore((s) => s.status);
  return <Redirect href={initialRoute({ hydrated, hasOnboarded, status }) as never} />;
}
