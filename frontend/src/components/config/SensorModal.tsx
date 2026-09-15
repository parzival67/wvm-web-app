import React, { useState, useEffect, useMemo } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Machine,
  MasterTable,
  MasterTableCreate,
  computeBearingDefectsLocally,
} from "@/services/api"

interface SensorModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: MasterTableCreate, id?: number) => Promise<void>
  machines: Machine[]
  initialData?: MasterTable | null
  preselectedMachineId?: number
}

export const SensorModal: React.FC<SensorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  machines,
  initialData,
  preselectedMachineId,
}) => {
  const [machineId, setMachineId] = useState<number>(
    initialData?.machine_id || preselectedMachineId || (machines[0]?.id ?? 1)
  )
  const [deviceId, setDeviceId] = useState(initialData?.device_id || "WVM_NODE_01")
  const [measurementPoint, setMeasurementPoint] = useState(
    initialData?.measurement_point || "Spindle DE (Drive End)"
  )
  const [noOfBalls, setNoOfBalls] = useState<number>(initialData?.no_of_balls || 12)
  const [ballDiameter, setBallDiameter] = useState<number>(
    initialData?.ball_circle_diameter || 8.5
  )
  const [pitchDiameter, setPitchDiameter] = useState<number>(
    initialData?.pitch_circle_diameter || 55.0
  )
  const [contactAngle, setContactAngle] = useState<number>(initialData?.angle ?? 15.0)
  const [rpm, setRpm] = useState<number>(initialData?.rpm || 1500)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (initialData) {
      setMachineId(initialData.machine_id)
      setDeviceId(initialData.device_id || "")
      setMeasurementPoint(initialData.measurement_point || "")
      setNoOfBalls(initialData.no_of_balls || 12)
      setBallDiameter(initialData.ball_circle_diameter || 8.5)
      setPitchDiameter(initialData.pitch_circle_diameter || 55.0)
      setContactAngle(initialData.angle ?? 15.0)
      setRpm(initialData.rpm || 1500)
    } else {
      setMachineId(preselectedMachineId || (machines[0]?.id ?? 1))
      setDeviceId(`WVM_NODE_${String(Math.floor(Math.random() * 90) + 10)}`)
      setMeasurementPoint("Spindle DE (Drive End)")
      setNoOfBalls(12)
      setBallDiameter(8.5)
      setPitchDiameter(55.0)
      setContactAngle(15.0)
      setRpm(1500)
    }
  }, [initialData, preselectedMachineId, isOpen, machines])

  // Live preview calculation of defect frequencies
  const liveDefects = useMemo(() => {
    if (
      !noOfBalls ||
      !ballDiameter ||
      !pitchDiameter ||
      contactAngle === null ||
      contactAngle === undefined ||
      !rpm
    ) {
      return null
    }
    return computeBearingDefectsLocally({
      no_of_balls: noOfBalls,
      ball_circle_diameter: ballDiameter,
      pitch_circle_diameter: pitchDiameter,
      angle: contactAngle,
      rpm,
    })
  }, [noOfBalls, ballDiameter, pitchDiameter, contactAngle, rpm])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const payload: MasterTableCreate = {
        machine_id: machineId,
        device_id: deviceId,
        measurement_point: measurementPoint,
        no_of_balls: Number(noOfBalls),
        ball_circle_diameter: Number(ballDiameter),
        pitch_circle_diameter: Number(pitchDiameter),
        angle: Number(contactAngle),
        rpm: Number(rpm),
      }
      await onSave(payload, initialData?.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {initialData ? "Edit Sensor & Checkpoint Mapping" : "Map Wireless Sensor Node"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Bind a WVM vibration sensor node to a physical machine checkpoint and configure bearing kinematics.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Target Machine */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Assigned Machine</Label>
            <Select
              value={String(machineId)}
              onValueChange={(val) => setMachineId(Number(val))}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Select target machine" />
              </SelectTrigger>
              <SelectContent>
                {machines.map((m) => (
                  <SelectItem key={m.id} value={String(m.id)}>
                    [{m.work_center_id || "LINE"}] {m.type} - {m.make} {m.model} (ID: #{m.id})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Measurement Point Label</Label>
              <Input
                placeholder="e.g. Spindle DE, Motor NDE"
                value={measurementPoint}
                onChange={(e) => setMeasurementPoint(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Sensor Device ID / MAC</Label>
              <Input
                placeholder="e.g. WVM_NODE_01"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value.toUpperCase())}
                required
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          {/* Bearing Kinematics Section */}
          <div className="rounded-md border p-3 bg-muted/20 space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <span className="text-xs font-semibold">Bearing Kinematic Parameters</span>
                <p className="text-[10px] text-muted-foreground">
                  Used for real-time calculation of BPFO, BPFI, BSF, and FTF fault frequencies
                </p>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono">
                ISO Defect Formula
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">No. of Balls ($N$)</Label>
                <Input
                  type="number"
                  min="1"
                  max="64"
                  value={noOfBalls}
                  onChange={(e) => setNoOfBalls(parseInt(e.target.value) || 0)}
                  required
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Ball Diam. $d$ (mm)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={ballDiameter}
                  onChange={(e) => setBallDiameter(parseFloat(e.target.value) || 0)}
                  required
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Pitch Diam. $D$ (mm)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={pitchDiameter}
                  onChange={(e) => setPitchDiameter(parseFloat(e.target.value) || 0)}
                  required
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Contact Angle $\theta$ (°)</Label>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  max="45"
                  value={contactAngle}
                  onChange={(e) => setContactAngle(parseFloat(e.target.value) || 0)}
                  required
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Nominal Shaft Speed (RPM)</Label>
                <Input
                  type="number"
                  step="1"
                  value={rpm}
                  onChange={(e) => setRpm(parseFloat(e.target.value) || 0)}
                  required
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            {/* Live Defect Computation Preview */}
            {liveDefects && (
              <div className="rounded border bg-card p-2 text-xs space-y-1 mt-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground mb-1">
                  <span>Computed Defect Orders:</span>
                  <span className="font-mono">1X Shaft: {liveDefects.shaft_speed_hz.toFixed(1)} Hz</span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="bg-muted/40 rounded p-1.5">
                    <span className="text-[10px] text-muted-foreground block">BPFO</span>
                    <span className="font-mono font-bold text-xs">{liveDefects.bpfo_orders.toFixed(2)}X</span>
                    <span className="text-[10px] text-muted-foreground block">{liveDefects.bpfo_hz.toFixed(1)} Hz</span>
                  </div>
                  <div className="bg-muted/40 rounded p-1.5">
                    <span className="text-[10px] text-muted-foreground block">BPFI</span>
                    <span className="font-mono font-bold text-xs">{liveDefects.bpfi_orders.toFixed(2)}X</span>
                    <span className="text-[10px] text-muted-foreground block">{liveDefects.bpfi_hz.toFixed(1)} Hz</span>
                  </div>
                  <div className="bg-muted/40 rounded p-1.5">
                    <span className="text-[10px] text-muted-foreground block">BSF</span>
                    <span className="font-mono font-bold text-xs">{liveDefects.bsf_orders.toFixed(2)}X</span>
                    <span className="text-[10px] text-muted-foreground block">{liveDefects.bsf_hz.toFixed(1)} Hz</span>
                  </div>
                  <div className="bg-muted/40 rounded p-1.5">
                    <span className="text-[10px] text-muted-foreground block">FTF</span>
                    <span className="font-mono font-bold text-xs">{liveDefects.ftf_orders.toFixed(2)}X</span>
                    <span className="text-[10px] text-muted-foreground block">{liveDefects.ftf_hz.toFixed(1)} Hz</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="text-xs shadow-xs">
              {submitting ? "Saving..." : initialData ? "Update Mapping" : "Save Sensor Mapping"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
