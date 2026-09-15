import React, { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Machine, MachineCreate } from "@/services/api"
import { Cpu, Factory, Settings2, Calendar } from "lucide-react"

interface MachineModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: MachineCreate, id?: number) => Promise<void>
  initialData?: Machine | null
}

const MACHINE_TYPES = [
  "CNC Milling 5-Axis",
  "Vertical Machining Center",
  "Horizontal Machining Center",
  "Drill-Tap Center",
  "Boring Mill",
  "CNC Crankshaft Lathe",
  "Journal Grinder",
  "Superfinisher",
  "Valve Seat Grinder",
  "Leak Tester",
  "Custom / Other",
]

const MANUFACTURERS = [
  "Makino",
  "DMG MORI",
  "Mazak",
  "Junker",
  "EMAG",
  "Landis",
  "Brother",
  "Chiron",
  "Heller",
  "TBT",
  "Custom / Other",
]

const CNC_CONTROLLERS = [
  "FANUC 31i-B5",
  "FANUC 0i-MF",
  "Siemens Sinumerik 840D",
  "Heidenhain TNC 640",
  "Brother CNC-C00",
  "Mazatrol SmoothX",
  "CELOS with MAPPS V",
  "Custom / Other",
]

export const MachineModal: React.FC<MachineModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
}) => {
  const [selectedType, setSelectedType] = useState("CNC Milling 5-Axis")
  const [customType, setCustomType] = useState("")

  const [selectedMake, setSelectedMake] = useState("Makino")
  const [customMake, setCustomMake] = useState("")

  const [model, setModel] = useState("D500")

  const [selectedController, setSelectedController] = useState("FANUC 31i-B5")
  const [customController, setCustomController] = useState("")

  const [yearOfInstallation, setYearOfInstallation] = useState<number>(2022)
  const [remarks, setRemarks] = useState("Machining Cell 1")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (initialData) {
      if (MACHINE_TYPES.includes(initialData.type || "")) {
        setSelectedType(initialData.type || "CNC Milling 5-Axis")
        setCustomType("")
      } else {
        setSelectedType("Custom / Other")
        setCustomType(initialData.type || "")
      }

      if (MANUFACTURERS.includes(initialData.make || "")) {
        setSelectedMake(initialData.make || "Makino")
        setCustomMake("")
      } else {
        setSelectedMake("Custom / Other")
        setCustomMake(initialData.make || "")
      }

      setModel(initialData.model || "")

      if (CNC_CONTROLLERS.includes(initialData.cnc_controller || "")) {
        setSelectedController(initialData.cnc_controller || "FANUC 31i-B5")
        setCustomController("")
      } else {
        setSelectedController("Custom / Other")
        setCustomController(initialData.cnc_controller || "")
      }

      setYearOfInstallation(initialData.year_of_installation || 2022)
      setRemarks(initialData.remarks || "")
    } else {
      setSelectedType("CNC Milling 5-Axis")
      setCustomType("")
      setSelectedMake("Makino")
      setCustomMake("")
      setModel("D500")
      setSelectedController("FANUC 31i-B5")
      setCustomController("")
      setYearOfInstallation(2022)
      setRemarks("Operation 10 - Roughing")
    }
  }, [initialData, isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)

    const finalType = selectedType === "Custom / Other" ? customType : selectedType
    const finalMake = selectedMake === "Custom / Other" ? customMake : selectedMake
    const finalController =
      selectedController === "Custom / Other" ? customController : selectedController

    const payload: MachineCreate = {
      type: finalType,
      make: finalMake,
      model: model.trim(),
      year_of_installation: Number(yearOfInstallation) || undefined,
      cnc_controller: finalController,
      remarks: remarks.trim() || undefined,
    }

    try {
      await onSave(payload, initialData?.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[560px] p-0 overflow-hidden rounded-md border bg-background shadow-lg">
        {/* Title Header with solid background accent - No gradients */}
        <DialogHeader className="px-4 py-3 bg-muted/60 border-b">
          <DialogTitle className="text-xs font-bold tracking-wide text-foreground flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-5 w-5 rounded bg-background border flex items-center justify-center text-muted-foreground">
                <Factory className="h-3 w-3" />
              </div>
              <span className="uppercase">{initialData ? "Edit Machine Asset" : "Register Machine Asset"}</span>
            </div>

          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          {/* SECTION 1: Machine Identity */}
          <div className="rounded-md border bg-card overflow-hidden">
            <div className="bg-muted/50 px-3 py-1.5 border-b flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold text-foreground">1. Machine Identity</span>
            </div>

            <div className="p-3 space-y-2.5">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">Machine Type / Process</Label>
                <Select value={selectedType} onValueChange={setSelectedType}>
                  <SelectTrigger className="h-7 text-xs rounded-[3px]">
                    <SelectValue placeholder="Select machine type" />
                  </SelectTrigger>
                  <SelectContent>
                    {MACHINE_TYPES.map((t) => (
                      <SelectItem key={t} value={t} className="text-xs">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedType === "Custom / Other" && (
                  <Input
                    placeholder="Enter custom machine type"
                    value={customType}
                    onChange={(e) => setCustomType(e.target.value)}
                    required
                    className="h-7 text-xs rounded-[3px] mt-1"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-foreground">Manufacturer (Make)</Label>
                  <Select value={selectedMake} onValueChange={setSelectedMake}>
                    <SelectTrigger className="h-7 text-xs rounded-[3px]">
                      <SelectValue placeholder="Select make" />
                    </SelectTrigger>
                    <SelectContent>
                      {MANUFACTURERS.map((m) => (
                        <SelectItem key={m} value={m} className="text-xs">
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedMake === "Custom / Other" && (
                    <Input
                      placeholder="Enter manufacturer name"
                      value={customMake}
                      onChange={(e) => setCustomMake(e.target.value)}
                      required
                      className="h-7 text-xs rounded-[3px] mt-1"
                    />
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-foreground">Model / Identifier</Label>
                  <Input
                    placeholder="e.g. D500, NHX 4000"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    required
                    className="h-7 text-xs font-mono rounded-[3px]"
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2 border-t flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="text-xs rounded-[3px] h-7 px-3"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="text-xs font-semibold rounded-[3px] h-7 px-4 shadow-xs"
            >
              {submitting ? "Saving..." : initialData ? "Update Machine" : "Register Machine"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
