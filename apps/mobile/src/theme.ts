import { Platform } from "react-native";

export const colors = {
  bg: "#052019",
  bgDeep: "#03130F",
  bgSoft: "#08281F",
  surface: "#0B3027",
  surfaceAlt: "#104034",
  surfaceHi: "#164C3E",
  sheet: "#082A21",
  input: "#06241C",
  border: "rgba(244, 201, 93, 0.16)",
  borderStrong: "rgba(244, 201, 93, 0.42)",
  cream: "#FBF5E6",
  ink: "#06231C",
  text: "#F4EFE3",
  textMuted: "#A9C4B8",
  textDim: "#7D9C8E",
  gold: "#F4C95D",
  goldSoft: "#F9E3A6",
  goldDeep: "#C99A2E",
  cranberry: "#D7263D",
  cranberryDeep: "#9E1428",
  cranberrySoft: "#FF8C99",
  pine: "#2E8B6E",
  mint: "#8FE3C0",
  teal: "#3FB8A0",
  danger: "#FF8B8B",
  dangerBg: "#3A161C",
  warn: "#FFC069",
  warnBg: "#3B2A12",
  success: "#8FE3C0",
  successBg: "#0F3A2D",
  white: "#FFFFFF",
  black: "#000000",
  overlay: "rgba(1, 10, 8, 0.74)",
};

export const fonts = {
  display: Platform.select({
    ios: "Georgia",
    android: "serif",
    default: "Georgia, 'Cormorant Garamond', 'Times New Roman', serif",
  }) as string,
  body: Platform.select({
    ios: "System",
    android: "sans-serif",
    default: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  }) as string,
  mono: Platform.select({
    ios: "Menlo",
    android: "monospace",
    default: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  }) as string,
};

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
};

export const shadow = Platform.select({
  web: { boxShadow: "0 18px 40px rgba(0, 0, 0, 0.35)" } as object,
  default: {
    shadowColor: "#000000",
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
}) as object;
