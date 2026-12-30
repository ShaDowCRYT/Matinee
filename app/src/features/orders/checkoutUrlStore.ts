import { create } from "zustand";

type CheckoutUrlState = {
  urls: Record<string, string>;
  remember: (orderId: string, checkoutUrl: string) => void;
  forget: (orderId: string) => void;
  clear: () => void;
};

export const useCheckoutUrlStore = create<CheckoutUrlState>((set) => ({
  urls: {},
  remember: (orderId, checkoutUrl) =>
    set((state) => ({ urls: { ...state.urls, [orderId]: checkoutUrl } })),
  forget: (orderId) =>
    set((state) => {
      const next = { ...state.urls };
      delete next[orderId];
      return { urls: next };
    }),
  clear: () => set({ urls: {} }),
}));

export function rememberCheckoutUrl(orderId: string, checkoutUrl: string): void {
  useCheckoutUrlStore.getState().remember(orderId, checkoutUrl);
}

export function forgetCheckoutUrl(orderId: string): void {
  useCheckoutUrlStore.getState().forget(orderId);
}

export function getCheckoutUrl(orderId: string): string | undefined {
  return useCheckoutUrlStore.getState().urls[orderId];
}
