// ==========================================================
// ISOMETRIC DESIGN CONFIGURATION FOR FLEET 3D OVERVIEW
// ==========================================================

export interface Fleet3DConfigType {
  fontFamily: string
  tooltipFontFamily: string

  // Tile Geometry
  tileWidth: number
  tileHeight: number

  // Origin
  originX: number
  originY: number

  // Grid bounds & styling
  gridLineColor: string
  gridLineColorDark: string
  gridLineWidth: number
  gridBorderColor: string
  gridBorderWidth: number

  // Layout
  machineSpacing: number
  lineGap: number
  machinesPerRow: number

  // Hover & View Fitting
  hoverScale: number
  viewPadding: number

  // Machine Image Sizing & Anchoring
  machineWidth: number
  machineHeight: number
  machineAnchorYPercent: number

  // Coordinate Offsets
  machineGridUOffset: number
  machineGridVOffset: number
  machinePixelOffsetX: number
  machinePixelOffsetY: number

  // CSS Filters
  stateFilters: Record<string, string>
  stateFiltersLight: Record<string, string>
  stateFiltersDark: Record<string, string>

  // Status Badge & Pill Colors
  statusColors: Record<
    string,
    { bg: string; text: string; dot: string; border: string; darkBg: string }
  >

  // Platform Colors for 3D Isometric Base
  platformColorsLight: Record<
    string,
    { top: string; sideLeft: string; sideRight: string; stroke: string; glow: string; hasGlow: boolean }
  >
  platformColorsDark: Record<
    string,
    { top: string; sideLeft: string; sideRight: string; stroke: string; glow: string; hasGlow: boolean }
  >

  // Tooltip
  tooltipFontSize: number
  tooltipOffsetY: number
  tooltipArrowSize: number
  tooltipCornerRadius: number
  tooltipBgColor: string
  tooltipTextColor: string
}

