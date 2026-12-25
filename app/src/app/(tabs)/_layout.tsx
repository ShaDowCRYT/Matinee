import React from "react";
import { Tabs, usePathname, useRouter } from "expo-router";

import { TabBar, type TabKey } from "../../components/TabBar";

function keyFromPath(path: string): TabKey {
  if (path.includes("search")) return "search";
  if (path.includes("tickets")) return "tickets";
  if (path.includes("account")) return "account";
  return "home";
}

export default function TabsLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const activeKey = keyFromPath(pathname);

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={() => (
        <TabBar
          activeKey={activeKey}
          onSelect={(key) => {
            const target = key === "home" ? "/(tabs)" : `/(tabs)/${key}`;
            router.replace(target as never);
          }}
        />
      )}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="search" options={{ title: "Search" }} />
      <Tabs.Screen name="tickets" options={{ title: "Tickets" }} />
      <Tabs.Screen name="account" options={{ title: "Account" }} />
    </Tabs>
  );
}
