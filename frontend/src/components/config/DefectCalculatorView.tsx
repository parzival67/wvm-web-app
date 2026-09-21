import React, { useState, useMemo, useEffect } from "react"
import { Zap, Info, Sliders } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Machine, MasterTable, computeBearingDefectsLocally } from "@/services/api"

interface DefectCalculatorViewProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialSensorId?: number
}

export const DefectCalculatorView: React.FC<DefectCalculatorViewProps> = ({
  machines,
  masterTables,
  initialSensorId,
}) => {
  const [selectedSensorId, setSelectedSensorId] = useState<string>(() =>
    initialSensorId ? String(initialSensorId) : "custom"
  )
  const [noOfBalls, setNoOfBalls] = useState<number>(12)
  const [ballDiameter, setBallDiameter] = useState<number>(8.5)
  const [pitchDiameter, setPitchDiameter] = useState<number>(55.0)
  const [angle, setAngle] = useState<number>(15.0)
  const [rpm, setRpm] = useState<number>(1500)

  useEffect(() => {
    if (initialSensorId) {
      handleSelectPreset(String(initialSensorId))
    }
  }, [initialSensorId])

  const handleSelectPreset = (sensorIdStr: string) => {
    setSelectedSensorId(sensorIdStr)
    if (sensorIdStr !== "custom") {
      const sensor = masterTables.find((t) => t.id === Number(sensorIdStr))
      if (sensor) {
        if (sensor.no_of_balls) setNoOfBalls(sensor.no_of_balls)
        if (sensor.ball_circle_diameter) setBallDiameter(sensor.ball_circle_diameter)
        if (sensor.pitch_circle_diameter) setPitchDiameter(sensor.pitch_circle_diameter)
        if (sensor.angle !== null && sensor.angle !== undefined) setAngle(sensor.angle)
        if (sensor.rpm) setRpm(sensor.rpm)
      }
    }
  }

  const results = useMemo(() => {
    if (!noOfBalls || !ballDiameter || !pitchDiameter || angle === null || !rpm) {
      return null
    }
    return computeBearingDefectsLocally({
      no_of_balls: noOfBalls,
      ball_circle_diameter: ballDiameter,
      pitch_circle_diameter: pitchDiameter,
      angle: angle,
      rpm: rpm,
    })
  }, [noOfBalls, ballDiameter, pitchDiameter, angle, rpm])

  return (
    <div className="space-y-3.5">
      {/* Header Banner Space with solid Background Accent - No gradients */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-md border bg-muted/60">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded bg-background border flex items-center justify-center font-bold text-xs text-foreground">
            ISO
          </div>
          <span className="text-xs font-bold tracking-wide text-foreground uppercase">
            Bearing Kinematic Defect Order Calculator
          </span>
        </div>

        <div className="flex items-center gap-2 min-w-[260px]">
          <Label className="text-xs text-muted-foreground shrink-0 font-medium">Preset:</Label>
          <Select value={selectedSensorId} onValueChange={handleSelectPreset}>
            <SelectTrigger className="h-7 text-xs rounded-[3px] bg-background">
              <SelectValue placeholder="Custom Parameters" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="custom">Manual Parameter Entry</SelectItem>
              {masterTables.map((t) => {
                const m = machines.find((x) => x.id === t.machine_id)
                return (
                  <SelectItem key={t.id} value={String(t.id)}>
                    {t.device_id || `Node ${t.id}`} — {t.measurement_point} ({m?.type || "Machine"})
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left Card: Kinematic Parameters */}
        <Card className="lg:col-span-5 shadow-xs rounded-md border bg-card overflow-hidden">
          <CardHeader className="p-3 pb-2 border-b bg-muted/50 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-bold flex items-center gap-1.5 text-foreground">
              <Sliders className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Bearing Parameters &amp; Speed</span>
            </CardTitle>
            <span className="text-[10px] font-sans text-muted-foreground">Harris &amp; ISO 15243</span>
          </CardHeader>
          
          <CardContent className="p-3 space-y-2.5">
            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <Label className="text-xs font-semibold font-sans">Rolling Elements (N)</Label>
                <span className="text-xs font-sans text-foreground font-bold tabular-nums">{noOfBalls} balls</span>
              </div>
              <Input
                type="number"
                min="1"
                max="60"
                value={noOfBalls}
                onChange={(e) => setNoOfBalls(parseInt(e.target.value) || 0)}
                className="h-7.5 text-xs font-sans tabular-nums rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold font-sans">Ball Dia. d (mm)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={ballDiameter}
                  onChange={(e) => setBallDiameter(parseFloat(e.target.value) || 0)}
                  className="h-7.5 text-xs font-sans tabular-nums rounded-md"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold font-sans">Pitch Dia. D (mm)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={pitchDiameter}
                  onChange={(e) => setPitchDiameter(parseFloat(e.target.value) || 0)}
                  className="h-7.5 text-xs font-sans tabular-nums rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold font-sans">Contact Angle θ (°)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={angle}
                  onChange={(e) => setAngle(parseFloat(e.target.value) || 0)}
                  className="h-7.5 text-xs font-sans tabular-nums rounded-md"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold font-sans">Speed (RPM)</Label>
                <Input
                  type="number"
                  step="10"
                  value={rpm}
                  onChange={(e) => setRpm(parseFloat(e.target.value) || 0)}
                  className="h-7.5 text-xs font-sans tabular-nums rounded-md"
                />
              </div>
            </div>

            {/* Quick RPM Presets */}
            <div className="pt-2 border-t">
              <span className="text-[10px] text-muted-foreground block mb-1 font-semibold font-sans">Standard Machine Speeds:</span>
              <div className="flex flex-wrap gap-1">
                {[750, 1500, 1800, 3000, 3600].map((presetRpm) => (
                  <Button
                    key={presetRpm}
                    variant={rpm === presetRpm ? "default" : "outline"}
                    size="sm"
                    onClick={() => setRpm(presetRpm)}
                    className="h-5.5 px-2 text-[10px] font-sans tabular-nums rounded-md"
                  >
                    {presetRpm} RPM
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right Section: Calculated Defect Orders and Frequencies */}
        <div className="lg:col-span-7 space-y-2.5">
          {results ? (
            <>
              {/* Fundamental Shaft Speed Ribbon */}
              <div className="flex items-center justify-between p-2.5 rounded-md border bg-card shadow-xs">
                <div className="flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold">Fundamental Shaft Speed (1X):</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-foreground">
                    {results.shaft_speed_hz.toFixed(2)} Hz
                  </span>
                  <Badge variant="outline" className="text-[10px] font-mono rounded-[2px] px-1.5 py-0 text-foreground">
                    {rpm} RPM
                  </Badge>
                </div>
              </div>

              {/* 4 Characteristic Defect Cards - Solid clean design */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* BPFO */}
                <Card className="shadow-xs rounded-md border bg-card overflow-hidden">
                  <CardContent className="p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">BPFO</span>
                      <Badge variant="outline" className="font-mono text-[9px] rounded-[2px] px-1 py-0 text-muted-foreground bg-muted/50">
                        Outer Race
                      </Badge>
                    </div>
                    <div className="text-lg font-bold font-mono text-foreground">
                      {results.bpfo_hz.toFixed(2)} <span className="text-[11px] font-normal text-muted-foreground">Hz</span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      Order: <strong className="text-foreground font-bold">{results.bpfo_orders.toFixed(3)}X</strong>
                    </div>
                  </CardContent>
                </Card>

                {/* BPFI */}
                <Card className="shadow-xs rounded-md border bg-card overflow-hidden">
                  <CardContent className="p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">BPFI</span>
                      <Badge variant="outline" className="font-mono text-[9px] rounded-[2px] px-1 py-0 text-muted-foreground bg-muted/50">
                        Inner Race
                      </Badge>
                    </div>
                    <div className="text-lg font-bold font-mono text-foreground">
                      {results.bpfi_hz.toFixed(2)} <span className="text-[11px] font-normal text-muted-foreground">Hz</span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      Order: <strong className="text-foreground font-bold">{results.bpfi_orders.toFixed(3)}X</strong>
                    </div>
                  </CardContent>
                </Card>

                {/* BSF */}
                <Card className="shadow-xs rounded-md border bg-card overflow-hidden">
                  <CardContent className="p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">BSF</span>
                      <Badge variant="outline" className="font-mono text-[9px] rounded-[2px] px-1 py-0 text-muted-foreground bg-muted/50">
                        Ball Spin
                      </Badge>
                    </div>
                    <div className="text-lg font-bold font-mono text-foreground">
                      {results.bsf_hz.toFixed(2)} <span className="text-[11px] font-normal text-muted-foreground">Hz</span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      Order: <strong className="text-foreground font-bold">{results.bsf_orders.toFixed(3)}X</strong>
                    </div>
                  </CardContent>
                </Card>

                {/* FTF */}
                <Card className="shadow-xs rounded-md border bg-card overflow-hidden">
                  <CardContent className="p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">FTF</span>
                      <Badge variant="outline" className="font-mono text-[9px] rounded-[2px] px-1 py-0 text-muted-foreground bg-muted/50">
                        Cage / Train
                      </Badge>
                    </div>
                    <div className="text-lg font-bold font-mono text-foreground">
                      {results.ftf_hz.toFixed(2)} <span className="text-[11px] font-normal text-muted-foreground">Hz</span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      Order: <strong className="text-foreground font-bold">{results.ftf_orders.toFixed(3)}X</strong>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* ISO Kinematic Formulation Box */}
              <div className="p-2.5 rounded-md border bg-muted/40 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-foreground text-[11px]">
                  <Info className="h-3 w-3 text-muted-foreground" />
                  <span>ISO 15243 Kinematic Formulas: γ = (d / D) · cos θ</span>
                </div>
                <div className="font-mono text-[10px] text-muted-foreground grid grid-cols-2 gap-1.5">
                  <div>BPFO = (N/2)·(1 - γ)·fr</div>
                  <div>BPFI = (N/2)·(1 + γ)·fr</div>
                  <div>BSF = (D/2d)·(1 - γ²)·fr</div>
                  <div>FTF = 0.5·(1 - γ)·fr</div>
                </div>
              </div>
            </>
          ) : (
            <div className="p-6 text-center text-xs text-muted-foreground border rounded-md">
              Enter valid bearing geometry parameters to compute defect orders.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
