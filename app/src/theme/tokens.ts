// Copied from rota: app/src/theme/tokens.ts (9eb0544). Changes: replaced Phase 0 placeholders with Figma-driven Matinee tokens (dark/light, type, space, radius, motion, elevation).
export type ThemeName = "light" | "dark";

export type ColorTokens = {
  bg: string;
  surface: string;
  surfaceRaised: string;
  overlayScrim: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textAccent: string;
  textOnAccent: string;
  accentDefault: string;
  accentPressed: string;
  statusError: string;
  statusSuccess: string;
  statusInfo: string;
  seatAvailable: string;
  seatSelected: string;
  seatSelectedBorder: string;
  seatSelectedMark: string;
  seatHeld: string;
  seatSold: string;
  seatSoldMark: string;
  seatWheelchair: string;
};

const dark: ColorTokens = {
  bg: "#0B0C10",
  surface: "#161821",
  surfaceRaised: "#20232E",
  overlayScrim: "rgba(0,0,0,0.6)",
  borderSubtle: "#2C303C",
  borderStrong: "#6B7183",
  textPrimary: "#F2F3F6",
  textSecondary: "#A3A9B8",
  textAccent: "#F5B83D",
  textOnAccent: "#0B0C10",
  accentDefault: "#F5B83D",
  accentPressed: "#D99A1E",
  statusError: "#FF7A7A",
  statusSuccess: "#4ADE80",
  statusInfo: "#6CB4FF",
  seatAvailable: "#6B7183",
  seatSelected: "#F5B83D",
  seatSelectedBorder: "#F5B83D",
  seatSelectedMark: "#0B0C10",
  seatHeld: "#B07A1A",
  seatSold: "#2C303C",
  seatSoldMark: "#A3A9B8",
  seatWheelchair: "#6CB4FF",
};

const light: ColorTokens = {
  bg: "#F7F7F9",
  surface: "#FFFFFF",
  surfaceRaised: "#F7F7F9",
  overlayScrim: "rgba(0,0,0,0.6)",
  borderSubtle: "#D5D8DF",
  borderStrong: "#8C93A3",
  textPrimary: "#12141B",
  textSecondary: "#545B6B",
  textAccent: "#8F5E00",
  textOnAccent: "#12141B",
  accentDefault: "#F5B83D",
  accentPressed: "#D99A1E",
  statusError: "#C42B2B",
  statusSuccess: "#167A3E",
  statusInfo: "#1E5FD1",
  seatAvailable: "#8C93A3",
  seatSelected: "#F5B83D",
  seatSelectedBorder: "#8F5E00",
  seatSelectedMark: "#12141B",
  seatHeld: "#8F5E00",
  seatSold: "#D5D8DF",
  seatSoldMark: "#545B6B",
  seatWheelchair: "#1E5FD1",
};

export const space = {
  none: 0,
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  "2xl": 40,
  "3xl": 48,
  "4xl": 64,
} as const;

export const radius = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 999,
} as const;

export type TypeStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  textTransform?: "uppercase";
  letterSpacing?: number;
};

export const type = {
  position: {
    fontFamily: "DMSerifDisplay_400Regular",
    fontSize: 96,
    lineHeight: 100,
  },
  display: {
    fontFamily: "DMSerifDisplay_400Regular",
    fontSize: 34,
    lineHeight: 40,
  },
  displayItalic: {
    fontFamily: "DMSerifDisplay_400Regular_Italic",
    fontSize: 34,
    lineHeight: 40,
  },
  title1: {
    fontFamily: "DMSerifDisplay_400Regular",
    fontSize: 28,
    lineHeight: 34,
  },
  title2: {
    fontFamily: "DMSans_700Bold",
    fontSize: 22,
    lineHeight: 28,
  },
  headline: {
    fontFamily: "DMSans_600SemiBold",
    fontSize: 17,
    lineHeight: 24,
  },
  body: {
    fontFamily: "DMSans_400Regular",
    fontSize: 15,
    lineHeight: 22,
  },
  callout: {
    fontFamily: "DMSans_500Medium",
    fontSize: 14,
    lineHeight: 20,
  },
  caption: {
    fontFamily: "DMSans_400Regular",
    fontSize: 12,
    lineHeight: 16,
  },
  captionSemiBold: {
    fontFamily: "DMSans_600SemiBold",
    fontSize: 12,
    lineHeight: 16,
  },
  overline: {
    fontFamily: "DMSans_600SemiBold",
    fontSize: 11,
    lineHeight: 16,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
} as const satisfies Record<string, TypeStyle>;

export const fontAssets = {
  DMSerifDisplay_400Regular: undefined as unknown,
  DMSerifDisplay_400Regular_Italic: undefined as unknown,
  DMSans_400Regular: undefined as unknown,
  DMSans_500Medium: undefined as unknown,
  DMSans_600SemiBold: undefined as unknown,
  DMSans_700Bold: undefined as unknown,
};

export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
} as const;

export const elevation = {
  toast: {
    offsetY: 8,
    blur: 24,
    opacity: 0.35,
    color: "#000000",
  },
} as const;

export const tokens = {
  color: { dark, light },
  space,
  radius,
  type,
  motion,
  elevation,
} as const;

export type Tokens = typeof tokens;
