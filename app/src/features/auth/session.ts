import { create } from "zustand";

import type { AuthUser } from "./api";

export type SessionStatus = "loading" | "guest" | "signedIn";

export type SessionState = {
  status: SessionStatus;
  user: AuthUser | null;
  accessToken: string | null;
  hasOnboarded: boolean;
  hydrated: boolean;
  setHydrated: (value: boolean) => void;
  setHasOnboarded: (value: boolean) => void;
  setLoading: () => void;
  setGuest: () => void;
  setSignedIn: (user: AuthUser, accessToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  clear: () => void;
};

export const useSessionStore = create<SessionState>((set) => ({
  status: "loading",
  user: null,
  accessToken: null,
  hasOnboarded: false,
  hydrated: false,
  setHydrated: (hydrated) => set({ hydrated }),
  setHasOnboarded: (hasOnboarded) => set({ hasOnboarded }),
  setLoading: () => set({ status: "loading" }),
  setGuest: () => set({ status: "guest", user: null, accessToken: null }),
  setSignedIn: (user, accessToken) => set({ status: "signedIn", user, accessToken }),
  setAccessToken: (accessToken) => set({ accessToken }),
  clear: () => set({ status: "guest", user: null, accessToken: null }),
}));
