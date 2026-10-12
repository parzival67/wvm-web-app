import React, { useEffect, useRef, useState, useMemo } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import {
  Loader2,
  LayoutGrid,
  Box,
  Activity,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
} from "lucide-react"
import { WaterfallCrossSection2D } from "./WaterfallCrossSection2D"

export type WaterfallStyle = "ribbons" | "surface" | "wireframe"
export type ColormapTheme = "turbo" | "viridis" | "magma" | "neon"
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
// Scientific Colormaps
// -------------------------------------------------------------
const COLORMAPS: Record<ColormapTheme, { name: string; stops: [number, string][] }> = {
  turbo: {
    name: "Turbo (Industrial Spectrum)",
    stops: [
      [0.0, "#30123b"],
      [0.15, "#4145ab"],
      [0.3, "#28bbec"],
      [0.5, "#46e884"],
      [0.7, "#d2e935"],
      [0.85, "#fa9f2a"],
      [1.0, "#b80f0a"],
    ],
  },
  viridis: {
    name: "Viridis (ISO Perceptual)",
    stops: [
      [0.0, "#440154"],
      [0.25, "#3b528b"],
      [0.5, "#21908c"],
      [0.75, "#5dc863"],
      [1.0, "#fde725"],
    ],
  },
  magma: {
    name: "Magma (Thermal Energy)",
    stops: [
      [0.0, "#000004"],
      [0.2, "#3b0f70"],
      [0.5, "#8c2981"],
      [0.75, "#de4968"],
      [0.9, "#fe9f6d"],
      [1.0, "#fcfdbf"],
    ],
  },
  neon: {
    name: "Cyberpunk (High Contrast)",
    stops: [
      [0.0, "#0b1021"],
      [0.25, "#0284c7"],
      [0.5, "#06b6d4"],
      [0.75, "#a855f7"],
      [1.0, "#f43f5e"],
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

function getColormapColor(t: number, theme: ColormapTheme): THREE.Color {
  const clamped = Math.max(0, Math.min(1, t))
  const stops = COLORMAPS[theme]?.stops || COLORMAPS.turbo.stops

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
// Pure Scientific 2D Text Sprite Generator (Clean, Unboxed, Halo-Assisted)
// -------------------------------------------------------------
interface TextSpriteOptions {
  text: string
  color?: string
  fontSize?: number
  scale?: number
  fontWeight?: string
  halo?: boolean
  haloColor?: string
}

function makeTextSprite(options: TextSpriteOptions): THREE.Sprite {
  const {
    text,
    color = "#cbd5e1",
    fontSize = 24,
    scale = 0.85,
    fontWeight = "500",
    halo = true,
    haloColor = "rgba(0, 0, 0, 0.95)",
  } = options

  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) return new THREE.Sprite()

  const font = `${fontWeight} ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif`
  ctx.font = font
  const metrics = ctx.measureText(text)
  const textWidth = Math.ceil(metrics.width)

  const padX = 14
  const padY = 8
  const cssWidth = textWidth + padX * 2
  const cssHeight = fontSize + padY * 2

  // 2x DPR for crisp anti-aliased rendering in 3D WebGL
  const dpr = 2
  canvas.width = cssWidth * dpr
  canvas.height = cssHeight * dpr
  ctx.scale(dpr, dpr)

  ctx.font = font
  ctx.textBaseline = "middle"
  ctx.textAlign = "center"

  if (halo) {
    ctx.shadowColor = haloColor
    ctx.shadowBlur = 4
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 1
  }

  ctx.fillStyle = color
  ctx.fillText(text, cssWidth / 2, cssHeight / 2)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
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
  sprite.renderOrder = 50
  return sprite
}

export const Waterfall3DPlot: React.FC<Waterfall3DPlotProps> = ({
  slices = [],
  loading = false,
  loadingMessage = "Loading FFT spectra...",
  style = "ribbons",
  colormap = "turbo",
  heightScale = 1.2,
  maxFreqCutoff = 500,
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
  const isPointerDownRef = useRef<boolean>(false)
  const [isPlaying, setIsPlaying] = useState<boolean>(false)

  const [hoverTooltip, setHoverTooltip] = useState<{
    x: number
    y: number
    sliceLabel: string
    subLabel?: string
    freq: number
    amp: number
    checkpointId: number
  } | null>(null)

  const sanitizedSlicesRef = useRef<WaterfallSlice[]>([])
  const maxFreqCutoffRef = useRef<number>(maxFreqCutoff)
  const handleSelectSliceRef = useRef<(idx: number | null) => void>(() => {})
  const onHoverIndexRef = useRef<((idx: number | null) => void) | undefined>(undefined)
  const boxDimsRef = useRef({ width: 34, depth: 28, height: 16, numSlices: 0 })

  const [internalViewMode, setInternalViewMode] = useState<ViewSplitMode>(viewMode)
  const activeViewMode = onChangeViewMode ? viewMode : internalViewMode
  const setViewMode = (mode: ViewSplitMode) => {
    setInternalViewMode(mode)
    onChangeViewMode?.(mode)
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
  maxFreqCutoffRef.current = maxFreqCutoff

  // -------------------------------------------------------------
  // Filter and Sanitize Slices: Remove DC (< 2 Hz) & trim to maxFreqCutoff
  // -------------------------------------------------------------
  const sanitizedSlices = useMemo(() => {
    return slices.map((s) => {
      const freqs: number[] = []
      const mags: number[] = []
      for (let i = 0; i < s.frequencies.length; i++) {
        const f = s.frequencies[i]
        if (f >= 2.0 && f <= maxFreqCutoff) {
          freqs.push(f)
          mags.push(Math.max(0, s.magnitudes[i] ?? 0))
        }
      }
      return {
        ...s,
        frequencies: freqs,
        magnitudes: mags,
      }
    })
  }, [slices, maxFreqCutoff])

  sanitizedSlicesRef.current = sanitizedSlices
  boxDimsRef.current.numSlices = sanitizedSlices.length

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

  // Auto-play timeline scrub animation
  useEffect(() => {
    if (!isPlaying || sanitizedSlices.length <= 1) return
    const interval = setInterval(() => {
      setActiveSliceIdx((prev) => {
        const next = (prev + 1) % sanitizedSlices.length
        onSelectSliceIndex?.(next)
        return next
      })
    }, 1100)
    return () => clearInterval(interval)
  }, [isPlaying, sanitizedSlices.length, onSelectSliceIndex])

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
    scene.background = new THREE.Color(isDark ? "#080c14" : "#f8fafc")
    sceneRef.current = scene

    // 2. Camera (Tuned near/far ratio to maximize 24-bit Z-buffer precision & eliminate Z-fighting)
    const camera = new THREE.PerspectiveCamera(38, width / height, 1.0, 300)
    camera.position.set(30, 22, 34)
    cameraRef.current = camera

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

    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(isDark ? 0xb0c4de : 0xffffff, isDark ? 1.1 : 1.4)
    scene.add(ambientLight)

    const dirLight1 = new THREE.DirectionalLight(0xffffff, isDark ? 1.3 : 1.5)
    dirLight1.position.set(25, 45, 25)
    scene.add(dirLight1)

    const dirLight2 = new THREE.DirectionalLight(0x38bdf8, isDark ? 0.8 : 0.5)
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
      renderer.render(scene, camera)
    }
    animate()

    // 8. Canvas Pointer Interactivity
    raycasterRef.current.params.Line = { threshold: 0.8 }

    const getIntersectedSlice = (e: MouseEvent): { sliceIdx: number; hitPoint: THREE.Vector3 } | null => {
      if (!mountRef.current || !cameraRef.current || !meshGroupRef.current) return null
      const rect = mountRef.current.getBoundingClientRect()
      mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1

      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)
      const intersects = raycasterRef.current.intersectObjects(meshGroupRef.current.children, true)
      const { depth, numSlices } = boxDimsRef.current

      for (const hit of intersects) {
        if (hit.object.userData?.sliceIndex != null) {
          return { sliceIdx: hit.object.userData.sliceIndex, hitPoint: hit.point }
        }
        if (hit.object.userData?.isSurface && numSlices > 1) {
          const zFrac = (hit.point.z / depth) + 0.5
          const calcIdx = Math.round(zFrac * (numSlices - 1))
          const clamped = Math.max(0, Math.min(numSlices - 1, calcIdx))
          return { sliceIdx: clamped, hitPoint: hit.point }
        }
      }
      return null
    }

    const handlePointerDown = (e: MouseEvent) => {
      isPointerDownRef.current = true
      dragStartPosRef.current = { x: e.clientX, y: e.clientY }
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
        if (hoverTooltip) setHoverTooltip(null)
        return
      }

      const result = getIntersectedSlice(e)
      const activeSlices = sanitizedSlicesRef.current
      const { width } = boxDimsRef.current

      if (result != null && activeSlices[result.sliceIdx]) {
        const slice = activeSlices[result.sliceIdx]
        const cutoff = maxFreqCutoffRef.current
        const normFreq = Math.max(0, Math.min(1, (result.hitPoint.x / width) + 0.5))
        const freqVal = normFreq * cutoff

        let ampVal = 0
        if (slice.frequencies.length > 1) {
          for (let k = 0; k < slice.frequencies.length - 1; k++) {
            if (freqVal >= slice.frequencies[k] && freqVal <= slice.frequencies[k + 1]) {
              const f0 = slice.frequencies[k]
              const f1 = slice.frequencies[k + 1]
              const frac = (freqVal - f0) / (f1 - f0 || 1)
              ampVal = slice.magnitudes[k] + (slice.magnitudes[k + 1] - slice.magnitudes[k]) * frac
              break
            }
          }
        }

        const rect = mountRef.current.getBoundingClientRect()
        setHoverTooltip({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          sliceLabel: slice.label,
          subLabel: slice.subLabel,
          freq: freqVal,
          amp: ampVal,
          checkpointId: slice.checkpointId,
        })
        onHoverIndexRef.current?.(result.sliceIdx)
        mountRef.current.style.cursor = "pointer"
      } else {
        setHoverTooltip(null)
        onHoverIndexRef.current?.(null)
        if (mountRef.current) {
          mountRef.current.style.cursor = "grab"
        }
      }
    }

    const handlePointerLeave = () => {
      isPointerDownRef.current = false
      setHoverTooltip(null)
      onHoverIndexRef.current?.(null)
    }

    const domEl = renderer.domElement
    domEl.addEventListener("pointerdown", handlePointerDown)
    domEl.addEventListener("pointerup", handlePointerUp)
    domEl.addEventListener("pointermove", handlePointerMove)
    domEl.addEventListener("pointerleave", handlePointerLeave)

    // 9. Resize Observer
    const handleResize = () => {
      if (!container || !rendererRef.current || !cameraRef.current) return
      const w = container.clientWidth
      const h = container.clientHeight
      cameraRef.current.aspect = w / h
      cameraRef.current.updateProjectionMatrix()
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
    }
  }, [isDark])

  // -------------------------------------------------------------
  // Camera Preset Updates
  // -------------------------------------------------------------
  useEffect(() => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return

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

    const axisColor = isDark ? 0x475569 : 0x94a3b8
    const gridColor = isDark ? 0x1e293b : 0xe2e8f0
    const wallColor = isDark ? 0x090f1d : 0xf8fafc

    // =========================================================
    // 1. SciChart Orthogonal 3-Plane Boundary Panels (Floor + Back + Left)
    // =========================================================

    // Floor Panel (XZ Plane at y = 0)
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(boxWidth, boxDepth).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: wallColor,
        transparent: true,
        opacity: isDark ? 0.35 : 0.12,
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
        color: wallColor,
        transparent: true,
        opacity: isDark ? 0.25 : 0.08,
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
        color: wallColor,
        transparent: true,
        opacity: isDark ? 0.25 : 0.08,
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
        opacity: isDark ? 0.45 : 0.6,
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
      const tickMat = new THREE.LineBasicMaterial({ color: axisColor, depthWrite: false })
      meshGroup.add(new THREE.Line(tickGeo, tickMat))

      // Crisp scientific frequency number under tick
      const freqVal = Math.round(frac * maxFreqCutoff)
      const freqSprite = makeTextSprite({
        text: `${freqVal}`,
        color: isDark ? "#cbd5e1" : "#475569",
        fontSize: 20,
        scale: 0.72,
        fontWeight: "500",
      })
      freqSprite.position.set(xPos, -0.45, boxDepth / 2 + 0.95)
      textGroup.add(freqSprite)
    }

    // Centered Frequency Axis Title
    const freqTitle = makeTextSprite({
      text: "Frequency (Hz)",
      color: isDark ? "#38bdf8" : "#0284c7",
      fontSize: 22,
      scale: 0.9,
      fontWeight: "600",
    })
    freqTitle.position.set(0, -1.2, boxDepth / 2 + 2.4)
    textGroup.add(freqTitle)

    // =========================================================
    // 3. Amplitude Y-Axis (Back-Left): Horizontal Grid & Numbers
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
        opacity: isDark ? 0.45 : 0.6,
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

      // Tick mark on left vertical post
      const tickGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-boxWidth / 2, yVal, -boxDepth / 2),
        new THREE.Vector3(-boxWidth / 2 - 0.35, yVal, -boxDepth / 2),
      ])
      const tickMat = new THREE.LineBasicMaterial({ color: axisColor, depthWrite: false })
      meshGroup.add(new THREE.Line(tickGeo, tickMat))

      // Amplitude number
      const ampSprite = makeTextSprite({
        text: ampLabelVal,
        color: isDark ? "#cbd5e1" : "#475569",
        fontSize: 20,
        scale: 0.7,
        fontWeight: "500",
      })
      ampSprite.position.set(-boxWidth / 2 - 1.4, yVal, -boxDepth / 2)
      textGroup.add(ampSprite)
    }

    // Amplitude Axis Title
    const ampTitle = makeTextSprite({
      text: `Amplitude (${unitSuffix})`,
      color: isDark ? "#38bdf8" : "#0284c7",
      fontSize: 22,
      scale: 0.88,
      fontWeight: "600",
    })
    ampTitle.position.set(-boxWidth / 2 - 2.0, boxHeight + 1.2, -boxDepth / 2)
    textGroup.add(ampTitle)

    // =========================================================
    // 4. Timeline Z-Axis (Right Floor Edge - Matching Dynamox Layout)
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
        opacity: isDark ? 0.45 : 0.6,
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
      const tickMat = new THREE.LineBasicMaterial({ color: axisColor, depthWrite: false })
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
          color: isDark ? "#94a3b8" : "#64748b",
          fontSize: 18,
          scale: 0.65,
          fontWeight: "500",
        })
        timeSprite.position.set(boxWidth / 2 + 1.8, 0, zPos)
        textGroup.add(timeSprite)
      }
    }

    // Timeline Axis Title along right edge
    const timeTitle = makeTextSprite({
      text: "Timeline / Date →",
      color: isDark ? "#38bdf8" : "#0284c7",
      fontSize: 20,
      scale: 0.85,
      fontWeight: "600",
    })
    timeTitle.position.set(boxWidth / 2 + 2.0, 0, boxDepth / 2 + 1.0)
    textGroup.add(timeTitle)

    // =========================================================
    // 5. 3D Bounding Coordinate Frame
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
      // Front-left vertical post
      new THREE.Vector3(-boxWidth / 2, 0, boxDepth / 2),
      new THREE.Vector3(-boxWidth / 2, boxHeight, boxDepth / 2),
    ])
    const frameMat = new THREE.LineBasicMaterial({
      color: axisColor,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    })
    const boundingFrame = new THREE.LineSegments(frameGeo, frameMat)
    boundingFrame.renderOrder = 0
    meshGroup.add(boundingFrame)

    // =========================================================
    // 6. Build Slices: A. Cascade Ribbons (Industry Standard)
    // =========================================================
    if (style === "ribbons") {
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

        for (let pIdx = 0; pIdx < numPoints; pIdx++) {
          const f = slice.frequencies[pIdx]
          const m = slice.magnitudes[pIdx]
          const normFreq = Math.max(0, Math.min(1, f / maxFreqCutoff))
          const normAmp = scaleAmpRatio(m)

          const xPos = (normFreq - 0.5) * boxWidth
          const yHeight = normAmp * boxHeight

          pts.push(new THREE.Vector3(xPos, yHeight, zPos))
          const cP = getColormapColor(normAmp, colormap)
          lineColors.push(cP.r, cP.g, cP.b)

          if (pIdx < numPoints - 1) {
            const nextF = slice.frequencies[pIdx + 1]
            const nextM = slice.magnitudes[pIdx + 1]
            const nextNormFreq = Math.max(0, Math.min(1, nextF / maxFreqCutoff))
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

            const cTop = getColormapColor(normAmp, colormap)
            const cBot = getColormapColor(0, colormap)
            const cNextTop = getColormapColor(nextNormAmp, colormap)

            // Tri 1 colors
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

        // Top line curve stroke
        if (pts.length > 1) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
          lineGeo.setAttribute(
            "color",
            new THREE.Float32BufferAttribute(lineColors, 3)
          )
          const lineMat = new THREE.LineBasicMaterial({
            vertexColors: true,
            linewidth: 2.5,
            depthWrite: true,
            depthTest: true,
          })
          const line = new THREE.Line(lineGeo, lineMat)
          line.userData = { sliceIndex: sIdx }
          line.renderOrder = 3
          meshGroup.add(line)
        }

        // Drop-wall polygon mesh with depthWrite & polygonOffset to eliminate transparency sorting flicker
        if (wallVerts.length > 0) {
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
            opacity: 0.85,
            depthWrite: true,
            depthTest: true,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          })
          const wallMesh = new THREE.Mesh(wallGeo, wallMat)
          wallMesh.userData = { sliceIndex: sIdx }
          wallMesh.renderOrder = 2
          meshGroup.add(wallMesh)
        }

        // Invisible hit volume plane for effortless 3D raycast picking
        const hitPlaneGeo = new THREE.PlaneGeometry(boxWidth, boxHeight)
        hitPlaneGeo.translate(0, boxHeight / 2, zPos)
        const hitPlaneMat = new THREE.MeshBasicMaterial({
          visible: false,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
        const hitPlaneMesh = new THREE.Mesh(hitPlaneGeo, hitPlaneMat)
        hitPlaneMesh.userData = { sliceIndex: sIdx }
        meshGroup.add(hitPlaneMesh)
      })
    }

    // =========================================================
    // 6. Build Slices: B. Continuous 3D Surface / Wireframe Mesh
    // =========================================================
    if (style === "surface" || style === "wireframe") {
      const numFreqBins = 120
      const geom = new THREE.PlaneGeometry(
        boxWidth,
        boxDepth,
        numFreqBins - 1,
        Math.max(1, numSlices - 1)
      )
      geom.rotateX(-Math.PI / 2)

      const posAttr = geom.attributes.position
      const count = posAttr.count
      const colors = new Float32Array(count * 3)

      for (let sIdx = 0; sIdx < Math.max(2, numSlices); sIdx++) {
        const slice = sanitizedSlices[Math.min(sIdx, numSlices - 1)]
        const zPos =
          numSlices > 1
            ? (sIdx / (numSlices - 1) - 0.5) * boxDepth
            : 0

        for (let bIdx = 0; bIdx < numFreqBins; bIdx++) {
          const vertIdx = sIdx * numFreqBins + bIdx
          if (vertIdx >= count) break

          const targetFreq = (bIdx / (numFreqBins - 1)) * maxFreqCutoff

          let mag = 0
          if (slice.frequencies.length > 0) {
            for (let k = 0; k < slice.frequencies.length - 1; k++) {
              if (
                targetFreq >= slice.frequencies[k] &&
                targetFreq <= slice.frequencies[k + 1]
              ) {
                const f0 = slice.frequencies[k]
                const f1 = slice.frequencies[k + 1]
                const frac = (targetFreq - f0) / (f1 - f0 || 1)
                mag =
                  slice.magnitudes[k] +
                  (slice.magnitudes[k + 1] - slice.magnitudes[k]) * frac
                break
              }
            }
          }

          const normAmp = scaleAmpRatio(mag)
          const yHeight = normAmp * boxHeight
          const xPos = ((bIdx / (numFreqBins - 1)) - 0.5) * boxWidth

          posAttr.setXYZ(vertIdx, xPos, yHeight, zPos)

          const c = getColormapColor(normAmp, colormap)
          colors[vertIdx * 3] = c.r
          colors[vertIdx * 3 + 1] = c.g
          colors[vertIdx * 3 + 2] = c.b
        }
      }

      geom.setAttribute("color", new THREE.BufferAttribute(colors, 3))
      geom.computeVertexNormals()

      if (style === "surface") {
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          roughness: 0.35,
          metalness: 0.1,
          wireframe: false,
          depthWrite: true,
          depthTest: true,
        })
        const mesh = new THREE.Mesh(geom, mat)
        mesh.userData = { isSurface: true }
        meshGroup.add(mesh)

        const wireMat = new THREE.MeshBasicMaterial({
          color: isDark ? 0x000000 : 0xffffff,
          wireframe: true,
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        })
        const wireMesh = new THREE.Mesh(geom, wireMat)
        meshGroup.add(wireMesh)
      } else {
        const mat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          wireframe: true,
          depthWrite: true,
        })
        const mesh = new THREE.Mesh(geom, mat)
        mesh.userData = { isSurface: true }
        meshGroup.add(mesh)
      }
    }
  }, [
    sanitizedSlices,
    globalMaxAmp,
    style,
    colormap,
    heightScale,
    maxFreqCutoff,
    scaleAmpRatio,
    unitSuffix,
    isDark,
  ])

  // -------------------------------------------------------------
  // SciChart-Style 3D Cutting Plane & Synchronized Slice Highlight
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
    if (activeSliceIdx < 0 || activeSliceIdx >= numSlices) return

    const boxWidth = 34
    const boxDepth = 28
    const boxHeight = 15 * heightScale
    const slice = sanitizedSlices[activeSliceIdx]
    const zPos = numSlices > 1 ? (activeSliceIdx / (numSlices - 1) - 0.5) * boxDepth : 0

    // 1. SciChart Translucent Cutting Plane Slicing Through 3D Waterfall
    const planeGeo = new THREE.PlaneGeometry(boxWidth, boxHeight)
    planeGeo.translate(0, boxHeight / 2, zPos)
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const cuttingPlane = new THREE.Mesh(planeGeo, planeMat)
    cuttingPlane.renderOrder = 8
    highlightGroup.add(cuttingPlane)

    // 2. Glowing Cutting Plane Perimeter Frame
    const frameGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-boxWidth / 2, 0, zPos),
      new THREE.Vector3(boxWidth / 2, 0, zPos),
      new THREE.Vector3(boxWidth / 2, boxHeight, zPos),
      new THREE.Vector3(-boxWidth / 2, boxHeight, zPos),
      new THREE.Vector3(-boxWidth / 2, 0, zPos),
    ])
    const frameMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      linewidth: 2,
      depthTest: true,
    })
    const cuttingFrame = new THREE.Line(frameGeo, frameMat)
    cuttingFrame.renderOrder = 9
    highlightGroup.add(cuttingFrame)

    // 3. Highlighted active ribbon top line curve with bright cyan stroke
    const numPoints = slice.frequencies.length
    if (numPoints >= 2) {
      const activePts: THREE.Vector3[] = []
      for (let pIdx = 0; pIdx < numPoints; pIdx++) {
        const f = slice.frequencies[pIdx]
        const m = slice.magnitudes[pIdx]
        const normFreq = Math.max(0, Math.min(1, f / maxFreqCutoff))
        const normAmp = scaleAmpRatio(m)
        const xPos = (normFreq - 0.5) * boxWidth
        const yHeight = normAmp * boxHeight
        activePts.push(new THREE.Vector3(xPos, yHeight, zPos))
      }
      const activeLineGeo = new THREE.BufferGeometry().setFromPoints(activePts)
      const activeLineMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        linewidth: 4,
        depthTest: true,
      })
      const activeLine = new THREE.Line(activeLineGeo, activeLineMat)
      activeLine.renderOrder = 10
      highlightGroup.add(activeLine)
    }

    // 4. Clean Cross-Section Tag at top of cutting frame
    const crossSectionTag = makeTextSprite({
      text: `SLICE ${activeSliceIdx + 1}/${numSlices} · #${slice.checkpointId}`,
      color: "#38bdf8",
      fontSize: 20,
      scale: 0.75,
      fontWeight: "700",
    })
    crossSectionTag.position.set(-boxWidth / 2 + 4.2, boxHeight + 0.6, zPos)
    highlightGroup.add(crossSectionTag)
  }, [
    activeSliceIdx,
    sanitizedSlices,
    heightScale,
    maxFreqCutoff,
    scaleAmpRatio,
    isDark,
  ])

  const currentActiveSlice =
    slices.length > 0 && activeSliceIdx >= 0 && activeSliceIdx < slices.length
      ? slices[activeSliceIdx]
      : null

  return (
    <div className="relative w-full h-full min-h-[460px] overflow-hidden select-none bg-card flex flex-col">
      {/* Viewport Top Left: SciChart-Style Interactive Cross-Section Scrubber Bar */}
      {sanitizedSlices.length > 0 && (
        <div className="absolute top-2.5 left-3 flex items-center gap-2 z-20 bg-card/90 dark:bg-neutral-900/90 backdrop-blur-md px-2.5 py-1.5 rounded-lg border border-border/70 shadow-md">
          {/* Stepper buttons & Play/Pause */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => handleSelectSlice(Math.max(0, activeSliceIdx - 1))}
              disabled={activeSliceIdx <= 0}
              className="h-6 w-6 rounded flex items-center justify-center hover:bg-muted disabled:opacity-30 cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
              title="Previous cross-section"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className={`h-6 px-1.5 rounded flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
                isPlaying
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                  : "hover:bg-muted text-muted-foreground hover:text-foreground"
              }`}
              title="Auto-step through timeline cross-sections"
            >
              {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span className="hidden sm:inline">{isPlaying ? "Pause" : "Play"}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSlice(Math.min(sanitizedSlices.length - 1, activeSliceIdx + 1))}
              disabled={activeSliceIdx >= sanitizedSlices.length - 1}
              className="h-6 w-6 rounded flex items-center justify-center hover:bg-muted disabled:opacity-30 cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
              title="Next cross-section"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Interactive Scrub Slider */}
          <div className="flex items-center gap-2 pl-1 border-l border-border/60">
            <input
              type="range"
              min={0}
              max={Math.max(0, sanitizedSlices.length - 1)}
              value={activeSliceIdx}
              onChange={(e) => handleSelectSlice(Number(e.target.value))}
              className="w-24 sm:w-36 h-1.5 accent-sky-400 cursor-pointer bg-muted rounded-lg"
              title="Drag slider to scrub cross-sections"
            />
            <span className="font-mono text-[11px] text-muted-foreground whitespace-nowrap">
              <strong className="text-sky-400 font-semibold">{activeSliceIdx + 1}</strong>
              <span className="opacity-50">/{sanitizedSlices.length}</span>
            </span>
          </div>

          {/* Active Slice Badge */}
          {currentActiveSlice && (
            <div className="hidden md:flex items-center gap-1.5 pl-2 border-l border-border/60 text-[11px] font-mono">
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-400 font-semibold">
                CP #{currentActiveSlice.checkpointId}
              </span>
              {currentActiveSlice.dominantFreq != null && currentActiveSlice.dominantFreq > 0 && (
                <span className="text-muted-foreground text-[10.5px]">
                  Peak: <strong className="text-foreground">{currentActiveSlice.dominantFreq.toFixed(1)} Hz</strong>
                </span>
              )}
            </div>
          )}
        </div>
      )}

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
      <div className="flex-1 min-h-0 w-full h-full flex flex-col overflow-hidden relative">
        {/* 3D WebGL Canvas Area */}
        {activeViewMode !== "2d" && (
          <div
            className={`relative w-full ${
              activeViewMode === "split" ? "h-[58%] min-h-[260px]" : "h-full"
            } overflow-hidden`}
          >
            <div
              ref={mountRef}
              className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
            />

            {/* Interactive Floating 3D Hover Tooltip */}
            {hoverTooltip && (
              <div
                className="absolute pointer-events-none z-30 px-2.5 py-1.5 rounded-md bg-card/95 border border-sky-500/50 backdrop-blur-md shadow-lg text-[10.5px] font-mono flex flex-col gap-0.5 transition-all"
                style={{
                  left: Math.min(hoverTooltip.x + 12, (mountRef.current?.clientWidth || 600) - 220),
                  top: Math.max(10, hoverTooltip.y - 50),
                }}
              >
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                  <span>#{hoverTooltip.checkpointId}</span>
                  {hoverTooltip.subLabel && (
                    <span className="text-[9.5px] font-normal text-muted-foreground truncate">
                      {hoverTooltip.subLabel}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span>
                    Freq: <strong className="text-sky-400 font-bold">{hoverTooltip.freq.toFixed(1)} Hz</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Amp: <strong className="text-foreground font-bold">{hoverTooltip.amp.toFixed(2)} {unitSuffix}</strong>
                  </span>
                </div>
                <span className="text-[9px] text-muted-foreground/75 font-sans italic">
                  Click slice to focus cross-section &amp; sidebar
                </span>
              </div>
            )}

            {/* Subtle Interaction Hint on 3D View */}
            <div className="absolute bottom-2 right-3 pointer-events-none text-[10px] text-muted-foreground/60 hidden md:block select-none z-10">
              <span>Scroll to Zoom · Drag to Rotate</span>
            </div>
          </div>
        )}

        {/* Synchronized 2D Cross-Section View (Simultaneously Displayed in Split Mode!) */}
        {activeViewMode !== "3d" && (
          <div
            className={`w-full ${
              activeViewMode === "split" ? "h-[42%] min-h-[190px]" : "h-full"
            } overflow-hidden`}
          >
            <WaterfallCrossSection2D
              slice={currentActiveSlice}
              allSlices={slices}
              currentIndex={activeSliceIdx}
              onSelectIndex={handleSelectSlice}
              unitSuffix={unitSuffix}
              maxFreqCutoff={maxFreqCutoff}
              ampScale={ampScale}
              colormap={colormap}
              isDark={isDark}
            />
          </div>
        )}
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
