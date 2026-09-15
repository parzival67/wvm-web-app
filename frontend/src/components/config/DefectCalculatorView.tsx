import React, { useState, useMemo } from "react"
import { Calculator, Zap, Info, Sliders, CheckCircle2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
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
}

export const DefectCalculatorView: React.FC<DefectCalculatorViewProps> = ({
  machines,
  masterTables,
}) => {
  const [selectedSensorId, setSelectedSensorId] = useState<string>("custom")
  const [noOfBalls, setNoOfBalls] = useState<number>(12)
  const [ballDiameter, setBallDiameter] = useState<number>(8.5)
  const [pitchDiameter, setPitchDiameter] = useState<number>(55.0)
  const [angle, setAngle] = useState<number>(15.0)
  const [rpm, setRpm] = useState<number>(1500)

  // When selecting a preset configured sensor, fill in its values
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
    <div className="space-y-6">
      {/* Preset Selector Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg border bg-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">Bearing Kinematic Defect Calculator</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Harris & ISO 10816 bearing fault frequencies for automated FFT spectral overlays.
          </p>
        </div>

        <div className="flex items-center gap-2 min-w-[280px]">
          <Label className="text-xs text-muted-foreground shrink-0">Load Preset:</Label>
          <Select value={selectedSensorId} onValueChange={handleSelectPreset}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Custom Parameters" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="custom">Custom Parameters (Manual Entry)</SelectItem>
              {masterTables.map((t) => {
                const m = machines.find((x) => x.id === t.machine_id)
                return (
                  <SelectItem key={t.id} value={String(t.id)}>
                    {t.device_id || `Node ${t.id}`} — {t.measurement_point} ({m?.work_center_id || "Line"})
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: Kinematic Parameters */}
        <Card className="lg:col-span-5 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Sliders className="h-4 w-4" />
              <span>Geometry & Operating Speed</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Adjust dimensional measurements and shaft speed
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label className="text-xs font-medium">Number of Rolling Elements ($N$)</Label>
                <span className="text-xs font-mono text-muted-foreground">{noOfBalls} balls</span>
              </div>
              <Input
                type="number"
                min="1"
                max="60"
                value={noOfBalls}
                onChange={(e) => setNoOfBalls(parseInt(e.target.value) || 0)}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Ball Diameter $d$ (mm)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={ballDiameter}
                  onChange={(e) => setBallDiameter(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Pitch Diameter $D$ (mm)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={pitchDiameter}
                  onChange={(e) => setPitchDiameter(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Contact Angle $\theta$ (deg)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={angle}
                  onChange={(e) => setAngle(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Shaft Speed (RPM)</Label>
                <Input
                  type="number"
                  step="10"
                  value={rpm}
                  onChange={(e) => setRpm(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            {/* Quick RPM Presets */}
            <div className="pt-2 border-t">
              <span className="text-[11px] text-muted-foreground block mb-1.5">Standard Speeds:</span>
              <div className="flex flex-wrap gap-1.5">
                {[750, 1500, 1800, 3000, 3600, 6000].map((presetRpm) => (
                  <Button
                    key={presetRpm}
                    variant={rpm === presetRpm ? "default" : "outline"}
                    size="sm"
                    onClick={() => setRpm(presetRpm)}
                    className="h-6 px-2 text-[11px] font-mono"
                  >
                    {presetRpm} RPM
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right: Calculated Defect Orders and Frequencies */}
        <div className="lg:col-span-7 space-y-4">
          {results ? (
            <>
              {/* Shaft Reference */}
              <div className="flex items-center justify-between p-3 rounded-lg border bg-card">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-amber-500" />
                  <span className="text-xs font-medium">Fundamental Shaft Speed (1X):</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold">{results.shaft_speed_hz.toFixed(2)} Hz</span>
                  <Badge variant="outline" className="text-[11px] font-mono">
                    {rpm} RPM
                  </Badge>
                </div>
              </div>

              {/* 4 Cards Grid for Fault Frequencies */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* BPFO */}
                <Card className="shadow-xs">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">BPFO</span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        Outer Race
                      </Badge>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-2xl font-bold font-mono tracking-tight text-foreground">
                        {results.bpfo_hz.toFixed(2)} <span className="text-xs font-normal text-muted-foreground">Hz</span>
                      </div>
                      <div className="text-xs font-mono text-muted-foreground">
                        Order: <strong>{results.bpfo_orders.toFixed(3)}X</strong>
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground pt-1 border-t">
                      Ball Pass Frequency Outer Race. Stationary raceway fault impacts.
                    </p>
                  </CardContent>
                </Card>

                {/* BPFI */}
                <Card className="shadow-xs">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">BPFI</span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        Inner Race
                      </Badge>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-2xl font-bold font-mono tracking-tight text-foreground">
                        {results.bpfi_hz.toFixed(2)} <span className="text-xs font-normal text-muted-foreground">Hz</span>
                      </div>
                      <div className="text-xs font-mono text-muted-foreground">
                        Order: <strong>{results.bpfi_orders.toFixed(3)}X</strong>
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground pt-1 border-t">
                      Ball Pass Frequency Inner Race. Rotating raceway with 1X sidebands.
                    </p>
                  </CardContent>
                </Card>

                {/* BSF */}
                <Card className="shadow-xs">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">BSF</span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        Ball Spin
                      </Badge>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-2xl font-bold font-mono tracking-tight text-foreground">
                        {results.bsf_hz.toFixed(2)} <span className="text-xs font-normal text-muted-foreground">Hz</span>
                      </div>
                      <div className="text-xs font-mono text-muted-foreground">
                        Order: <strong>{results.bsf_orders.toFixed(3)}X</strong>
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground pt-1 border-t">
                      Ball Spin Frequency. Rolling element surface spalling / flat spots.
                    </p>
                  </CardContent>
                </Card>

                {/* FTF */}
                <Card className="shadow-xs">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">FTF</span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        Cage / Train
                      </Badge>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-2xl font-bold font-mono tracking-tight text-foreground">
                        {results.ftf_hz.toFixed(2)} <span className="text-xs font-normal text-muted-foreground">Hz</span>
                      </div>
                      <div className="text-xs font-mono text-muted-foreground">
                        Order: <strong>{results.ftf_orders.toFixed(3)}X</strong>
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground pt-1 border-t">
                      Fundamental Train Frequency. Cage pocket wear or retainer defects.
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Mathematical formulation reference card */}
              <div className="p-3 rounded-lg border bg-muted/20 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-medium text-foreground">
                  <Info className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>ISO Formula Definition (γ = (d / D) · cos θ):</span>
                </div>
                <div className="font-mono text-[11px] text-muted-foreground grid grid-cols-2 gap-2">
                  <div>BPFO = (N/2) * (1 - γ) * fr</div>
                  <div>BPFI = (N/2) * (1 + γ) * fr</div>
                  <div>BSF = (D/2d) * (1 - γ²) * fr</div>
                  <div>FTF = 0.5 * (1 - γ) * fr</div>
                </div>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-muted-foreground border rounded-lg">
              Enter valid bearing geometry parameters to compute defect orders.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
