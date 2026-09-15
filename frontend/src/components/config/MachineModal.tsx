import React, { useState, useEffect } from "react"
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
import { Machine, MachineCreate } from "@/services/api"

interface MachineModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: MachineCreate, id?: number) => Promise<void>
  initialData?: Machine | null
}

export const MachineModal: React.FC<MachineModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
}) => {
  const [formData, setFormData] = useState<MachineCreate>({
    work_center_id: "BLOCK",
    type: "CNC Milling 5-Axis",
    make: "",
    model: "",
    year_of_installation: new Date().getFullYear(),
    cnc_controller: "",
    cnc_controller_service: "OPC-UA",
    remarks: "",
    grid_u: 0,
    grid_v: 0,
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (initialData) {
      setFormData({
        work_center_id: initialData.work_center_id || "BLOCK",
        type: initialData.type || "",
        make: initialData.make || "",
        model: initialData.model || "",
        year_of_installation: initialData.year_of_installation || new Date().getFullYear(),
        cnc_controller: initialData.cnc_controller || "",
        cnc_controller_service: initialData.cnc_controller_service || "OPC-UA",
        remarks: initialData.remarks || "",
        grid_u: initialData.grid_u ?? 0,
        grid_v: initialData.grid_v ?? 0,
      })
    } else {
      setFormData({
        work_center_id: "BLOCK",
        type: "CNC Milling 5-Axis",
        make: "",
        model: "",
        year_of_installation: new Date().getFullYear(),
        cnc_controller: "",
        cnc_controller_service: "OPC-UA",
        remarks: "",
        grid_u: 0,
        grid_v: 0,
      })
    }
  }, [initialData, isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await onSave(formData, initialData?.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {initialData ? "Edit Machine Asset" : "Register New Machine"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Define machine specification, shopfloor line work center, and 3D floorplan coordinates.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Work Center / Line</Label>
              <Input
                placeholder="e.g. BLOCK, CRANK, HEAD"
                value={formData.work_center_id || ""}
                onChange={(e) =>
                  setFormData({ ...formData, work_center_id: e.target.value.toUpperCase() })
                }
                required
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Machine Type</Label>
              <Input
                placeholder="e.g. CNC Milling 5-Axis"
                value={formData.type || ""}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                required
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Manufacturer / Make</Label>
              <Input
                placeholder="e.g. Makino, DMG MORI, Junker"
                value={formData.make || ""}
                onChange={(e) => setFormData({ ...formData, make: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Model</Label>
              <Input
                placeholder="e.g. D500, NHX 4000"
                value={formData.model || ""}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">CNC Controller</Label>
              <Input
                placeholder="e.g. Fanuc 31i-B5, Siemens 840D"
                value={formData.cnc_controller || ""}
                onChange={(e) => setFormData({ ...formData, cnc_controller: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Year Installed</Label>
              <Input
                type="number"
                placeholder="e.g. 2022"
                value={formData.year_of_installation || ""}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    year_of_installation: parseInt(e.target.value) || undefined,
                  })
                }
                className="h-9 text-xs"
              />
            </div>
          </div>

          {/* Floorplan Isometric Grid Coordinates */}
          <div className="rounded-md border p-3 bg-muted/20 space-y-2">
            <div className="text-xs font-medium text-foreground flex items-center justify-between">
              <span>Isometric Shopfloor Position</span>
              <span className="text-[10px] text-muted-foreground font-mono">U, V Grid Plane</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Grid Coordinate U (Col)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={formData.grid_u ?? 0}
                  onChange={(e) =>
                    setFormData({ ...formData, grid_u: parseFloat(e.target.value) || 0 })
                  }
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Grid Coordinate V (Row)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={formData.grid_v ?? 0}
                  onChange={(e) =>
                    setFormData({ ...formData, grid_v: parseFloat(e.target.value) || 0 })
                  }
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Remarks / Operating Notes</Label>
            <Input
              placeholder="e.g. Spindle replaced on 2024-03, Critical bottleneck station"
              value={formData.remarks || ""}
              onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
              className="h-9 text-xs"
            />
          </div>

          <DialogFooter className="pt-3">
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
              {submitting ? "Saving..." : initialData ? "Update Machine" : "Save Machine"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
