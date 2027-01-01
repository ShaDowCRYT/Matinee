import React from "react";
import Svg, { Circle, Path, Line, Polyline, Rect } from "react-native-svg";
import { useTheme } from "../../theme/useTheme";
import type { IconProps } from "./types";

const sizeMap = { xs: 20, sm: 16, md: 24, lg: 32 } as const;

export function Icon({ name, size = "md", color = "textPrimary", accessibilityLabel }: IconProps) {
  const { color: themeColor } = useTheme();
  const px = sizeMap[size];
  const stroke = themeColor[color];
  const common = { stroke, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" as const };
  return (
    <Svg width={px} height={px} viewBox="0 0 24 24" accessibilityRole={accessibilityLabel ? "image" : undefined} accessibilityLabel={accessibilityLabel}>
      {renderIcon(name, common, stroke)}
    </Svg>
  );
}

function renderIcon(name: IconProps["name"], common: { stroke: string; strokeWidth: number; strokeLinecap: "round"; strokeLinejoin: "round"; fill: "none" }, stroke: string) {
  switch (name) {
    case "search":
      return (<><Circle cx="11" cy="11" r="7" {...common} /><Line x1="16.65" y1="16.65" x2="21" y2="21" {...common} /></>);
    case "check":
      return <Polyline points="20 6 9 17 4 12" {...common} />;
    case "close":
      return (<><Line x1="18" y1="6" x2="6" y2="18" {...common} /><Line x1="6" y1="6" x2="18" y2="18" {...common} /></>);
    case "clock":
      return (<><Circle cx="12" cy="12" r="9" {...common} /><Polyline points="12 6 12 12 16 14" {...common} /></>);
    case "eye":
      return (<><Path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" {...common} /><Circle cx="12" cy="12" r="3" {...common} /></>);
    case "eye-off":
      return (<><Path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.86 21.86 0 0 1 5.06-6.94" {...common} /><Path d="M9.9 4.24A10.54 10.54 0 0 1 12 4c7 0 11 8 11 8a21.83 21.83 0 0 1-2.16 3.19" {...common} /><Line x1="1" y1="1" x2="23" y2="23" {...common} /></>);
    case "alert":
      return (<><Path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" {...common} /><Line x1="12" y1="9" x2="12" y2="13" {...common} /><Line x1="12" y1="17" x2="12.01" y2="17" {...common} /></>);
    case "wifi-off":
      return (<><Line x1="1" y1="1" x2="23" y2="23" {...common} /><Path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" {...common} /><Path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" {...common} /><Path d="M10.71 5.05A16 16 0 0 1 22.58 9" {...common} /><Path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" {...common} /><Path d="M8.53 16.11a6 6 0 0 1 6.95 0" {...common} /><Line x1="12" y1="20" x2="12.01" y2="20" {...common} /></>);
    case "chevron-left":
      return <Polyline points="15 18 9 12 15 6" {...common} />;
    case "chevron-right":
      return <Polyline points="9 6 15 12 9 18" {...common} />;
    case "star":
      return <Path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" {...common} />;
    case "ticket":
      return <Path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" {...common} />;
    case "film":
      return (<><Rect x="2" y="2" width="20" height="20" rx="2" {...common} /><Line x1="7" y1="2" x2="7" y2="22" {...common} /><Line x1="17" y1="2" x2="17" y2="22" {...common} /><Line x1="2" y1="12" x2="22" y2="12" {...common} /><Line x1="2" y1="7" x2="7" y2="7" {...common} /><Line x1="2" y1="17" x2="7" y2="17" {...common} /><Line x1="17" y1="7" x2="22" y2="7" {...common} /><Line x1="17" y1="17" x2="22" y2="17" {...common} /></>);
    case "home":
      return (<><Path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...common} /><Polyline points="9 22 9 12 15 12 15 22" {...common} /></>);
    case "user":
      return (<><Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" {...common} /><Circle cx="12" cy="7" r="4" {...common} /></>);
    case "wheelchair":
      return (<><Circle cx="12" cy="4" r="1" stroke={stroke} strokeWidth={2} fill={stroke} /><Path d="M12 7v5h4l2 6" {...common} /><Path d="M8 11a5 5 0 1 0 7 6" {...common} /></>);
    case "info":
      return (<><Circle cx="12" cy="12" r="9" {...common} /><Line x1="12" y1="16" x2="12" y2="12" {...common} /><Line x1="12" y1="8" x2="12.01" y2="8" {...common} /></>);
    case "check-circle":
      return (<><Path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" {...common} /><Polyline points="22 4 12 14.01 9 11.01" {...common} /></>);
    case "sliders":
      return (<><Line x1="4" y1="21" x2="4" y2="14" {...common} /><Line x1="4" y1="10" x2="4" y2="3" {...common} /><Line x1="12" y1="21" x2="12" y2="12" {...common} /><Line x1="12" y1="8" x2="12" y2="3" {...common} /><Line x1="20" y1="21" x2="20" y2="16" {...common} /><Line x1="20" y1="12" x2="20" y2="3" {...common} /><Line x1="1" y1="14" x2="7" y2="14" {...common} /><Line x1="9" y1="8" x2="15" y2="8" {...common} /><Line x1="17" y1="16" x2="23" y2="16" {...common} /></>);
    case "log-out":
      return (<><Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...common} /><Polyline points="16 17 21 12 16 7" {...common} /><Line x1="21" y1="12" x2="9" y2="12" {...common} /></>);
    default:
      return <Circle cx="12" cy="12" r="9" {...common} />;
  }
}

