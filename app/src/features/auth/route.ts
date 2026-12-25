import type { SessionStatus } from "./session";

export type RouteState = {
  hydrated: boolean;
  hasOnboarded: boolean;
  status: SessionStatus;
};

export function initialRoute(state: RouteState): string {
  if (!state.hydrated || state.status === "loading") return "/";
  if (state.status === "signedIn") return "/(tabs)";
  if (!state.hasOnboarded) return "/(onboarding)/1a";
  return "/welcome";
}