export const FLEET_3D_CONFIG: Fleet3DConfigType = {
  fontFamily: "'Barlow Condensed', 'Noto Sans Mono', monospace, sans-serif",
  tooltipFontFamily: "'Noto Sans Mono', monospace, sans-serif",

  tileWidth: 140,
  tileHeight: 70,

  originX: 540,
  originY: 150,

  gridLineColor: "rgba(148, 163, 184, 0.32)",
  gridLineColorDark: "rgba(148, 163, 184, 0.38)",
  gridLineWidth: 1.0,
  gridBorderColor: "rgba(148, 163, 184, 0.4)",
  gridBorderWidth: 1.2,

  machineSpacing: 1.0,
  lineGap: 2.0,
  machinesPerRow: 8,

  hoverScale: 1.15,
  viewPadding: 75,

  machineWidth: 84,
  machineHeight: 84,
  machineAnchorYPercent: 0.22,

  machineGridUOffset: 0.5,
  machineGridVOffset: 0.5,
  machinePixelOffsetX: 0,
  machinePixelOffsetY: 0,

  stateFilters: {
    OK: "sepia(0.35) saturate(1.60) hue-rotate(85deg) brightness(1.05)",
    WARNING: "sepia(0.35) saturate(1.50) hue-rotate(10deg) brightness(1.05)",
    CRITICAL: "sepia(0.36) saturate(1.70) hue-rotate(325deg) brightness(1.03)",
    DISCONNECTED: "grayscale(1) contrast(0.85)",
  },

  stateFiltersLight: {
    // Light Mode: Clean mint-emerald tint with crisp contrast (no brownish sepia mud)
    OK: "sepia(0.18) saturate(2.4) hue-rotate(75deg) brightness(0.98) contrast(1.05)",
    WARNING: "sepia(0.20) saturate(1.8) hue-rotate(5deg) brightness(0.98) contrast(1.05)",
    CRITICAL: "sepia(0.22) saturate(2.0) hue-rotate(325deg) brightness(0.96) contrast(1.05)",
    DISCONNECTED: "grayscale(1) contrast(1.1) brightness(0.95)",
  },

  stateFiltersDark: {
    // Dark Mode: Soft pastel glow against pitch-black canvas
    OK: "sepia(0.35) saturate(1.60) hue-rotate(85deg) brightness(1.05)",
    WARNING: "sepia(0.35) saturate(1.50) hue-rotate(10deg) brightness(1.05)",
    CRITICAL: "sepia(0.36) saturate(1.70) hue-rotate(325deg) brightness(1.03)",
    DISCONNECTED: "grayscale(1) contrast(0.85)",
  },

  statusColors: {
    OK: {
      bg: "#ecfdf5",
      text: "#047857",
      dot: "#34d399",
      border: "#a7f3d0",
      darkBg: "rgba(16, 185, 129, 0.12)",
    },
    WARNING: {
      bg: "#fffbeb",
      text: "#b45309",
      dot: "#fbbf24",
      border: "#fde68a",
      darkBg: "rgba(245, 158, 11, 0.15)",
    },
    CRITICAL: {
      bg: "#fef2f2",
      text: "#dc2626",
      dot: "#f87171",
      border: "#fecaca",
      darkBg: "rgba(239, 68, 68, 0.15)",
    },
    DISCONNECTED: {
      bg: "#f1f5f9",
      text: "#64748b",
      dot: "#94a3b8",
      border: "#cbd5e1",
      darkBg: "rgba(148, 163, 184, 0.12)",
    },
  },

  // Clean architectural plinths: subtle status tinting, soft hairline precision outlines
  platformColorsLight: {
    OK: {
      top: "#f0fdf4",       // subtle clean mint surface
      sideLeft: "#dcfce7",  // shaded left facet
      sideRight: "#e8fdf0", // light right facet
      stroke: "rgba(16, 185, 129, 0.28)", // refined, subtle hairline outline
      glow: "transparent",
      hasGlow: false,
    },
    WARNING: {
      top: "#fffbeb",       // soft warm surface
      sideLeft: "#fef3c7",  // shaded amber facet
      sideRight: "#fef9c3", // light amber facet
      stroke: "rgba(217, 119, 6, 0.35)",  // refined warm hairline outline
      glow: "transparent",
      hasGlow: false,
    },
    CRITICAL: {
      top: "#fef2f2",       // soft rose surface
      sideLeft: "#fee2e2",  // shaded rose facet
      sideRight: "#ffe4e6", // light rose facet
      stroke: "rgba(225, 29, 72, 0.35)",  // refined soft rose hairline outline
      glow: "transparent",
      hasGlow: false,
    },
    DISCONNECTED: {
      top: "#f8fafc",       // crisp light slate
      sideLeft: "#e2e8f0",  // shaded facet
      sideRight: "#f1f5f9", // light facet
      stroke: "rgba(148, 163, 184, 0.25)",// subtle neutral hairline
      glow: "transparent",
      hasGlow: false,
    },
  },

  platformColorsDark: {
    OK: {
      top: "#101e19",
      sideLeft: "#091410",
      sideRight: "#0d1a15",
      stroke: "rgba(52, 211, 153, 0.25)",
      glow: "transparent",
      hasGlow: false,
    },
    WARNING: {
      top: "#21190c",
      sideLeft: "#150f06",
      sideRight: "#1c140a",
      stroke: "rgba(245, 158, 11, 0.35)",
      glow: "transparent",
      hasGlow: false,
    },
    CRITICAL: {
      top: "#241015",
      sideLeft: "#17080b",
      sideRight: "#1e0d11",
      stroke: "rgba(244, 63, 94, 0.35)",
      glow: "transparent",
      hasGlow: false,
    },
    DISCONNECTED: {
      top: "#162030",
      sideLeft: "#0d1420",
      sideRight: "#111a27",
      stroke: "rgba(148, 163, 184, 0.18)",
      glow: "transparent",
      hasGlow: false,
    },
  },

  tooltipFontSize: 12.5,
  tooltipOffsetY: 22,
  tooltipArrowSize: 5,
  tooltipCornerRadius: 0,
  tooltipBgColor: "#090d16",
  tooltipTextColor: "#ffffff",
}
