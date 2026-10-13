import React, { useEffect, useRef, useState, useMemo } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import {
  Loader2,
  LayoutGrid,
  Box,
  Activity,
  GripHorizontal,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import { WaterfallCrossSection2D } from "./WaterfallCrossSection2D"
import { Slider } from "@/components/ui/slider"

function interpolateFreqAmp(freqs: number[], mags: number[], targetFreq: number): number {
  if (!freqs || freqs.length === 0 || !mags || mags.length === 0) return 0
  if (targetFreq <= freqs[0]) return mags[0] ?? 0
  if (targetFreq >= freqs[freqs.length - 1]) return mags[mags.length - 1] ?? 0
  for (let k = 0; k < freqs.length - 1; k++) {
    if (targetFreq >= freqs[k] && targetFreq <= freqs[k + 1]) {
      const f0 = freqs[k]
      const f1 = freqs[k + 1]
      const frac = (targetFreq - f0) / (f1 - f0 || 1)
      const m0 = mags[k] ?? 0
      const m1 = mags[k + 1] ?? 0
      return m0 + (m1 - m0) * frac
    }
  }
  return 0
}

export type WaterfallStyle = "ribbons" | "lines" | "surface" | "wireframe"
export type ColormapTheme = "turbo" | "viridis" | "magma" | "neon" | "mono"
export type CameraPreset = "iso" | "front" | "top" | "side"
export type AmplitudeScale = "linear" | "sqrt" | "log"
export type ViewSplitMode = "split" | "3d" | "2d"

export interface WaterfallSlice {
  checkpointId: number
  timestamp?: string | null
  label: string
  subLabel?: string
  frequencies: number[]
  magnitudes: number[]
  rms?: number | null
  dominantFreq?: number | null
  isBase?: boolean
}

export interface Waterfall3DPlotProps {
  slices: WaterfallSlice[]
  loading?: boolean
  loadingMessage?: string
  style?: WaterfallStyle
  colormap?: ColormapTheme
  heightScale?: number
  freqMin?: number
  freqMax?: number
  hpCutoffFreq?: number
  maxFreqCutoff?: number
  ampScale?: AmplitudeScale
  unitSuffix?: string
  isDark?: boolean
  cameraPreset?: CameraPreset
  autoRotate?: boolean
  selectedSliceIndex?: number | null
  onSelectSliceIndex?: (idx: number | null) => void
  hoveredIndex?: number | null
  onHoverIndex?: (idx: number | null) => void
  viewMode?: ViewSplitMode
  onChangeViewMode?: (mode: ViewSplitMode) => void
}

// -------------------------------------------------------------
// Scientific Colormaps (Harmonized for Dark & Light Themes)
// -------------------------------------------------------------
const COLORMAPS_DARK: Record<ColormapTheme, { name: string; stops: [number, string][] }> = {
  neon: {
    name: "Clean Neon Blue Light",
    stops: [
      [0.0, "#0f3a68"],  // Healthy visible slate-blue base (not dark/black)
      [0.2, "#0284c7"],  // Vivid sky blue
      [0.45, "#38bdf8"], // Luminous cyan-blue
      [0.7, "#67e8f9"],
      [0.88, "#bae6fd"],
      [1.0, "#ffffff"],  // Luminous Peak White
    ],
  },
  mono: {
    name: "Monochrome Black & White",
    stops: [
      [0.0, "#334155"],  // Slate 700 (solid visible tone, not pitch black)
      [0.25, "#64748b"],
      [0.5, "#94a3b8"],
      [0.75, "#cbd5e1"],
      [1.0, "#ffffff"],  // Pure Crisp White peak
    ],
  },
  magma: {
    name: "Scientific Thermal",
    stops: [
      [0.0, "#3b0764"],  // Visible purple (not murky black)
      [0.2, "#701a75"],
      [0.45, "#be123c"],
      [0.7, "#f97316"],
      [0.88, "#facc15"],
      [1.0, "#fef08a"],
    ],
  },
  viridis: {
    name: "Viridis",
    stops: [
      [0.0, "#064e3b"],  // Visible emerald base (not pitch teal)
      [0.25, "#059669"],
      [0.5, "#0d9488"],
      [0.75, "#10b981"],
      [1.0, "#fde047"],
    ],
  },
  turbo: {
    name: "Turbo Spectrum",
    stops: [
      [0.0, "#1e3a8a"],  // Visible navy base (not murky black)
      [0.2, "#2563eb"],
      [0.45, "#06b6d4"],
      [0.7, "#10b981"],
      [0.88, "#f59e0b"],
      [1.0, "#ef4444"],
    ],
  },
}

const COLORMAPS_LIGHT: Record<ColormapTheme, { name: string; stops: [number, string][] }> = {
  neon: {
    name: "Clean Precision Blue",
    stops: [
      [0.0, "#0284c7"],  // Vivid sky azure base (clean, vibrant, easily visible on light stage)
      [0.2, "#0ea5e9"],  // Electric cyan-blue
      [0.4, "#2563eb"],  // Bright royal blue
      [0.65, "#1d4ed8"], // Deep royal blue
      [0.85, "#4338ca"], // Indigo
      [1.0, "#1e1b4b"],  // Deepest obsidian navy peak (maximum contrast & punch against light background)
    ],
  },
  turbo: {
    name: "Turbo Spectrum",
    stops: [
      [0.0, "#2563eb"],  // Rich royal blue base (not dark sludge)
      [0.2, "#06b6d4"],  // Bright cyan
      [0.4, "#10b981"],  // Emerald green
      [0.6, "#f59e0b"],  // Warm amber yellow
      [0.8, "#ea580c"],  // Vivid flame orange
      [1.0, "#dc2626"],  // Pure crimson red peak
    ],
  },
  viridis: {
    name: "Viridis",
    stops: [
      [0.0, "#4338ca"],  // Indigo purple base
      [0.25, "#0284c7"], // Ocean blue
      [0.5, "#0d9488"],  // Emerald teal
      [0.75, "#16a34a"], // Vivid green
      [1.0, "#d97706"],  // Warm golden amber peak
    ],
  },
  magma: {
    name: "Scientific Thermal",
    stops: [
      [0.0, "#581c87"],  // Deep violet base
      [0.25, "#9d174d"], // Vivid magenta rose
      [0.5, "#e11d48"],  // Crimson red
      [0.75, "#ea580c"], // Warm flame orange
      [1.0, "#d97706"],  // Warm golden amber peak
    ],
  },
  mono: {
    name: "Monochrome Black & Slate",
    stops: [
      [0.0, "#94a3b8"],  // Slate 400 base
      [0.25, "#64748b"], // Slate 500
      [0.5, "#475569"],  // Slate 600
      [0.75, "#1e293b"], // Slate 800
      [1.0, "#020617"],  // Deep obsidian black peak
    ],
  },
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "")
  const r = parseInt(clean.substring(0, 2), 16) / 255
  const g = parseInt(clean.substring(2, 4), 16) / 255
  const b = parseInt(clean.substring(4, 6), 16) / 255
  return [r, g, b]
}

function getColormapColor(t: number, theme: ColormapTheme, isDark: boolean = true): THREE.Color {
  const clamped = Math.max(0, Math.min(1, t))
  const cmMap = isDark ? COLORMAPS_DARK : COLORMAPS_LIGHT
  const stops = cmMap[theme]?.stops || cmMap.neon.stops

  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]
    const [t1, c1] = stops[i + 1]
    if (clamped >= t0 && clamped <= t1) {
      const f = (clamped - t0) / (t1 - t0)
      const rgb0 = hexToRgb(c0)
      const rgb1 = hexToRgb(c1)
      const r = rgb0[0] + (rgb1[0] - rgb0[0]) * f
      const g = rgb0[1] + (rgb1[1] - rgb0[1]) * f
      const b = rgb0[2] + (rgb1[2] - rgb0[2]) * f
      return new THREE.Color(r, g, b)
    }
  }
  const lastRgb = hexToRgb(stops[stops.length - 1][1])
  return new THREE.Color(lastRgb[0], lastRgb[1], lastRgb[2])
}

// -------------------------------------------------------------
// Pure Scientific 2D Text Sprite Generator (High-DPI Vector Crisp, Zero-Blur)
// -------------------------------------------------------------
interface TextSpriteOptions {
  text: string
  color?: string
  fontSize?: number
  scale?: number
  fontWeight?: string
  isBadge?: boolean
  badgeBg?: string
  badgeBorder?: string
  isDark?: boolean
}

