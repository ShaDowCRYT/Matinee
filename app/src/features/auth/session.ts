import { create } from "zustand";

import type { AuthUser } from "./api";

export type SessionStatus = "loading" | "guest" | "signedIn";

export type SessionState = {
  status: SessionStatus;
  user: AuthUser | null;
  accessToken: string | null;
  hasOnboarded: boolean;
  hydrated: boolean;
  sessionEndedNotice: boolean;
  setHydrated: (value: boolean) => void;
  setHasOnboarded: (value: boolean) => void;
  setLoading: () => void;
  setGuest: () => void;
  setSignedIn: (user: AuthUser, accessToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  markSessionEnded: () => void;
  consumeSessionEndedNotice: () => void;
  clear: () => void;
};

export const useSessionStore = create<SessionState>((set) => ({
  status: "loading",
  user: null,
  accessToken: null,
  hasOnboarded: false,
  hydrated: false,
  sessionEndedNotice: false,
  setHydrated: (hydrated) => set({ hydrated }),
  setHasOnboarded: (hasOnboarded) => set({ hasOnboarded }),
  setLoading: () => set({ status: "loading" }),
  setGuest: () => set({ status: "guest", user: null, accessToken: null }),
  setSignedIn: (user, accessToken) =>
    set({ status: "signedIn", user, accessToken, sessionEndedNotice: false }),
  setAccessToken: (accessToken) => set({ accessToken }),
  markSessionEnded: () =>
    set({ status: "guest", user: null, accessToken: null, sessionEndedNotice: true }),
  consumeSessionEndedNotice: () => set({ sessionEndedNotice: false }),
  clear: () =>
    set({ status: "guest", user: null, accessToken: null, sessionEndedNotice: false }),
}));
