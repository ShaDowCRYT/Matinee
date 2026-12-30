import React from "react";
import { useLocalSearchParams } from "expo-router";

import { TicketScreen } from "../../screens/tickets/TicketScreen";

export default function TicketRoute() {
  const params = useLocalSearchParams<{ orderId?: string }>();
  return <TicketScreen orderId={typeof params.orderId === "string" ? params.orderId : undefined} />;
}
