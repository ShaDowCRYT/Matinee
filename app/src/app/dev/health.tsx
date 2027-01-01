import React from "react";
import { Redirect } from "expo-router";

import { HomeScreen } from "../../screens/HomeScreen";

export default function DevHealthRoute() {
  if (!__DEV__) return <Redirect href="/" />;
  return <HomeScreen />;
}
