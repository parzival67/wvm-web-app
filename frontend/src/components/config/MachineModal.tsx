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
    type: "CNC Milling 5-Axis",
    make: "",
    model: "",
    year_of_installation: new Date().getFullYear(),
    cnc_controller: "",
    cnc_controller_service: "OPC-UA",
    remarks: "",
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (initialData) {
      setFormData({
        type: initialData.type || "",
        make: initialData.make || "",
        model: initialData.model || "",
        year_of_installation: initialData.year_of_installation || new Date().getFullYear(),
        cnc_controller: initialData.cnc_controller || "",
        cnc_controller_service: initialData.cnc_controller_service || "OPC-UA",
        remarks: initialData.remarks || "",
      })
    } else {
      setFormData({
        type: "CNC Milling 5-Axis",
        make: "",
        model: "",
        year_of_installation: new Date().getFullYear(),
        cnc_controller: "",
        cnc_controller_service: "OPC-UA",
        remarks: "",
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
      <DialogContent className="sm:max-w-[480px] p-5 rounded-md">
        <DialogHeader className="pb-2 border-b">
          <DialogTitle className="text-sm font-bold tracking-tight">
            {initialData ? "Edit Machine Asset" : "Register Machine Asset"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Configure machine technical specification and CNC communication interface.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3 pt-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Machine Type / Classification</Label>
            <Input
              placeholder="e.g. CNC Milling 5-Axis, Grinding Center, Lathe"
              value={formData.type || ""}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              required
              className="h-8 text-xs rounded-[3px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Manufacturer / Make</Label>
              <Input
                placeholder="e.g. Makino, DMG MORI, Junker"
                value={formData.make || ""}
                onChange={(e) => setFormData({ ...formData, make: e.target.value })}
                className="h-8 text-xs rounded-[3px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Model Name / Number</Label>
              <Input
                placeholder="e.g. D500, NHX 4000"
                value={formData.model || ""}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                className="h-8 text-xs rounded-[3px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">CNC Controller</Label>
              <Input
                placeholder="e.g. Fanuc 31i-B5, Siemens 840D"
                value={formData.cnc_controller || ""}
                onChange={(e) => setFormData({ ...formData, cnc_controller: e.target.value })}
                className="h-8 text-xs rounded-[3px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Installation Year</Label>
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
                className="h-8 text-xs rounded-[3px] font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Remarks / Operational Role</Label>
            <Input
              placeholder="e.g. Roughing spindle, Critical bottleneck cell"
              value={formData.remarks || ""}
              onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
              className="h-8 text-xs rounded-[3px]"
            />
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="h-8 text-xs rounded-[3px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="h-8 text-xs rounded-[3px] shadow-xs"
            >
              {submitting ? "Saving..." : initialData ? "Update Machine" : "Save Machine"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
