export interface PricingSettings {
  serviceFeePercent: number;
  serviceFeeMinCents: number;
}

export interface OrderPricing {
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
}

export function calculateOrderPricing(
  seatPricesCents: readonly number[],
  settings: PricingSettings,
): OrderPricing {
  if (!Number.isInteger(settings.serviceFeePercent) || settings.serviceFeePercent < 0) {
    throw new Error("serviceFeePercent must be a non-negative integer");
  }
  if (!Number.isInteger(settings.serviceFeeMinCents) || settings.serviceFeeMinCents < 0) {
    throw new Error("serviceFeeMinCents must be a non-negative integer");
  }

  let subtotalCents = 0;
  for (const price of seatPricesCents) {
    if (!Number.isSafeInteger(price) || price < 0) {
      throw new Error("seat prices must be non-negative safe integers");
    }
    subtotalCents += price;
  }
  if (!Number.isSafeInteger(subtotalCents)) {
    throw new Error("subtotal must be a safe integer");
  }

  const percentageFee = Math.floor((subtotalCents * settings.serviceFeePercent) / 100);
  const serviceFeeCents = Math.max(settings.serviceFeeMinCents, percentageFee);
  const totalCents = subtotalCents + serviceFeeCents;
  if (!Number.isSafeInteger(totalCents)) {
    throw new Error("total must be a safe integer");
  }

  return { subtotalCents, serviceFeeCents, totalCents };
}
