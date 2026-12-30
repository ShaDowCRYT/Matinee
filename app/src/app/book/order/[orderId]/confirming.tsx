import React from "react";
import { useLocalSearchParams } from "expo-router";

import { ConfirmingScreen } from "../../../../screens/booking/ConfirmingScreen";

export default function ConfirmingRoute() {
  const params = useLocalSearchParams<{ orderId?: string }>();
  return <ConfirmingScreen orderId={typeof params.orderId === "string" ? params.orderId : undefined} />;
}
