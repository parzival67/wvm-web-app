import React, { useState } from "react"
import { Grid, Save, Move, Layers, Check } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Machine } from "@/services/api"

interface IsometricPlacementViewProps {
  machines: Machine[]
  onUpdateLayout: (id: number, grid_u: number, grid_v: number, line_name?: string) => Promise<void>
}

export const IsometricPlacementView: React.FC<IsometricPlacementViewProps> = ({
  machines,
  onUpdateLayout,
}) => {
  const [positions, setPositions] = useState<{ [id: number]: { u: number; v: number; line: string } }>(
    () => {
      const initial: { [id: number]: { u: number; v: number; line: string } } = {}
      machines.forEach((m) => {
        initial[m.id] = {
          u: m.grid_u ?? 0,
          v: m.grid_v ?? 0,
          line: m.work_center_id || "BLOCK",
        }
      })
      return initial
    }
  )
  const [savingId, setSavingId] = useState<number | null>(null)
  const [savedId, setSavedId] = useState<number | null>(null)

  const handleCoordinateChange = (id: number, field: "u" | "v", value: number) => {
    setPositions((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        [field]: value,
      },
    }))
  }

  const handleSave = async (id: number) => {
    const pos = positions[id]
    if (!pos) return
    setSavingId(id)
    try {
      await onUpdateLayout(id, pos.u, pos.v, pos.line)
      setSavedId(id)
      setTimeout(() => setSavedId(null), 2000)
    } finally {
      setSavingId(null)
    }
  }

  // Calculate layout bounds for mini-map
  const uValues = Object.values(positions).map((p) => p.u)
  const vValues = Object.values(positions).map((p) => p.v)
  const minU = Math.min(0, ...uValues)
  const maxU = Math.max(3, ...uValues)
  const minV = Math.min(0, ...vValues)
  const maxV = Math.max(3, ...vValues)

  return (
    <div className="space-y-6">
      {/* Overview Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border bg-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Grid className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">Isometric Shopfloor Grid Layout Coordinator</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Configure machine $(U, V)$ spatial placement on the isometric shopfloor plane.
          </p>
        </div>
        <Badge variant="outline" className="font-mono text-xs w-fit">
          Grid Origin: (0, 0)
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left side: Coordinate adjustment table */}
        <Card className="lg:col-span-7 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Move className="h-4 w-4" />
              <span>Machine Coordinate Matrix</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Directly fine-tune position coordinates for the 3D isometric overview screen
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {machines.map((machine) => {
              const pos = positions[machine.id] || { u: 0, v: 0, line: machine.work_center_id || "LINE" }
              const isSaving = savingId === machine.id
              const isSaved = savedId === machine.id

              return (
                <div
                  key={machine.id}
                  className="flex items-center justify-between p-2.5 rounded-md border bg-card/60 hover:bg-muted/30 transition-colors gap-3"
                >
                  <div className="flex-1 min-w-[140px]">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
                        {pos.line}
                      </Badge>
                      <span className="text-xs font-semibold text-foreground truncate">
                        {machine.type}
                      </span>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-mono truncate">
                      {machine.make} {machine.model} (ID: #{machine.id})
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-mono text-muted-foreground">U:</span>
                      <Input
                        type="number"
                        step="0.5"
                        value={pos.u}
                        onChange={(e) =>
                          handleCoordinateChange(machine.id, "u", parseFloat(e.target.value) || 0)
                        }
                        className="h-7 w-16 text-xs font-mono text-center p-1"
                      />
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-mono text-muted-foreground">V:</span>
                      <Input
                        type="number"
                        step="0.5"
                        value={pos.v}
                        onChange={(e) =>
                          handleCoordinateChange(machine.id, "v", parseFloat(e.target.value) || 0)
                        }
                        className="h-7 w-16 text-xs font-mono text-center p-1"
                      />
                    </div>

                    <Button
                      variant={isSaved ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleSave(machine.id)}
                      disabled={isSaving}
                      className="h-7 px-2.5 text-xs gap-1 shadow-xs"
                    >
                      {isSaved ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <Save className="h-3 w-3" />
                          <span>Apply</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        {/* Right side: 2D Floorplan Visual Minimap */}
        <Card className="lg:col-span-5 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Layers className="h-4 w-4" />
              <span>Floorplan Layout Preview</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Schematic map of machine positions on the (U, V) grid
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative w-full h-80 rounded-lg border bg-muted/20 flex items-center justify-center p-4 overflow-hidden">
              <svg className="w-full h-full" viewBox="0 0 320 240">
                {/* Background Grid Lines */}
                <defs>
                  <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
                    <path
                      d="M 24 0 L 0 0 0 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="0.5"
                      className="text-border"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#grid)" />

                {/* Plot machines on grid */}
                {machines.map((machine) => {
                  const pos = positions[machine.id] || { u: 0, v: 0, line: "BLOCK" }
                  // Map U and V to SVG coordinates
                  const normX = ((pos.u - minU) / Math.max(1, maxU - minU + 1)) * 240 + 40
                  const normY = ((pos.v - minV) / Math.max(1, maxV - minV + 1)) * 160 + 40

                  return (
                    <g key={machine.id} transform={`translate(${normX}, ${normY})`} className="cursor-pointer">
                      {/* Machine base icon */}
                      <rect
                        x="-20"
                        y="-14"
                        width="40"
                        height="28"
                        rx="4"
                        className="fill-card stroke-primary"
                        strokeWidth="1.5"
                      />
                      <text
                        x="0"
                        y="-2"
                        textAnchor="middle"
                        className="fill-foreground text-[8px] font-bold font-mono"
                      >
                        #{machine.id}
                      </text>
                      <text
                        x="0"
                        y="8"
                        textAnchor="middle"
                        className="fill-muted-foreground text-[7px] font-mono"
                      >
                        [{pos.u},{pos.v}]
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 text-center">
              Coordinates automatically drive the 3D isometric SVG engine in the Live Fleet view.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
