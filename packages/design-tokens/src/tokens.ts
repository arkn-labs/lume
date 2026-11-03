// Gerado por scripts/generate.ts a partir de apps/web/src/app/globals.css. Não edite.
export const tokens = {
  "colors": {
    "light": {
      "background": "#FCFDFE",
      "foreground": "#121A26",
      "canvas": "#F1F4F8",
      "pane": "#F9FBFD",
      "panel": "#E6EBF1",
      "card": "#FFFFFF",
      "cardForeground": "#121A26",
      "popover": "#FFFFFF",
      "popoverForeground": "#121A26",
      "brand": "#1764D2",
      "brandForeground": "#FFFFFF",
      "brandInk": "#1452AE",
      "brandSoft": "rgba(23, 100, 210, 0.09)",
      "primary": "#121A26",
      "primaryForeground": "#F9FBFD",
      "secondary": "#EDF1F6",
      "secondaryForeground": "#121A26",
      "muted": "#EDF1F6",
      "mutedForeground": "#5D6979",
      "subtleForeground": "#677283",
      "accent": "rgba(18, 26, 38, 0.045)",
      "selected": "rgba(18, 26, 38, 0.07)",
      "destructive": "#B3261E",
      "borderStrong": "rgba(18, 26, 38, 0.16)",
      "line": "rgba(18, 26, 38, 0.14)",
      "border": "rgba(18, 26, 38, 0.09)",
      "input": "rgba(18, 26, 38, 0.16)",
      "ring": "#4A8BE0",
      "overlay": "#121A26"
    },
    "dark": {
      "background": "#161616",
      "foreground": "#ECECEC",
      "canvas": "#0F0F0F",
      "pane": "#191919",
      "panel": "#262626",
      "card": "#1C1C1C",
      "cardForeground": "#ECECEC",
      "popover": "#1C1C1C",
      "popoverForeground": "#ECECEC",
      "brand": "#6AA8F0",
      "brandForeground": "#0A0A0A",
      "brandInk": "#8EBDF4",
      "brandSoft": "rgba(106, 168, 240, 0.16)",
      "primary": "#F2F2F2",
      "primaryForeground": "#161616",
      "secondary": "#262626",
      "secondaryForeground": "#ECECEC",
      "muted": "#262626",
      "mutedForeground": "#A1A1A1",
      "subtleForeground": "#8C8C8C",
      "accent": "rgba(255, 255, 255, 0.05)",
      "selected": "rgba(255, 255, 255, 0.085)",
      "destructive": "#FF9C94",
      "borderStrong": "rgba(255, 255, 255, 0.14)",
      "line": "rgba(255, 255, 255, 0.12)",
      "border": "rgba(255, 255, 255, 0.08)",
      "input": "rgba(255, 255, 255, 0.14)",
      "ring": "#6AA8F0",
      "overlay": "#000000"
    }
  },
  "radii": {
    "sm": 10,
    "md": 12,
    "lg": 18,
    "xl": 24,
    "xxxl": 28
  }
} as const;

export type ColorScheme = keyof typeof tokens.colors;
export type ColorToken = keyof typeof tokens.colors.light;