function makeTextSprite(options: TextSpriteOptions): THREE.Sprite {
  const {
    text,
    color,
    fontSize = 26,
    scale = 0.85,
    fontWeight = "500",
    isBadge = false,
    badgeBg = "rgba(10, 16, 28, 0.88)",
    badgeBorder = "rgba(56, 189, 248, 0.45)",
    isDark = true,
  } = options

  const defaultColor = isDark ? "#cbd5e1" : "#1e293b"
  const textColor = color || defaultColor

  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) return new THREE.Sprite()

  const font = `${fontWeight} ${fontSize}px "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
  ctx.font = font
  const metrics = ctx.measureText(text)
  const textWidth = Math.ceil(metrics.width)

  const padX = isBadge ? 18 : 8
  const padY = isBadge ? 10 : 4
  const cssWidth = textWidth + padX * 2
  const cssHeight = fontSize + padY * 2

  // 3x DPR for ultra-crisp, high-DPI rendering in 3D WebGL without pixelation
  const dpr = 3
  canvas.width = Math.ceil(cssWidth * dpr)
  canvas.height = Math.ceil(cssHeight * dpr)
  ctx.scale(dpr, dpr)

  if (isBadge) {
    // Crisp rounded pill badge with subtle glassmorphic outline
    const radius = 6
    ctx.fillStyle = badgeBg
    ctx.strokeStyle = badgeBorder
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(1, 1, cssWidth - 2, cssHeight - 2, radius)
    ctx.fill()
    ctx.stroke()
  } else {
    // Subtle crisp outline for pure text contrast without muddy shadow blur
    ctx.font = font
    ctx.textBaseline = "middle"
    ctx.textAlign = "center"
    ctx.lineWidth = 2.5
    ctx.strokeStyle = isDark ? "rgba(6, 10, 18, 0.85)" : "rgba(255, 255, 255, 0.95)"
    ctx.strokeText(text, cssWidth / 2, cssHeight / 2)
  }

  ctx.font = font
  ctx.textBaseline = "middle"
  ctx.textAlign = "center"
  ctx.fillStyle = textColor
  ctx.fillText(text, cssWidth / 2, cssHeight / 2)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })

  const sprite = new THREE.Sprite(material)
  const aspect = cssWidth / cssHeight
  const height3D = scale
  const width3D = height3D * aspect
  sprite.scale.set(width3D, height3D, 1)
  sprite.renderOrder = isBadge ? 70 : 50
  return sprite
}

export const Waterfall3DPlot: React.FC<Waterfall3DPlotProps> = ({
  slices = [],
  loading = false,
  loadingMessage = "Loading FFT spectra...",
  style = "ribbons",
  colormap = "neon",
  heightScale = 1.2,
  freqMin = 0,
  freqMax = 1000,
  hpCutoffFreq = 2.0,
  maxFreqCutoff,
  ampScale = "linear",
  unitSuffix = "mm/s",
  isDark = true,
  cameraPreset = "iso",
  autoRotate = false,
  selectedSliceIndex = null,
  onSelectSliceIndex,
  hoveredIndex = null,
  onHoverIndex,
  viewMode = "split",
  onChangeViewMode,
}) => {
  const mountRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const meshGroupRef = useRef<THREE.Group | null>(null)
  const textGroupRef = useRef<THREE.Group | null>(null)
  const highlightGroupRef = useRef<THREE.Group | null>(null)
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster())
  const mouseRef = useRef<THREE.Vector2>(new THREE.Vector2())

  const dragStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const dragButtonRef = useRef<number>(0)
  const isPointerDownRef = useRef<boolean>(false)

  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null)
  const activeCameraRef = useRef<THREE.Camera | null>(null)
  const isOrthoCameraRef = useRef<boolean>(false)

  const [isOrthoCamera, setIsOrthoCamera] = useState<boolean>(false)

  const switchToPerspective = () => {
    const ortho = orthoCameraRef.current
    const persp = cameraRef.current
    const controls = controlsRef.current
    if (!ortho || !persp || !controls || !isOrthoCameraRef.current) return

    // Calculate direction vector from target to orthographic camera
    const dir = new THREE.Vector3().subVectors(ortho.position, controls.target).normalize()
    if (dir.lengthSq() < 0.0001) {
      dir.set(0, 1, 0.001).normalize()
    }

    if (Math.abs(dir.y) > 0.98) {
      persp.up.set(0, 0, -1)
    } else {
      persp.up.set(0, 1, 0)
    }

    const dist = 48
    persp.position.copy(controls.target).addScaledVector(dir, dist)
    persp.lookAt(controls.target)
    persp.updateProjectionMatrix()

    controls.object = persp
    controls.update()

    activeCameraRef.current = persp
    isOrthoCameraRef.current = false
    setIsOrthoCamera(false)
  }

  const switchToOrthographic = () => {
    const persp = cameraRef.current
    const ortho = orthoCameraRef.current
    const controls = controlsRef.current
    const container = mountRef.current
    if (!persp || !ortho || !controls || !container) return

    const w = container.clientWidth || 800
    const h = container.clientHeight || 450
    const aspect = w / h
    const fSize = 38

    ortho.left = (-fSize * aspect) / 2
    ortho.right = (fSize * aspect) / 2
    ortho.top = fSize / 2
    ortho.bottom = -fSize / 2
    ortho.near = 0.1
    ortho.far = 400
    ortho.zoom = 1

    // Maintain exact same viewing angle from perspective camera
    const dir = new THREE.Vector3().subVectors(persp.position, controls.target).normalize()
    if (dir.lengthSq() < 0.0001) {
      dir.set(0.6, 0.45, 0.65).normalize()
    }

    ortho.position.copy(controls.target).addScaledVector(dir, 50)
    ortho.up.copy(persp.up)
    ortho.lookAt(controls.target)
    ortho.updateProjectionMatrix()

    controls.object = ortho
    controls.update()

    activeCameraRef.current = ortho
    isOrthoCameraRef.current = true
    setIsOrthoCamera(true)
  }

  const toggleOrthoPersp = () => {
    if (isOrthoCameraRef.current) {
      switchToPerspective()
    } else {
      switchToOrthographic()
    }
  }

  const [internalHoveredIdx, setInternalHoveredIdx] = useState<number | null>(null)
  const effectiveHoveredIdx =
    hoveredIndex !== undefined && hoveredIndex !== null ? hoveredIndex : internalHoveredIdx
  const setInternalHoveredIdxRef = useRef(setInternalHoveredIdx)
  setInternalHoveredIdxRef.current = setInternalHoveredIdx

  const [crossSectionFreq, setCrossSectionFreq] = useState<number>(50)
  const [showCrossSliceSlider, setShowCrossSliceSlider] = useState<boolean>(true)

  const fMin = Math.max(0, freqMin ?? 0)
  const fMax = Math.max(fMin + 1, freqMax ?? maxFreqCutoff ?? 1000)

  const sanitizedSlicesRef = useRef<WaterfallSlice[]>([])
  const freqMinRef = useRef<number>(fMin)
  const freqMaxRef = useRef<number>(fMax)
  const handleSelectSliceRef = useRef<(idx: number | null) => void>(() => {})
  const onHoverIndexRef = useRef<((idx: number | null) => void) | undefined>(undefined)
  const boxDimsRef = useRef({ width: 34, depth: 28, height: 16, numSlices: 0 })

  const [internalViewMode, setInternalViewMode] = useState<ViewSplitMode>(viewMode)
  const activeViewMode = onChangeViewMode ? viewMode : internalViewMode
  const setViewMode = (mode: ViewSplitMode) => {
    setInternalViewMode(mode)
    onChangeViewMode?.(mode)
  }

  // Resizable Splitter State between 3D Viewport & 2D Cross-Section Viewport
  const [splitTopPercent, setSplitTopPercent] = useState<number>(65)
  const [, setIsDraggingSplitter] = useState<boolean>(false)
  const splitContainerRef = useRef<HTMLDivElement>(null)

  const handleSplitterDragStart = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingSplitter(true)

    const onMove = (moveEv: MouseEvent) => {
      if (!splitContainerRef.current) return
      const rect = splitContainerRef.current.getBoundingClientRect()
      const totalH = rect.height
      if (totalH <= 0) return

      const offsetY = moveEv.clientY - rect.top
      // Strictly enforced min heights: 3D min 250px, 2D min 180px
      const minTopPx = 250
      const minBottomPx = 180

      const clampedY = Math.max(minTopPx, Math.min(totalH - minBottomPx, offsetY))
      const nextPct = (clampedY / totalH) * 100
      setSplitTopPercent(nextPct)
    }

    const onUp = () => {
      setIsDraggingSplitter(false)
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }

    document.body.style.cursor = "row-resize"
    document.body.style.userSelect = "none"
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
  }

  const [activeSliceIdx, setActiveSliceIdx] = useState<number>(() => {
    if (selectedSliceIndex != null) return selectedSliceIndex
    return slices.length > 0 ? slices.length - 1 : 0
  })

  // Synchronize external selectedSliceIndex
  useEffect(() => {
    if (selectedSliceIndex != null && selectedSliceIndex >= 0 && selectedSliceIndex < slices.length) {
      setActiveSliceIdx(selectedSliceIndex)
    } else if (slices.length > 0 && (activeSliceIdx < 0 || activeSliceIdx >= slices.length)) {
      setActiveSliceIdx(slices.length - 1)
    }
  }, [selectedSliceIndex, slices.length, activeSliceIdx])

  const handleSelectSlice = (idx: number | null) => {
    if (idx != null) setActiveSliceIdx(idx)
    onSelectSliceIndex?.(idx)
  }

  handleSelectSliceRef.current = handleSelectSlice
  onHoverIndexRef.current = onHoverIndex
  freqMinRef.current = fMin
  freqMaxRef.current = fMax

  // -------------------------------------------------------------
  // Filter and Sanitize Slices: Filter to [fMin, fMax] with DC / HP cutoff
  // -------------------------------------------------------------
  const sanitizedSlices = useMemo(() => {
    return slices.map((s) => {
      const freqs: number[] = []
      const mags: number[] = []
      for (let i = 0; i < s.frequencies.length; i++) {
        const f = s.frequencies[i]
        if (f >= fMin && f <= fMax) {
          const rawM = Math.max(0, s.magnitudes[i] ?? 0)
          const m = (hpCutoffFreq > 0 && f < hpCutoffFreq) ? 0 : rawM
          freqs.push(f)
          mags.push(m)
        }
      }
      return {
        ...s,
        frequencies: freqs,
        magnitudes: mags,
      }
    })
  }, [slices, fMin, fMax, hpCutoffFreq])

  sanitizedSlicesRef.current = sanitizedSlices
  boxDimsRef.current.numSlices = sanitizedSlices.length
  const totalSlices = sanitizedSlices.length

  // Global maximum amplitude across all sanitized slices
  const globalMaxAmp = useMemo(() => {
    let mx = 1e-6
    sanitizedSlices.forEach((s) => {
      s.magnitudes.forEach((m) => {
        if (m > mx) mx = m
      })
    })
    return mx
  }, [sanitizedSlices])

  // Amplitude scaling function
  const scaleAmpRatio = useMemo(() => {
    return (m: number): number => {
      if (globalMaxAmp <= 0 || m <= 0) return 0
      const ratio = Math.max(0, Math.min(1, m / globalMaxAmp))
      if (ampScale === "sqrt") return Math.sqrt(ratio)
      if (ampScale === "log") {
        const db = 20 * Math.log10(ratio + 1e-3)
        return Math.max(0, Math.min(1, (db + 40) / 40))
      }
      return ratio
    }
  }, [globalMaxAmp, ampScale])

  const scaleAmpRatioRef = useRef(scaleAmpRatio)
  scaleAmpRatioRef.current = scaleAmpRatio

  const styleRef = useRef(style)
  styleRef.current = style


  // -------------------------------------------------------------
  // Three.js Mount & Animation Loop
  // -------------------------------------------------------------
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const width = container.clientWidth || 800
    const height = container.clientHeight || 450

    // 1. Scene
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(isDark ? "#060a14" : "#ffffff")
    sceneRef.current = scene

    // 2. Camera (Tuned near/far ratio to maximize 24-bit Z-buffer precision & eliminate Z-fighting)
    const camera = new THREE.PerspectiveCamera(38, width / height, 1.0, 300)
    camera.position.set(30, 22, 34)
    cameraRef.current = camera

    const fSize = 38
    const aspect = width / height
    const orthoCamera = new THREE.OrthographicCamera(
      (-fSize * aspect) / 2,
      (fSize * aspect) / 2,
      fSize / 2,
      -fSize / 2,
      0.1,
      400
    )
    orthoCamera.position.set(32, 24, 34)
    orthoCamera.lookAt(0, 4, 0)
    orthoCameraRef.current = orthoCamera

    activeCameraRef.current = camera
    isOrthoCameraRef.current = false
    setIsOrthoCamera(false)

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = false
    container.replaceChildren(renderer.domElement)
    rendererRef.current = renderer

    // 4. Smooth OrbitControls (Lower damping for buttery cinematic rotation, bounded polar angle)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controls.target.set(0, 4, 0)
    controls.maxPolarAngle = Math.PI / 2 - 0.02 // Prevent dipping below ground plane
    controls.minDistance = 10
    controls.maxDistance = 150
    controls.rotateSpeed = 0.85
    controls.zoomSpeed = 0.85
    controls.panSpeed = 0.85
    controlsRef.current = controls

    // 5. Lighting (Balanced ambient and directional fill)
    const ambientLight = new THREE.AmbientLight(isDark ? 0xb0c4de : 0xffffff, isDark ? 0.95 : 1.2)
    scene.add(ambientLight)

    const dirLight1 = new THREE.DirectionalLight(0xffffff, isDark ? 1.0 : 1.2)
    dirLight1.position.set(25, 45, 25)
    scene.add(dirLight1)

    const dirLight2 = new THREE.DirectionalLight(0x7dd3fc, isDark ? 0.5 : 0.4)
    dirLight2.position.set(-25, 25, -25)
    scene.add(dirLight2)

    // 6. Geometry Groups
    const meshGroup = new THREE.Group()
    scene.add(meshGroup)
    meshGroupRef.current = meshGroup

    const textGroup = new THREE.Group()
    scene.add(textGroup)
    textGroupRef.current = textGroup

    const highlightGroup = new THREE.Group()
    scene.add(highlightGroup)
    highlightGroupRef.current = highlightGroup

    // 7. Render Loop
    let animId = 0
    const animate = () => {
      animId = requestAnimationFrame(animate)
      if (controlsRef.current) {
        controlsRef.current.autoRotate = autoRotate
        controlsRef.current.autoRotateSpeed = 1.0
        controlsRef.current.update()
      }
      const currentCam = activeCameraRef.current || camera
      renderer.render(scene, currentCam)
    }
    animate()

    // 8. Canvas Pointer Interactivity (Effortless Multi-Slice Hover & Selection)
    raycasterRef.current.params.Line = { threshold: 1.5 }

    const getIntersectedSlice = (e: MouseEvent): { sliceIdx: number; hitPoint: THREE.Vector3 } | null => {
      const currentCam = activeCameraRef.current || cameraRef.current
      if (!mountRef.current || !currentCam || !meshGroupRef.current) return null
      const rect = mountRef.current.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top

      mouseRef.current.x = (mouseX / rect.width) * 2 - 1
      mouseRef.current.y = -(mouseY / rect.height) * 2 + 1

      raycasterRef.current.setFromCamera(mouseRef.current, currentCam)
      const ray = raycasterRef.current.ray
      const camera = currentCam
      const { depth, width, height, numSlices } = boxDimsRef.current
      const slicesList = sanitizedSlicesRef.current
      const scaleAmp = scaleAmpRatioRef.current
      const fMinVal = freqMinRef.current
      const fMaxVal = freqMaxRef.current
      const activeStyle = styleRef.current

      // 1. Direct hit on continuous 3D surface mesh (surface / wireframe styles)
      if (activeStyle === "surface" || activeStyle === "wireframe") {
        const intersects = raycasterRef.current.intersectObjects(meshGroupRef.current.children, true)
        for (const hit of intersects) {
          if (hit.object.userData?.isSurface && numSlices > 1) {
            const zFrac = (hit.point.z / depth) + 0.5
            const calcIdx = Math.round(zFrac * (numSlices - 1))
            const clamped = Math.max(0, Math.min(numSlices - 1, calcIdx))
            return { sliceIdx: clamped, hitPoint: hit.point }
          }
        }
      }

      // 2. High-precision Screen-Space Curve Ray-Intersection (Cascading Ribbons)
      // Eliminates perspective floor offset and foreground wall-occlusion bugs
      if (numSlices > 0 && slicesList.length > 0) {
        if (Math.abs(ray.direction.z) > 1e-4) {
          let bestRidgeSliceIdx: number | null = null
          let minRidgeDistPx = Infinity
          let bestRidgeHitPoint: THREE.Vector3 | null = null

          let bestWallSliceIdx: number | null = null
          let minWallT = Infinity
          let bestWallHitPoint: THREE.Vector3 | null = null

          let bestFloorSliceIdx: number | null = null
          let minFloorDistPx = Infinity
          let bestFloorHitPoint: THREE.Vector3 | null = null

          for (let sIdx = 0; sIdx < numSlices; sIdx++) {
            const slice = slicesList[sIdx]
            if (!slice) continue

            const zPos = numSlices > 1 ? (sIdx / (numSlices - 1) - 0.5) * depth : 0
            const t = (zPos - ray.origin.z) / ray.direction.z
            if (t <= 0) continue

            const px = ray.origin.x + t * ray.direction.x
            const py = ray.origin.y + t * ray.direction.y

            if (Math.abs(px) > width / 2 + 1.5) continue

            const normFreq = Math.max(0, Math.min(1, (px + width / 2) / width))
            const targetFreq = fMinVal + normFreq * (fMaxVal - fMinVal)
            const amp = interpolateFreqAmp(slice.frequencies, slice.magnitudes, targetFreq)
            const normAmp = scaleAmp(amp)
            const curveHeight = normAmp * height

            // A. Screen-space pixel distance to the slice's top ridge curve
            const ptCurve = new THREE.Vector3(px, curveHeight, zPos)
            const projCurve = ptCurve.clone().project(camera)
            if (projCurve.z < 1.0) {
              const scX = ((projCurve.x + 1) / 2) * rect.width
              const scY = ((-projCurve.y + 1) / 2) * rect.height
              const dPx = Math.hypot(scX - mouseX, scY - mouseY)
              if (dPx < minRidgeDistPx) {
                minRidgeDistPx = dPx
                bestRidgeSliceIdx = sIdx
                bestRidgeHitPoint = ptCurve
              }
            }

            // B. Direct penetration through slice wall body (between floor and peak curve)
            if (py >= -0.15 && py <= curveHeight + 0.25) {
              if (t < minWallT) {
                minWallT = t
                bestWallSliceIdx = sIdx
                bestWallHitPoint = new THREE.Vector3(px, Math.max(0, py), zPos)
              }
            }

            // C. Screen-space pixel distance to the slice baseline on the floor
            const ptBase = new THREE.Vector3(px, 0, zPos)
            const projBase = ptBase.clone().project(camera)
            if (projBase.z < 1.0) {
              const scX = ((projBase.x + 1) / 2) * rect.width
              const scY = ((-projBase.y + 1) / 2) * rect.height
              const dPx = Math.hypot(scX - mouseX, scY - mouseY)
              if (dPx < minFloorDistPx) {
                minFloorDistPx = dPx
                bestFloorSliceIdx = sIdx
                bestFloorHitPoint = ptBase
              }
            }
          }

          // Priority 1: Pointer is directly near or on a slice's ridge line (26px screen threshold)
          if (minRidgeDistPx <= 26 && bestRidgeSliceIdx != null && bestRidgeHitPoint != null) {
            return { sliceIdx: bestRidgeSliceIdx, hitPoint: bestRidgeHitPoint }
          }

          // Priority 2: Pointer penetrates the visible front-most wall of a slice
          if (bestWallSliceIdx != null && bestWallHitPoint != null) {
            return { sliceIdx: bestWallSliceIdx, hitPoint: bestWallHitPoint }
          }

          // Priority 3: Pointer is near the floor baseline/track of a slice (20px screen threshold)
          if (minFloorDistPx <= 20 && bestFloorSliceIdx != null && bestFloorHitPoint != null) {
            return { sliceIdx: bestFloorSliceIdx, hitPoint: bestFloorHitPoint }
          }

          // Priority 4: Wider ridge curve lock in open space (up to 42px screen threshold)
          if (minRidgeDistPx <= 42 && bestRidgeSliceIdx != null && bestRidgeHitPoint != null) {
            return { sliceIdx: bestRidgeSliceIdx, hitPoint: bestRidgeHitPoint }
          }
        } else if (Math.abs(ray.direction.x) > 1e-4) {
          // Side camera angle fallback
          const t = (0 - ray.origin.x) / ray.direction.x
          const hitZ = ray.origin.z + t * ray.direction.z
          const zFrac = hitZ / depth + 0.5
          const sIdx = Math.max(0, Math.min(numSlices - 1, Math.round(zFrac * (numSlices - 1))))
          return { sliceIdx: sIdx, hitPoint: new THREE.Vector3(0, 0, hitZ) }
        }
      }

      return null
    }

    const handlePointerDown = (e: MouseEvent) => {
      isPointerDownRef.current = true
      dragStartPosRef.current = { x: e.clientX, y: e.clientY }
      dragButtonRef.current = e.button
    }

    const handlePointerUp = (e: MouseEvent) => {
      isPointerDownRef.current = false
      const dist = Math.hypot(e.clientX - dragStartPosRef.current.x, e.clientY - dragStartPosRef.current.y)
      // Only select if it was a distinct click, NOT a camera rotation drag
      if (dist < 5) {
        const result = getIntersectedSlice(e)
        if (result != null) {
          handleSelectSliceRef.current(result.sliceIdx)
        }
      }
    }

    const handlePointerMove = (e: MouseEvent) => {
      if (!mountRef.current) return
      // When dragging to rotate camera orbit, bypass heavy raycasting for 60fps smoothness
      if (isPointerDownRef.current) {
        return
      }

      const result = getIntersectedSlice(e)
      const activeSlices = sanitizedSlicesRef.current

      if (result != null && activeSlices[result.sliceIdx]) {
        setInternalHoveredIdxRef.current(result.sliceIdx)
        onHoverIndexRef.current?.(result.sliceIdx)
        mountRef.current.style.cursor = "pointer"
      } else {
        setInternalHoveredIdxRef.current(null)
        onHoverIndexRef.current?.(null)
        if (mountRef.current) {
          mountRef.current.style.cursor = "grab"
        }
      }
    }

    const handlePointerLeave = () => {
      isPointerDownRef.current = false
      setInternalHoveredIdxRef.current(null)
      onHoverIndexRef.current?.(null)
    }

    const domEl = renderer.domElement
    domEl.addEventListener("pointerdown", handlePointerDown)
    domEl.addEventListener("pointerup", handlePointerUp)
    domEl.addEventListener("pointermove", handlePointerMove)
    domEl.addEventListener("pointerleave", handlePointerLeave)

    // 9. Resize Observer
    const handleResize = () => {
      if (!container || !rendererRef.current) return
      const w = container.clientWidth
      const h = container.clientHeight
      if (w <= 0 || h <= 0) return
      if (cameraRef.current) {
        cameraRef.current.aspect = w / h
        cameraRef.current.updateProjectionMatrix()
      }
      if (orthoCameraRef.current) {
        const aspect = w / h
        const fSize = 38
        orthoCameraRef.current.left = (-fSize * aspect) / 2
        orthoCameraRef.current.right = (fSize * aspect) / 2
        orthoCameraRef.current.top = fSize / 2
        orthoCameraRef.current.bottom = -fSize / 2
        orthoCameraRef.current.updateProjectionMatrix()
      }
      rendererRef.current.setSize(w, h)
    }
    const observer = new ResizeObserver(handleResize)
    observer.observe(container)

    return () => {
      domEl.removeEventListener("pointerdown", handlePointerDown)
      domEl.removeEventListener("pointerup", handlePointerUp)
      domEl.removeEventListener("pointermove", handlePointerMove)
      domEl.removeEventListener("pointerleave", handlePointerLeave)
      cancelAnimationFrame(animId)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      orthoCameraRef.current = null
    }
  }, [isDark])

  // -------------------------------------------------------------
  // Camera Preset Updates
  // -------------------------------------------------------------
  useEffect(() => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return

    if (isOrthoCameraRef.current) {
      isOrthoCameraRef.current = false
      setIsOrthoCamera(false)
      controls.object = camera
      activeCameraRef.current = camera
    }

    controls.target.set(0, 4, 0)
    if (cameraPreset === "iso") {
      camera.position.set(30, 22, 34)
    } else if (cameraPreset === "front") {
      camera.position.set(0, 8, 42)
    } else if (cameraPreset === "top") {
      camera.position.set(0, 48, 0.001)
    } else if (cameraPreset === "side") {
      camera.position.set(44, 8, 0)
    }
    controls.update()
  }, [cameraPreset])

  // -------------------------------------------------------------
  // Synchronize Three.js Camera & WebGL Viewport on ViewMode Changes
  // -------------------------------------------------------------
  useEffect(() => {
    if (activeViewMode !== "2d" && mountRef.current && rendererRef.current && cameraRef.current) {
      const resize3D = () => {
        if (!mountRef.current || !rendererRef.current || !cameraRef.current) return
        const w = mountRef.current.clientWidth
        const h = mountRef.current.clientHeight
        if (w > 0 && h > 0) {
          cameraRef.current.aspect = w / h
          cameraRef.current.updateProjectionMatrix()
          if (orthoCameraRef.current) {
            const aspect = w / h
            const fSize = 38
            orthoCameraRef.current.left = (-fSize * aspect) / 2
            orthoCameraRef.current.right = (fSize * aspect) / 2
            orthoCameraRef.current.top = fSize / 2
            orthoCameraRef.current.bottom = -fSize / 2
            orthoCameraRef.current.updateProjectionMatrix()
          }
          rendererRef.current.setSize(w, h)
          if (controlsRef.current) {
            controlsRef.current.update()
          }
        }
      }
      resize3D()
      const rafId = requestAnimationFrame(resize3D)
      const timerId = setTimeout(resize3D, 60)
      return () => {
        cancelAnimationFrame(rafId)
        clearTimeout(timerId)
      }
    }
  }, [activeViewMode])

  // -------------------------------------------------------------
  // SciChart / MATLAB 3D Bounding Orthogonal Coordinate Frame & Slices
  // -------------------------------------------------------------
  useEffect(() => {
    const meshGroup = meshGroupRef.current
    const textGroup = textGroupRef.current
    if (!meshGroup || !textGroup) return

    // Clean up previous meshes & textures
    while (meshGroup.children.length > 0) {
      const child = meshGroup.children[0]
      meshGroup.remove(child)
      if ((child as THREE.Mesh).geometry) {
        ;(child as THREE.Mesh).geometry.dispose()
      }
      if ((child as THREE.Mesh).material) {
        const mat = (child as THREE.Mesh).material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else mat.dispose()
      }
    }

    while (textGroup.children.length > 0) {
      const child = textGroup.children[0]
      textGroup.remove(child)
      if ((child as THREE.Sprite).material) {
        ;(child as THREE.Sprite).material.map?.dispose()
        ;(child as THREE.Sprite).material.dispose()
      }
    }

    if (!sanitizedSlices || sanitizedSlices.length === 0) return

    const numSlices = sanitizedSlices.length
    const boxWidth = 34 // Frequency axis (X: -17 to +17)
    const boxDepth = 28 // Checkpoint timeline axis (Z: -14 to +14)
    const boxHeight = 15 * heightScale // Amplitude height (Y: 0 to boxHeight)
    boxDimsRef.current = { width: boxWidth, depth: boxDepth, height: boxHeight, numSlices }

    const axisColor = isDark ? 0x475569 : 0x94a3b8
    const gridColor = isDark ? 0x1e293b : 0xe2e8f0
    const wallColor = isDark ? 0x090e1a : 0xf1f5f9

    // =========================================================
    // 1. SciChart Orthogonal 3-Plane Boundary Panels (Floor + Back + Left)
    // =========================================================

    // Floor Panel (XZ Plane at y = 0)
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(boxWidth, boxDepth).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: isDark ? wallColor : 0xf1f5f9,
        transparent: true,
        opacity: isDark ? 0.28 : 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
    floorMesh.position.set(0, -0.04, 0)
    floorMesh.renderOrder = -3
    meshGroup.add(floorMesh)

    // Back Wall Panel (XY Plane at z = -boxDepth/2)
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(boxWidth, boxHeight),
      new THREE.MeshBasicMaterial({
        color: isDark ? wallColor : 0xf8fafc,
        transparent: true,
        opacity: isDark ? 0.25 : 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
    backWall.position.set(0, boxHeight / 2, -boxDepth / 2 - 0.04)
    backWall.renderOrder = -3
    meshGroup.add(backWall)

    // Left Wall Panel (YZ Plane at x = -boxWidth/2)
    const leftWall = new THREE.Mesh(
      new THREE.PlaneGeometry(boxDepth, boxHeight).rotateY(Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: isDark ? wallColor : 0xf8fafc,
        transparent: true,
        opacity: isDark ? 0.25 : 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
    leftWall.position.set(-boxWidth / 2 - 0.04, boxHeight / 2, 0)
    leftWall.renderOrder = -3
    meshGroup.add(leftWall)

    // =========================================================
    // 2. Frequency X-Axis (Front): Strictly Aligned Grid & Clean Labels
    // =========================================================
    const numFreqTicks = 5
    for (let t = 0; t <= numFreqTicks; t++) {
      const frac = t / numFreqTicks
      const xPos = (frac - 0.5) * boxWidth

      // Floor line across Z (strictly inside box bounds)
      const floorLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xPos, 0, -boxDepth / 2),
        new THREE.Vector3(xPos, 0, boxDepth / 2),
      ])
      const gridMat = new THREE.LineBasicMaterial({
        color: gridColor,
        transparent: true,
        opacity: isDark ? 0.6 : 0.75,
        depthWrite: false,
      })
      const floorLine = new THREE.Line(floorLineGeo, gridMat)
      floorLine.renderOrder = -2
      meshGroup.add(floorLine)

      // Back wall vertical line across Y
      const backLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xPos, 0, -boxDepth / 2),
        new THREE.Vector3(xPos, boxHeight, -boxDepth / 2),
      ])
      const backLine = new THREE.Line(backLineGeo, gridMat)
      backLine.renderOrder = -2
      meshGroup.add(backLine)

      // Tick mark on front floor edge
      const tickGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xPos, 0, boxDepth / 2),
        new THREE.Vector3(xPos, 0, boxDepth / 2 + 0.35),
      ])
      const tickMat = new THREE.LineBasicMaterial({
        color: isDark ? axisColor : 0x64748b,
        depthWrite: false,
      })
      meshGroup.add(new THREE.Line(tickGeo, tickMat))

      // Crisp scientific frequency number under tick
      const freqVal = Math.round(fMin + frac * (fMax - fMin))
      const freqSprite = makeTextSprite({
        text: `${freqVal}`,
        color: isDark ? "#cbd5e1" : "#1e293b",
        isDark,
        fontSize: 22,
        scale: 0.75,
        fontWeight: "500",
      })
      freqSprite.position.set(xPos, -0.6, boxDepth / 2 + 1.2)
      textGroup.add(freqSprite)
    }

    // Centered Frequency Axis Title
    const freqTitle = makeTextSprite({
      text: "Frequency (Hz)",
      color: isDark ? "#38bdf8" : "#0284c7",
      isDark,
      fontSize: 24,
      scale: 0.92,
      fontWeight: "600",
    })
    freqTitle.position.set(0, -1.6, boxDepth / 2 + 3.0)
    textGroup.add(freqTitle)

    // =========================================================
    // 3. Amplitude Y-Axis (Front-Left): Horizontal Grid & Numbers
    // =========================================================
    const numAmpTicks = 4
    for (let i = 1; i <= numAmpTicks; i++) {
      const frac = i / numAmpTicks
      const yVal = frac * boxHeight
      const ampLabelVal = (frac * globalMaxAmp).toFixed(2)

      // Back wall horizontal line
      const backLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, yVal, -boxDepth / 2),
        new THREE.Vector3(boxWidth / 2, yVal, -boxDepth / 2),
      ])
      const gridMat = new THREE.LineBasicMaterial({
        color: gridColor,
        transparent: true,
        opacity: isDark ? 0.6 : 0.65,
        depthWrite: false,
      })
      const backLine = new THREE.Line(backLineGeo, gridMat)
      backLine.renderOrder = -2
      meshGroup.add(backLine)

      // Left wall horizontal line
      const leftLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, yVal, -boxDepth / 2),
        new THREE.Vector3(-boxWidth / 2, yVal, boxDepth / 2),
      ])
      const leftLine = new THREE.Line(leftLineGeo, gridMat)
      leftLine.renderOrder = -2
      meshGroup.add(leftLine)

      // Tick mark on FRONT-LEFT vertical post (prominent, never obscured behind slices)
      const tickGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, yVal, boxDepth / 2),
        new THREE.Vector3(-boxWidth / 2 - 0.4, yVal, boxDepth / 2),
      ])
      const tickMat = new THREE.LineBasicMaterial({
        color: isDark ? axisColor : 0x475569,
        depthWrite: false,
      })
      meshGroup.add(new THREE.Line(tickGeo, tickMat))

      // Amplitude number brought forward to front-left
      const ampSprite = makeTextSprite({
        text: ampLabelVal,
        color: isDark ? "#cbd5e1" : "#1e293b",
        isDark,
        fontSize: 22,
        scale: 0.72,
        fontWeight: "500",
      })
      ampSprite.position.set(-boxWidth / 2 - 1.5, yVal, boxDepth / 2 + 0.2)
      textGroup.add(ampSprite)
    }

    // Amplitude Axis Title (brought forward to front-left top)
    const ampTitle = makeTextSprite({
      text: `Amplitude (${unitSuffix})`,
      color: isDark ? "#38bdf8" : "#0284c7",
      isDark,
      fontSize: 24,
      scale: 0.9,
      fontWeight: "600",
    })
    ampTitle.position.set(-boxWidth / 2 - 2.0, boxHeight + 1.2, boxDepth / 2 + 0.4)
    textGroup.add(ampTitle)

    // =========================================================
    // 4. Timeline Z-Axis (Right Floor Edge)
    // =========================================================
    const numTimeTicks = Math.min(numSlices, 5)
    for (let k = 0; k < numTimeTicks; k++) {
      const frac = numTimeTicks > 1 ? k / (numTimeTicks - 1) : 0
      const zPos = (frac - 0.5) * boxDepth

      // Floor line across X
      const floorLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, 0, zPos),
        new THREE.Vector3(boxWidth / 2, 0, zPos),
      ])
      const gridMat = new THREE.LineBasicMaterial({
        color: gridColor,
        transparent: true,
        opacity: isDark ? 0.6 : 0.65,
        depthWrite: false,
      })
      const floorLine = new THREE.Line(floorLineGeo, gridMat)
      floorLine.renderOrder = -2
      meshGroup.add(floorLine)

      // Left wall vertical line
      const leftLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, 0, zPos),
        new THREE.Vector3(-boxWidth / 2, boxHeight, zPos),
      ])
      const leftLine = new THREE.Line(leftLineGeo, gridMat)
      leftLine.renderOrder = -2
      meshGroup.add(leftLine)

      // Right edge tick mark
      const tickGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(boxWidth / 2, 0, zPos),
        new THREE.Vector3(boxWidth / 2 + 0.35, 0, zPos),
      ])
      const tickMat = new THREE.LineBasicMaterial({
        color: isDark ? axisColor : 0x475569,
        depthWrite: false,
      })
      meshGroup.add(new THREE.Line(tickGeo, tickMat))

      // Slice timestamp label on the right side
      const sIdx = Math.round(frac * (numSlices - 1))
      const slice = sanitizedSlices[sIdx]
      if (slice) {
        let dateLabel = ""
        if (slice.timestamp) {
          const d = new Date(slice.timestamp)
          dateLabel = `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
        } else {
          dateLabel = `#${slice.checkpointId}`
        }
        const timeSprite = makeTextSprite({
          text: dateLabel,
          color: isDark ? "#94a3b8" : "#334155",
          isDark,
          fontSize: 20,
          scale: 0.68,
          fontWeight: "500",
        })
        timeSprite.position.set(boxWidth / 2 + 2.2, 0, Math.min(zPos, boxDepth / 2 - 0.4))
        textGroup.add(timeSprite)
      }
    }

    // Timeline Axis Title along right edge - centered at Z = 0 to prevent corner collisions
    const timeTitle = makeTextSprite({
      text: "Timeline / Date →",
      color: isDark ? "#38bdf8" : "#0284c7",
      isDark,
      fontSize: 22,
      scale: 0.88,
      fontWeight: "600",
    })
    timeTitle.position.set(boxWidth / 2 + 4.8, 0, 0)
    textGroup.add(timeTitle)

    // =========================================================
    // 5. 3D Bounding Coordinate Frame (Back & Left Planes + Floor)
    // =========================================================
    const frameGeo = new THREE.BufferGeometry().setFromPoints([
      // Floor perimeter
      new THREE.Vector3(-boxWidth / 2, 0, boxDepth / 2),
      new THREE.Vector3(boxWidth / 2, 0, boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, 0, boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, 0, -boxDepth / 2),
      new THREE.Vector3(boxWidth / 2, 0, boxDepth / 2),
      new THREE.Vector3(boxWidth / 2, 0, -boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, 0, -boxDepth / 2),
      new THREE.Vector3(boxWidth / 2, 0, -boxDepth / 2),
      // Back-left vertical post
      new THREE.Vector3(-boxWidth / 2, 0, -boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, boxHeight, -boxDepth / 2),
      // Back top edge
      new THREE.Vector3(-boxWidth / 2, boxHeight, -boxDepth / 2),
      new THREE.Vector3(boxWidth / 2, boxHeight, -boxDepth / 2),
      // Back-right vertical post
      new THREE.Vector3(boxWidth / 2, 0, -boxDepth / 2),
      new THREE.Vector3(boxWidth / 2, boxHeight, -boxDepth / 2),
      // Left top edge
      new THREE.Vector3(-boxWidth / 2, boxHeight, -boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, boxHeight, boxDepth / 2),
      // Front-left vertical post (Amplitude Axis Spine)
      new THREE.Vector3(-boxWidth / 2, 0, boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, boxHeight, boxDepth / 2),
    ])
    const frameMat = new THREE.LineBasicMaterial({
      color: isDark ? axisColor : 0x94a3b8,
      transparent: true,
      opacity: isDark ? 0.5 : 0.65,
      depthWrite: false,
    })
    const boundingFrame = new THREE.LineSegments(frameGeo, frameMat)
    boundingFrame.renderOrder = 0
    meshGroup.add(boundingFrame)

    // =========================================================
    // 6. Build Slices: A. Cascade Ribbons & Waterfall Lines
    // =========================================================
    if (style === "ribbons" || style === "lines") {
      sanitizedSlices.forEach((slice, sIdx) => {
        const zPos =
          numSlices > 1
            ? (sIdx / (numSlices - 1) - 0.5) * boxDepth
            : 0

        const pts: THREE.Vector3[] = []
        const lineColors: number[] = []
        const wallVerts: number[] = []
        const wallColors: number[] = []

        const numPoints = slice.frequencies.length
        if (numPoints < 2) return

        // Grounding floor baseline line under this slice
        const baseLineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-boxWidth / 2, 0.01, zPos),
          new THREE.Vector3(boxWidth / 2, 0.01, zPos),
        ])
        const baseLineMat = new THREE.LineBasicMaterial({
          color: isDark ? 0x1e293b : 0xe2e8f0,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        })
        const baseLine = new THREE.Line(baseLineGeo, baseLineMat)
        baseLine.renderOrder = 1
        meshGroup.add(baseLine)

        for (let pIdx = 0; pIdx < numPoints; pIdx++) {
          const f = slice.frequencies[pIdx]
          const m = slice.magnitudes[pIdx]
          const normFreq = Math.max(0, Math.min(1, (f - fMin) / Math.max(1, fMax - fMin)))
          const normAmp = scaleAmpRatio(m)

          const xPos = (normFreq - 0.5) * boxWidth
          const yHeight = normAmp * boxHeight

          pts.push(new THREE.Vector3(xPos, yHeight, zPos))
          const cP = getColormapColor(normAmp, colormap, isDark)
          lineColors.push(cP.r, cP.g, cP.b)

          if (pIdx < numPoints - 1) {
            const nextF = slice.frequencies[pIdx + 1]
            const nextM = slice.magnitudes[pIdx + 1]
            const nextNormFreq = Math.max(0, Math.min(1, (nextF - fMin) / Math.max(1, fMax - fMin)))
            const nextNormAmp = scaleAmpRatio(nextM)

            const nextXPos = (nextNormFreq - 0.5) * boxWidth
            const nextYHeight = nextNormAmp * boxHeight

            // Triangle 1: (p, floorP, nextFloorP)
            wallVerts.push(
              xPos, yHeight, zPos,
              xPos, 0, zPos,
              nextXPos, 0, zPos
            )
            // Triangle 2: (p, nextFloorP, nextP)
            wallVerts.push(
              xPos, yHeight, zPos,
              nextXPos, 0, zPos,
              nextXPos, nextYHeight, zPos
            )

            const cTop = getColormapColor(normAmp, colormap, isDark)
            // Fade smoothly into base color for transparent 3D depth
            const cBot = getColormapColor(0, colormap, isDark)
            const cNextTop = getColormapColor(nextNormAmp, colormap, isDark)

            // Tri 1 colors (clean luminous gradient down to base)
            wallColors.push(
              cTop.r, cTop.g, cTop.b,
              cBot.r, cBot.g, cBot.b,
              cBot.r, cBot.g, cBot.b
            )
            // Tri 2 colors
            wallColors.push(
              cTop.r, cTop.g, cTop.b,
              cBot.r, cBot.g, cBot.b,
              cNextTop.r, cNextTop.g, cNextTop.b
            )
          }
        }

        // Top ridge line curve stroke (only rendered for 'lines' style to eliminate ribbon top outline)
        if (style === "lines" && pts.length > 1) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
          lineGeo.setAttribute(
            "color",
            new THREE.Float32BufferAttribute(lineColors, 3)
          )
          const lineMat = new THREE.LineBasicMaterial({
            vertexColors: true,
            linewidth: 2.2,
            transparent: true,
            opacity: isDark ? 0.75 : 0.85,
            depthWrite: true,
            depthTest: true,
          })
          lineMat.color.setRGB(1.0, 1.0, 1.0)
          const line = new THREE.Line(lineGeo, lineMat)
          line.userData = { sliceIndex: sIdx, isRidge: true }
          line.renderOrder = 12
          meshGroup.add(line)
        }

        // Translucent drop-wall polygon mesh (softer, elegant background depth)
        if (style === "ribbons" && wallVerts.length > 0) {
          const wallGeo = new THREE.BufferGeometry()
          wallGeo.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(wallVerts, 3)
          )
          wallGeo.setAttribute(
            "color",
            new THREE.Float32BufferAttribute(wallColors, 3)
          )
          wallGeo.computeVertexNormals()

          const wallMat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: isDark ? 0.28 : 0.32,
            depthWrite: false,
            depthTest: true,
            blending: THREE.NormalBlending,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          })
          wallMat.color.setRGB(1.0, 1.0, 1.0)
          const wallMesh = new THREE.Mesh(wallGeo, wallMat)
          wallMesh.userData = { sliceIndex: sIdx, isWall: true }
          wallMesh.renderOrder = 4
          meshGroup.add(wallMesh)
        }
      })
    }

    // =========================================================
    // 6. Build Slices: B. Continuous 3D Surface / Wireframe Mesh
    // =========================================================
    // =========================================================
    // 6. Build Slices: B. Continuous 3D Surface / Wireframe Mesh
    // =========================================================
    if ((style === "surface" || style === "wireframe") && sanitizedSlices.length > 0) {
      // Find full-fidelity reference frequency grid from the longest slice
      let refFreqs = sanitizedSlices[0].frequencies
      for (const s of sanitizedSlices) {
        if (s.frequencies && s.frequencies.length > refFreqs.length) {
          refFreqs = s.frequencies
        }
      }

      const numPoints = refFreqs.length
      if (numPoints >= 2) {
        const zSlices = Math.max(2, numSlices)
        const totalVerts = zSlices * numPoints
        const positions = new Float32Array(totalVerts * 3)
        const colors = new Float32Array(totalVerts * 3)

        for (let sIdx = 0; sIdx < zSlices; sIdx++) {
          const slice = sanitizedSlices[Math.min(sIdx, numSlices - 1)]
          const zPos = numSlices > 1 ? (sIdx / (numSlices - 1) - 0.5) * boxDepth : 0
          const isSameGrid = slice.frequencies && slice.frequencies.length === numPoints

          for (let pIdx = 0; pIdx < numPoints; pIdx++) {
            const f = refFreqs[pIdx]
            const normFreq = Math.max(0, Math.min(1, (f - fMin) / Math.max(1, fMax - fMin)))
            const xPos = (normFreq - 0.5) * boxWidth

            let mag = 0
            if (isSameGrid) {
              mag = slice.magnitudes[pIdx] ?? 0
            } else if (slice.frequencies && slice.frequencies.length > 0) {
              mag = interpolateFreqAmp(slice.frequencies, slice.magnitudes, f)
            }

            const normAmp = scaleAmpRatio(mag)
            const yHeight = normAmp * boxHeight

            const vertIdx = sIdx * numPoints + pIdx
            const baseIdx = vertIdx * 3

            positions[baseIdx] = xPos
            positions[baseIdx + 1] = yHeight
            positions[baseIdx + 2] = zPos

            const c = getColormapColor(normAmp, colormap, isDark)
            colors[baseIdx] = c.r
            colors[baseIdx + 1] = c.g
            colors[baseIdx + 2] = c.b
          }
        }

        // Build continuous quad triangulation connecting slices across the timeline
        const indices: number[] = []
        for (let sIdx = 0; sIdx < zSlices - 1; sIdx++) {
          for (let pIdx = 0; pIdx < numPoints - 1; pIdx++) {
            const v00 = sIdx * numPoints + pIdx
            const v01 = sIdx * numPoints + (pIdx + 1)
            const v10 = (sIdx + 1) * numPoints + pIdx
            const v11 = (sIdx + 1) * numPoints + (pIdx + 1)

            indices.push(v00, v10, v01)
            indices.push(v01, v10, v11)
          }
        }

        const geom = new THREE.BufferGeometry()
        geom.setAttribute("position", new THREE.BufferAttribute(positions, 3))
        geom.setAttribute("color", new THREE.BufferAttribute(colors, 3))
        geom.setIndex(indices)
        geom.computeVertexNormals()

        if (style === "surface") {
          // Pure scientific colormapped surface: 100% full FFT resolution, zero lighting blur
          const mat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            side: THREE.DoubleSide,
            depthWrite: true,
            depthTest: true,
          })
          mat.color.setRGB(1.0, 1.0, 1.0)
          const mesh = new THREE.Mesh(geom, mat)
          mesh.userData = { isSurface: true }
          meshGroup.add(mesh)

          // Discrete contour lines tracing each slice along the continuous surface
          for (let sIdx = 0; sIdx < numSlices; sIdx++) {
            const pts: THREE.Vector3[] = []
            for (let pIdx = 0; pIdx < numPoints; pIdx++) {
              const idx = (sIdx * numPoints + pIdx) * 3
              pts.push(new THREE.Vector3(positions[idx], positions[idx + 1] + 0.02, positions[idx + 2]))
            }
            const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
            const lineMat = new THREE.LineBasicMaterial({
              color: isDark ? 0xffffff : 0x0f172a,
              transparent: true,
              opacity: 0.18,
              depthTest: true,
            })
            const line = new THREE.Line(lineGeo, lineMat)
            line.renderOrder = 14
            meshGroup.add(line)
          }
        } else {
          // High-precision scientific wireframe grid (full FFT frequency lines + timeline rib grid)
          // 1. Slice profile lines at 100% native FFT resolution
          for (let sIdx = 0; sIdx < numSlices; sIdx++) {
            const pts: THREE.Vector3[] = []
            const lineColors: number[] = []
            for (let pIdx = 0; pIdx < numPoints; pIdx++) {
              const idx = (sIdx * numPoints + pIdx) * 3
              pts.push(new THREE.Vector3(positions[idx], positions[idx + 1], positions[idx + 2]))
              lineColors.push(colors[idx], colors[idx + 1], colors[idx + 2])
            }
            const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
            lineGeo.setAttribute("color", new THREE.Float32BufferAttribute(lineColors, 3))
            const lineMat = new THREE.LineBasicMaterial({
              vertexColors: true,
              linewidth: 2,
              transparent: true,
              opacity: isDark ? 0.75 : 0.82,
              depthTest: true,
            })
            lineMat.color.setRGB(1.0, 1.0, 1.0)
            const line = new THREE.Line(lineGeo, lineMat)
            line.userData = { sliceIndex: sIdx, isRidge: true }
            line.renderOrder = 14
            meshGroup.add(line)
          }

          // 2. Timeline cross-rib lines connecting slices across time
          const ribStep = Math.max(1, Math.floor(numPoints / 36))
          for (let pIdx = 0; pIdx < numPoints; pIdx += ribStep) {
            const ribPts: THREE.Vector3[] = []
            const ribColors: number[] = []
            for (let sIdx = 0; sIdx < numSlices; sIdx++) {
              const idx = (sIdx * numPoints + pIdx) * 3
              ribPts.push(new THREE.Vector3(positions[idx], positions[idx + 1], positions[idx + 2]))
              ribColors.push(colors[idx], colors[idx + 1], colors[idx + 2])
            }
            const ribGeo = new THREE.BufferGeometry().setFromPoints(ribPts)
            ribGeo.setAttribute("color", new THREE.Float32BufferAttribute(ribColors, 3))
            const ribMat = new THREE.LineBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: isDark ? 0.25 : 0.28,
              depthTest: true,
            })
            ribMat.color.setRGB(1.0, 1.0, 1.0)
            const ribLine = new THREE.Line(ribGeo, ribMat)
            ribLine.renderOrder = 12
            meshGroup.add(ribLine)
          }

          // Invisible hit mesh to preserve raycasting on wireframe surface
          const hitMeshMat = new THREE.MeshBasicMaterial({
            visible: false,
            side: THREE.DoubleSide,
          })
          const hitMesh = new THREE.Mesh(geom, hitMeshMat)
          hitMesh.userData = { isSurface: true }
          meshGroup.add(hitMesh)
        }
      }
    }
  }, [
    sanitizedSlices,
    globalMaxAmp,
    style,
    colormap,
    heightScale,
    fMin,
    fMax,
    scaleAmpRatio,
    unitSuffix,
    isDark,
  ])

  // -------------------------------------------------------------
  // SciChart-Style Interactive Slice Highlight, Floor Track & Peak Pinpoint
  // -------------------------------------------------------------
  useEffect(() => {
    const highlightGroup = highlightGroupRef.current
    if (!highlightGroup) return

    while (highlightGroup.children.length > 0) {
      const child = highlightGroup.children[0]
      highlightGroup.remove(child)
      if ((child as THREE.Mesh).geometry) {
        ;(child as THREE.Mesh).geometry.dispose()
      }
      if ((child as THREE.Mesh).material) {
        const mat = (child as THREE.Mesh).material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else mat.dispose()
      }
      if ((child as THREE.Sprite).material) {
        ;(child as THREE.Sprite).material.map?.dispose()
        ;(child as THREE.Sprite).material.dispose()
      }
    }

    if (!sanitizedSlices || sanitizedSlices.length === 0) return
    const numSlices = sanitizedSlices.length

    // Dynamic slice highlight: tastefully subdued/dull unselected slices + vibrant selected slice
    const meshGroup = meshGroupRef.current
    if (meshGroup) {
      meshGroup.traverse((obj) => {
        if (obj.userData?.sliceIndex != null) {
          const sIdx = obj.userData.sliceIndex
          const isSelected = sIdx === activeSliceIdx
          const isHovered = sIdx === effectiveHoveredIdx
          if (obj.userData.isWall && (obj as THREE.Mesh).material) {
            const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial
            mat.color.setRGB(1.0, 1.0, 1.0)
            if (isSelected) {
              mat.opacity = 0.0
            } else if (isHovered) {
              mat.opacity = isDark ? 0.55 : 0.50
            } else {
              mat.opacity = isDark ? 0.28 : 0.32
            }
          } else if (obj.userData.isRidge && (obj as THREE.Line).material) {
            const mat = (obj as THREE.Line).material as THREE.LineBasicMaterial
            mat.color.setRGB(1.0, 1.0, 1.0)
            if (isSelected) {
              mat.opacity = 0.0
            } else if (isHovered) {
              mat.opacity = 1.0
            } else {
              mat.opacity = isDark ? 0.75 : 0.82
            }
          }
        }
      })
    }

    if (activeSliceIdx < 0 || activeSliceIdx >= numSlices) return

    const boxWidth = 34
    const boxDepth = 28
    const boxHeight = 15 * heightScale
    const slice = sanitizedSlices[activeSliceIdx]
    const zPos = numSlices > 1 ? (activeSliceIdx / (numSlices - 1) - 0.5) * boxDepth : 0

    // Prominent, luminous pure White highlight in Dark Mode; Radiant Vivid Electric Blue in Light Mode
    const highlightColor = isDark ? 0xffffff : 0x0284c7

    // 1. Sleek Glowing Floor Track Beam marking active slice along the timeline
    const floorBeamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-boxWidth / 2, 0.06, zPos),
      new THREE.Vector3(boxWidth / 2, 0.06, zPos),
    ])
    const floorBeamMat = new THREE.LineBasicMaterial({
      color: highlightColor,
      linewidth: 2.5,
      transparent: true,
      opacity: 0.95,
      depthTest: true,
    })
    const floorBeam = new THREE.Line(floorBeamGeo, floorBeamMat)
    floorBeam.renderOrder = 22
    highlightGroup.add(floorBeam)

    // Floor track tick markers at both ends
    const endTicksGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-boxWidth / 2, 0.06, zPos - 0.4),
      new THREE.Vector3(-boxWidth / 2, 0.06, zPos + 0.4),
      new THREE.Vector3(boxWidth / 2, 0.06, zPos - 0.4),
      new THREE.Vector3(boxWidth / 2, 0.06, zPos + 0.4),
    ])
    const endTicks = new THREE.LineSegments(endTicksGeo, floorBeamMat)
    endTicks.renderOrder = 22
    highlightGroup.add(endTicks)

    // 2. High-Fidelity Selected Slice Wall Mesh & Crisp Pure-White Ridge Contour
    const numPoints = slice.frequencies.length
    if (numPoints >= 2) {
      const activePts: THREE.Vector3[] = []
      const activeWallVerts: number[] = []
      const activeWallColors: number[] = []

      for (let pIdx = 0; pIdx < numPoints; pIdx++) {
        const f = slice.frequencies[pIdx]
        const m = slice.magnitudes[pIdx]
        const normFreq = Math.max(0, Math.min(1, (f - fMin) / Math.max(1, fMax - fMin)))
        const normAmp = scaleAmpRatio(m)
        const xPos = (normFreq - 0.5) * boxWidth
        const yHeight = normAmp * boxHeight
        activePts.push(new THREE.Vector3(xPos, yHeight, zPos))
      }

      // Build luminous, high-contrast wall mesh for selected slice (eliminates thick ribbon blob)
      for (let pIdx = 0; pIdx < numPoints - 1; pIdx++) {
        const p0 = activePts[pIdx]
        const p1 = activePts[pIdx + 1]

        // Triangle 1: (p0, floor0, floor1)
        activeWallVerts.push(
          p0.x, p0.y, zPos + 0.01,
          p0.x, 0, zPos + 0.01,
          p1.x, 0, zPos + 0.01
        )
        // Triangle 2: (p0, floor1, p1)
        activeWallVerts.push(
          p0.x, p0.y, zPos + 0.01,
          p1.x, 0, zPos + 0.01,
          p1.x, p1.y, zPos + 0.01
        )

        const norm0 = Math.min(1, Math.max(0, p0.y / (boxHeight || 1)))
        const norm1 = Math.min(1, Math.max(0, p1.y / (boxHeight || 1)))

        // Match user's chosen colormap so active slice reflects the theme faithfully with radiant saturation
        const cTop0 = getColormapColor(norm0, colormap, isDark)
        const cTop1 = getColormapColor(norm1, colormap, isDark)
        const cBase = getColormapColor(0, colormap, isDark)

        activeWallColors.push(
          cTop0.r, cTop0.g, cTop0.b,
          cBase.r, cBase.g, cBase.b,
          cBase.r, cBase.g, cBase.b
        )
        activeWallColors.push(
          cTop0.r, cTop0.g, cTop0.b,
          cBase.r, cBase.g, cBase.b,
          cTop1.r, cTop1.g, cTop1.b
        )
      }

      if (style !== "lines" && activeWallVerts.length > 0) {
        const wallGeo = new THREE.BufferGeometry()
        wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(activeWallVerts, 3))
        wallGeo.setAttribute("color", new THREE.Float32BufferAttribute(activeWallColors, 3))
        wallGeo.computeVertexNormals()

        const wallMat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isDark ? 0.88 : 0.80,
          depthTest: true,
          depthWrite: true,
        })
        wallMat.color.setRGB(1.0, 1.0, 1.0)
        const selectedWallMesh = new THREE.Mesh(wallGeo, wallMat)
        selectedWallMesh.renderOrder = 28
        highlightGroup.add(selectedWallMesh)
      }

      // Active ridge contour curve and end posts (rendered for 'lines' style, omitted on ribbons to avoid outline)
      if (style === "lines") {
        const activeLineGeo = new THREE.BufferGeometry().setFromPoints(activePts)
        const activeLineMat = new THREE.LineBasicMaterial({
          color: highlightColor,
          depthTest: true,
        })
        const activeGlowLine = new THREE.Line(activeLineGeo, activeLineMat)
        activeGlowLine.renderOrder = 32
        highlightGroup.add(activeGlowLine)

        // Framing end-posts connecting slice endpoints cleanly to the floor
        const endPostsGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(activePts[0].x, 0, zPos),
          new THREE.Vector3(activePts[0].x, activePts[0].y, zPos),
          new THREE.Vector3(activePts[numPoints - 1].x, 0, zPos),
          new THREE.Vector3(activePts[numPoints - 1].x, activePts[numPoints - 1].y, zPos),
        ])
        const endPostsMat = new THREE.LineBasicMaterial({
          color: highlightColor,
          transparent: true,
          opacity: 0.75,
          depthTest: true,
        })
        const endPosts = new THREE.LineSegments(endPostsGeo, endPostsMat)
        endPosts.renderOrder = 30
        highlightGroup.add(endPosts)
      }
    }

    // 3. Hovered Slice Graph Highlight (SciChart style: transparent luminous contour on hovered slice)
    if (
      effectiveHoveredIdx != null &&
      effectiveHoveredIdx !== activeSliceIdx &&
      effectiveHoveredIdx >= 0 &&
      effectiveHoveredIdx < numSlices
    ) {
      const hSlice = sanitizedSlices[effectiveHoveredIdx]
      const hZPos = numSlices > 1 ? (effectiveHoveredIdx / (numSlices - 1) - 0.5) * boxDepth : 0

      // Hovered floor beam
      const hFloorBeamGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, 0.05, hZPos),
        new THREE.Vector3(boxWidth / 2, 0.05, hZPos),
      ])
      const hFloorBeamMat = new THREE.LineBasicMaterial({
        color: isDark ? 0x38bdf8 : 0x0284c7,
        linewidth: 1.5,
        transparent: true,
        opacity: 0.5,
        depthTest: true,
      })
      const hFloorBeam = new THREE.Line(hFloorBeamGeo, hFloorBeamMat)
      hFloorBeam.renderOrder = 18
      highlightGroup.add(hFloorBeam)

      // Hovered ridge contour curve (only for 'lines' style, omitted on ribbons)
      if (style === "lines" && hSlice.frequencies.length >= 2) {
        const hPts: THREE.Vector3[] = []
        for (let pIdx = 0; pIdx < hSlice.frequencies.length; pIdx++) {
          const f = hSlice.frequencies[pIdx]
          const m = hSlice.magnitudes[pIdx]
          const normFreq = Math.max(0, Math.min(1, (f - fMin) / Math.max(1, fMax - fMin)))
          const normAmp = scaleAmpRatio(m)
          const xPos = (normFreq - 0.5) * boxWidth
          const yHeight = normAmp * boxHeight
          hPts.push(new THREE.Vector3(xPos, yHeight, hZPos))
        }
        const hLineGeo = new THREE.BufferGeometry().setFromPoints(hPts)
        const hLineMat = new THREE.LineBasicMaterial({
          color: isDark ? 0x7dd3fc : 0x0ea5e9,
          linewidth: 2.5,
          transparent: true,
          opacity: 0.85,
          depthTest: true,
        })
        const hLine = new THREE.Line(hLineGeo, hLineMat)
        hLine.renderOrder = 24
        highlightGroup.add(hLine)
      }
    }

    // 4. SciChart Orthogonal Cross-Section Line cutting across all slices at crossSectionFreq
    const normCrossFreq = Math.max(0, Math.min(1, (crossSectionFreq - fMin) / Math.max(1, fMax - fMin)))
    const crossXPos = (normCrossFreq - 0.5) * boxWidth
    const crossPts: THREE.Vector3[] = []

    for (let sIdx = 0; sIdx < numSlices; sIdx++) {
      const s = sanitizedSlices[sIdx]
      const sZPos = numSlices > 1 ? (sIdx / (numSlices - 1) - 0.5) * boxDepth : 0
      let sAmp = 0
      if (s.frequencies && s.frequencies.length > 0) {
        sAmp = interpolateFreqAmp(s.frequencies, s.magnitudes, crossSectionFreq)
      }
      const sNormAmp = scaleAmpRatio(sAmp)
      const sYHeight = sNormAmp * boxHeight
      crossPts.push(new THREE.Vector3(crossXPos, sYHeight, sZPos))
    }

    if (crossPts.length >= 2) {
      // 1. 3D Cross-Section Ridge Line across the slices
      const crossLineGeo = new THREE.BufferGeometry().setFromPoints(crossPts)
      const crossLineMat = new THREE.LineBasicMaterial({
        color: 0xf43f5e, // Precision Rose-500 red
        linewidth: 3.5,
        depthTest: true,
      })
      const crossLine = new THREE.Line(crossLineGeo, crossLineMat)
      crossLine.renderOrder = 30
      highlightGroup.add(crossLine)

      // 2. Floor Grid Reflection Line: transparent reflection along the floor grid
      const floorCutGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(crossXPos, 0.04, -boxDepth / 2),
        new THREE.Vector3(crossXPos, 0.04, boxDepth / 2),
      ])
      const floorCutMat = new THREE.LineBasicMaterial({
        color: 0xf43f5e,
        linewidth: 1.8,
        transparent: true,
        opacity: isDark ? 0.45 : 0.40,
        depthTest: true,
      })
      const floorCut = new THREE.Line(floorCutGeo, floorCutMat)
      floorCut.renderOrder = 20
      highlightGroup.add(floorCut)
    }
  }, [
    activeSliceIdx,
    effectiveHoveredIdx,
    crossSectionFreq,
    sanitizedSlices,
    heightScale,
    fMin,
    fMax,
    scaleAmpRatio,
    colormap,
    unitSuffix,
    isDark,
  ])

  const currentActiveSlice =
    slices.length > 0 && activeSliceIdx >= 0 && activeSliceIdx < slices.length
      ? slices[activeSliceIdx]
      : null

  const currentHoveredSlice =
    slices.length > 0 &&
    effectiveHoveredIdx != null &&
    effectiveHoveredIdx >= 0 &&
    effectiveHoveredIdx < slices.length
      ? slices[effectiveHoveredIdx]
      : null

  return (
    <div className="relative w-full h-full min-h-[460px] overflow-hidden select-none bg-card flex flex-col">

      {/* Viewport Top Right: Minimal Floating View Switcher */}
      <div className="absolute top-2.5 right-3 flex items-center gap-1.5 z-20">
        <div className="inline-flex items-center bg-card/85 dark:bg-neutral-900/85 backdrop-blur-md p-0.5 rounded-md border border-border/60 shadow-xs text-[11px]">
          <button
            type="button"
            onClick={() => setViewMode("split")}
            className={`px-2 py-0.5 rounded font-medium flex items-center gap-1 cursor-pointer transition-all ${
              activeViewMode === "split"
                ? "bg-sky-500/15 text-sky-400 font-semibold shadow-2xs border border-sky-500/25"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
            title="Split: 3D Waterfall + 2D Cross-Section"
          >
            <LayoutGrid className="h-3 w-3" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("3d")}
            className={`px-2 py-0.5 rounded font-medium flex items-center gap-1 cursor-pointer transition-all ${
              activeViewMode === "3d"
                ? "bg-sky-500/15 text-sky-400 font-semibold shadow-2xs border border-sky-500/25"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
            title="Full 3D View"
          >
            <Box className="h-3 w-3" />
            <span>3D</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("2d")}
            className={`px-2 py-0.5 rounded font-medium flex items-center gap-1 cursor-pointer transition-all ${
              activeViewMode === "2d"
                ? "bg-sky-500/15 text-sky-400 font-semibold shadow-2xs border border-sky-500/25"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
            title="Full 2D Cross-Section View"
          >
            <Activity className="h-3 w-3" />
            <span>2D</span>
          </button>
        </div>
      </div>

      {/* Main Visual Display (Split or Single) */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 w-full h-full flex flex-col overflow-hidden relative"
      >
        {/* 3D WebGL Canvas Area (Permanently mounted to prevent WebGL canvas & context loss) */}
        <div
          style={
            activeViewMode === "split"
              ? { height: `${splitTopPercent}%`, minHeight: 250 }
              : undefined
          }
          className={`relative w-full overflow-hidden ${
            activeViewMode === "2d"
              ? "hidden"
              : activeViewMode === "split"
              ? "shrink-0"
              : "h-full"
          }`}
        >
          <div
            ref={mountRef}
            className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
          />

          {/* 3D Viewport Bottom Left HUD: Single Icon to Switch between Ortho and Persp */}
          <div className="absolute bottom-2.5 left-3 z-20 flex items-center select-none">
            <button
              type="button"
              onClick={toggleOrthoPersp}
              className={`p-1.5 rounded-md border backdrop-blur-md transition-all cursor-pointer shadow-xs ${
                isOrthoCamera
                  ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/40 shadow-sky-500/10 hover:bg-sky-500/25"
                  : "bg-card/85 dark:bg-neutral-900/85 text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted/40"
              }`}
              title={
                isOrthoCamera
                  ? "Orthographic View active (Click to switch to Perspective)"
                  : "Perspective View active (Click to switch to Orthographic)"
              }
              aria-label={isOrthoCamera ? "Switch to Perspective Projection" : "Switch to Orthographic Projection"}
            >
              <Box className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 3D Viewport Controls Column: Spectral Slice (before) + Cross Slice (after), dense and minimal */}
          {activeViewMode !== "2d" && (
            <div className="absolute bottom-2.5 right-3 z-20 flex flex-col items-end gap-1.5 select-none transition-all">
              {/* 1. Spectral Slice Control (Dense & Minimal) */}
              {totalSlices > 0 && (
                <div className="flex items-center gap-1.5 bg-card/90 dark:bg-neutral-950/90 backdrop-blur-md px-2 py-0.5 rounded-full border border-sky-500/30 text-sky-600 dark:text-sky-300 shadow-xs">
                  <span className="text-[10px] font-mono font-medium text-sky-600 dark:text-sky-400 uppercase tracking-wider pl-0.5">
                    Spectral Slice
                  </span>
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => handleSelectSlice(Math.max(0, activeSliceIdx - 1))}
                      disabled={activeSliceIdx <= 0}
                      className="w-4 h-4 flex items-center justify-center rounded-full hover:bg-muted text-sky-600/70 dark:text-sky-400/70 hover:text-sky-700 dark:hover:text-sky-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      title="Previous slice"
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <span className="font-mono text-[10px] text-muted-foreground px-0.5 min-w-[28px] text-center">
                      <strong className="text-sky-600 dark:text-sky-400 font-semibold">{activeSliceIdx + 1}</strong>
                      <span className="opacity-40">/{totalSlices}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectSlice(Math.min(totalSlices - 1, activeSliceIdx + 1))}
                      disabled={activeSliceIdx >= totalSlices - 1}
                      className="w-4 h-4 flex items-center justify-center rounded-full hover:bg-muted text-sky-600/70 dark:text-sky-400/70 hover:text-sky-700 dark:hover:text-sky-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      title="Next slice"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                  {totalSlices > 1 && (
                    <div className="w-20 sm:w-24 md:w-28 flex items-center">
                      <Slider
                        value={[activeSliceIdx]}
                        min={0}
                        max={totalSlices - 1}
                        step={1}
                        onValueChange={(vals) => handleSelectSlice(vals[0] ?? 0)}
                        className="py-0 cursor-pointer"
                        trackClassName="h-1 bg-muted dark:bg-neutral-800 border-none"
                        rangeClassName="bg-sky-500"
                        thumbClassName="h-2.5 w-2.5 border-2 border-sky-500 bg-white ring-0 hover:scale-125 transition-transform"
                      />
                    </div>
                  )}
                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400 text-[10.5px] min-w-[36px] text-right pr-0.5">
                    #{sanitizedSlices[activeSliceIdx]?.checkpointId ?? activeSliceIdx + 1}
                  </span>
                </div>
              )}

              {/* 2. Cross Slice Control (Dense & Minimal) */}
              <div className="flex items-center gap-1.5 bg-card/90 dark:bg-neutral-950/90 backdrop-blur-md px-2 py-0.5 rounded-full border border-rose-500/30 text-rose-600 dark:text-rose-300 shadow-xs">
                <span className="text-[10px] font-mono font-medium text-rose-600 dark:text-rose-400 uppercase tracking-wider pl-0.5">
                  Cross Slice
                </span>
                <div className="w-20 sm:w-24 md:w-28 flex items-center">
                  <Slider
                    value={[crossSectionFreq]}
                    min={fMin}
                    max={fMax}
                    step={0.5}
                    onValueChange={(vals) => setCrossSectionFreq(vals[0] ?? fMin)}
                    className="py-0 cursor-pointer"
                    trackClassName="h-1 bg-muted dark:bg-neutral-800 border-none"
                    rangeClassName="bg-rose-500"
                    thumbClassName="h-2.5 w-2.5 border-2 border-rose-500 bg-white ring-0 hover:scale-125 transition-transform"
                  />
                </div>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-[10.5px] min-w-[50px] text-right pr-0.5">
                  {crossSectionFreq.toFixed(1)} Hz
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Resizable Divider between 3D Waterfall & 2D Cross-Section (Split View) */}
        {activeViewMode === "split" && (
          <div
            onMouseDown={handleSplitterDragStart}
            className="h-2 -my-0.5 flex items-center justify-center cursor-row-resize select-none group z-30 hover:bg-sky-500/10 transition-colors rounded shrink-0"
            title="Drag up/down to resize 3D Waterfall and 2D Cross-Section viewports (Min 3D: 220px, Min 2D: 180px)"
          >
            <div className="w-16 h-1 rounded-full bg-border/80 group-hover:bg-sky-500 transition-colors flex items-center justify-center">
              <GripHorizontal className="h-2.5 w-2.5 text-muted-foreground group-hover:text-sky-500 opacity-60" />
            </div>
          </div>
        )}

        {/* Synchronized 2D Cross-Section View (Dual Layout: Left FFT + Right Cross Section Slice) */}
        <div
          style={
            activeViewMode === "split"
              ? { height: `calc(${100 - splitTopPercent}% - 6px)`, minHeight: 180 }
              : undefined
          }
          className={`w-full overflow-hidden ${
            activeViewMode === "3d"
              ? "hidden"
              : activeViewMode === "split"
              ? "flex-1"
              : "h-full"
          }`}
        >
          <WaterfallCrossSection2D
            slice={currentActiveSlice}
            hoveredSlice={currentHoveredSlice}
            allSlices={slices}
            currentIndex={activeSliceIdx}
            hoveredIndex={effectiveHoveredIdx}
            onSelectIndex={handleSelectSlice}
            unitSuffix={unitSuffix}
            freqMin={fMin}
            freqMax={fMax}
            hpCutoffFreq={hpCutoffFreq}
            ampScale={ampScale}
            colormap={colormap}
            isDark={isDark}
            crossSectionFreq={crossSectionFreq}
            onChangeCrossSectionFreq={setCrossSectionFreq}
          />
        </div>
      </div>

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 bg-background/60 backdrop-blur-xs z-30 flex flex-col items-center justify-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
          <span className="text-xs font-medium text-foreground">{loadingMessage}</span>
        </div>
      )}

      {/* Empty State */}
      {!loading && sanitizedSlices.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-6 text-muted-foreground z-20 pointer-events-none">
          <span className="text-sm font-semibold text-foreground">
            No Spectral Checkpoints Selected
          </span>
          <p className="text-xs max-w-sm">
            Select one or more checkpoints in the left panel to render their FFT spectra in the 3D waterfall.
          </p>
        </div>
      )}
    </div>
  )
}
