import React from "react";
import { useLocalSearchParams } from "expo-router";

import { CheckoutScreen } from "../../../screens/booking/CheckoutScreen";

export default function CheckoutRoute() {
  const params = useLocalSearchParams<{
    showtimeId?: string;
    seatIds?: string;
    orderId?: string;
  }>();
  return (
    <CheckoutScreen
      showtimeId={typeof params.showtimeId === "string" ? params.showtimeId : undefined}
      seatIdsParam={typeof params.seatIds === "string" ? params.seatIds : undefined}
      orderIdParam={typeof params.orderId === "string" ? params.orderId : undefined}
    />
  );
}
