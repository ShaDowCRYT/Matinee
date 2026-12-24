import type { ReactNode } from "react";
export type ScreenProps = { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; scroll?: boolean; };
