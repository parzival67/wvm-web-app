export const SENSITIVITY_BY_RANGE: Record<number, { label: string; mgLsb: string; desc: string }> = {
  2: { label: "0.061 mg/LSB", mgLsb: "0.061", desc: "Ultra-high precision · Low vibration" },
  4: { label: "0.122 mg/LSB", mgLsb: "0.122", desc: "Industrial standard · Balanced dynamics" },
  8: { label: "0.244 mg/LSB", mgLsb: "0.244", desc: "High dynamic load · Heavy machinery" },
  16: { label: "0.488 mg/LSB", mgLsb: "0.488", desc: "Extreme shock range · Impact & presses" },
}

export const AXIS_OPTIONS = [
  { id: "X", label: "X-Axis", short: "X", title: "Transverse / Horizontal vibration axis" },
  { id: "Y", label: "Y-Axis", short: "Y", title: "Radial / Vertical vibration axis" },
  { id: "Z", label: "Z-Axis", short: "Z", title: "Axial / Thrust vibration axis (Default)" },
  { id: "ALL", label: "Tri-Axial", short: "ALL", title: "Simultaneous 3-Axis synchronous capture" },
]
