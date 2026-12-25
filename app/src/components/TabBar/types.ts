export type TabKey = "home" | "search" | "tickets" | "account";

export type TabBarProps = {
  activeKey: TabKey;
  onSelect: (key: TabKey) => void;
};
