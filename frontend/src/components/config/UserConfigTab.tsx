import React, { useState, useEffect, useMemo } from "react"
import {
  MapPin,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  Server,
  AlertCircle,
  Network,
} from "lucide-react"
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  api,
  PhysicalLocation,
  PhysicalLocationCreate,
  EdgeGatewayRecord,
} from "@/services/api"

interface UserConfigTabProps {
  searchQuery?: string
  onRefreshData?: () => void
}

export const UserConfigTab: React.FC<UserConfigTabProps> = ({
  searchQuery = "",
  onRefreshData,
}) => {
  const [locations, setLocations] = useState<PhysicalLocation[]>([])
  const [gateways, setGateways] = useState<EdgeGatewayRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Add / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingLocation, setEditingLocation] = useState<PhysicalLocation | null>(null)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [selectedGatewayId, setSelectedGatewayId] = useState<string>("__NONE__")
  const [modalSubmitting, setModalSubmitting] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  // Delete confirm modal state
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Fetch locations and edge gateways
  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [locsRes, gwsRes] = await Promise.all([
        api.getLocations(),
        api.getEdgeGateways().catch(() => [] as EdgeGatewayRecord[]),
      ])
      setLocations(locsRes)
      setGateways(gwsRes)
    } catch (err: any) {
      console.error("Error loading user configuration data:", err)
      setError(err?.response?.data?.detail || "Failed to load configuration data.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenAdd = () => {
    setEditingLocation(null)
    setName("")
    setDescription("")
    setSelectedGatewayId(gateways.length > 0 ? gateways[0].gateway_id : "__NONE__")
    setModalError(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (loc: PhysicalLocation) => {
    setEditingLocation(loc)
    setName(loc.name)
    setDescription(loc.description || "")
    setSelectedGatewayId(loc.aggregator_id || "__NONE__")
    setModalError(null)
    setIsModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setModalError("Location name is required.")
      return
    }

    setModalSubmitting(true)
    setModalError(null)

    const mappedGw = gateways.find((g) => g.gateway_id === selectedGatewayId)

    const payload: PhysicalLocationCreate = {
      name: name.trim(),
      description: description.trim() || undefined,
      aggregator_id: selectedGatewayId !== "__NONE__" ? selectedGatewayId : undefined,
      aggregator_name: mappedGw?.name || (selectedGatewayId !== "__NONE__" ? selectedGatewayId : undefined),
    }

    try {
      if (editingLocation) {
        await api.updateLocation(editingLocation.id, payload)
      } else {
        await api.createLocation(payload)
      }
      setIsModalOpen(false)
      await loadData()
      if (onRefreshData) onRefreshData()
    } catch (err: any) {
      console.error("Failed to save physical location:", err)
      setModalError(err?.response?.data?.detail || "Failed to save physical location.")
    } finally {
      setModalSubmitting(false)
    }
  }

  const handleDelete = async (id: number) => {
    setIsDeleting(true)
    try {
      await api.deleteLocation(id)
      setDeleteConfirmId(null)
      await loadData()
      if (onRefreshData) onRefreshData()
    } catch (err: any) {
      console.error("Failed to delete physical location:", err)
      alert(err?.response?.data?.detail || "Failed to delete location.")
    } finally {
      setIsDeleting(false)
    }
  }

  // Filtered locations
  const filteredLocations = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return locations
    return locations.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) ||
        (loc.description && loc.description.toLowerCase().includes(q)) ||
        (loc.aggregator_name && loc.aggregator_name.toLowerCase().includes(q)) ||
        (loc.aggregator_id && loc.aggregator_id.toLowerCase().includes(q))
    )
  }, [locations, searchQuery])

  const selectedGateway = gateways.find((g) => g.gateway_id === selectedGatewayId)

  return (
    <div className="space-y-3">
      {/* Clean Toolbar Header: Title, Counts, and Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 py-1">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" />
            <span className="text-sm font-bold text-foreground">
              Physical Locations & Aggregators
            </span>
          </div>

          <div className="h-4 w-px bg-border/70" />

          {/* Simple Clean Counts */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-sans">
            <span>
              <strong className="text-foreground font-mono">{locations.length}</strong> {locations.length === 1 ? "location" : "locations"}
            </span>
            <span>·</span>
            <span className="flex items-center gap-1">
              <Server className="h-3 w-3 text-emerald-500 inline" />
              <strong className="text-foreground font-mono">{gateways.length}</strong> {gateways.length === 1 ? "aggregator" : "aggregators"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
            className="h-8 px-2.5 text-xs gap-1.5 rounded-md border-border/80 bg-background/80 hover:bg-muted"
            title="Refresh locations"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>

          <Button
            variant="default"
            size="sm"
            onClick={handleOpenAdd}
            className="h-8 px-3 gap-1.5 text-xs font-semibold rounded-md shadow-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Physical Location</span>
          </Button>
        </div>
      </div>

      {/* Main Table - Strictly Single Row per entry */}
      <div className="rounded-md border border-slate-200 dark:border-zinc-800 bg-card overflow-hidden shadow-2xs">
        <Table>
          <TableHeader className="bg-slate-100/80 dark:bg-zinc-800/80 border-b border-slate-200 dark:border-zinc-700/80">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-12 text-center text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider py-2 px-2 whitespace-nowrap">
                #
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider py-2 px-3 whitespace-nowrap">
                Physical Location Name
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider py-2 px-3 whitespace-nowrap">
                Mapped Data Aggregator
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider py-2 px-3 whitespace-nowrap">
                IP / Endpoint
              </TableHead>
              <TableHead className="text-center text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider py-2 px-3 whitespace-nowrap">
                Assigned Machines
              </TableHead>
              <TableHead className="w-24 text-center text-xs font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider py-2 px-3 whitespace-nowrap">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredLocations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-28 text-center py-6">
                  <div className="flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
                    <MapPin className="h-6 w-6 text-muted-foreground/40 stroke-[1.5]" />
                    <p className="text-xs font-medium text-foreground">No physical locations found</p>
                    <p className="text-[11px]">
                      {searchQuery
                        ? `No locations matching "${searchQuery}".`
                        : "Click 'Add Physical Location' to register plant zones."}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredLocations.map((loc, idx) => {
                const gw = gateways.find((g) => g.gateway_id === loc.aggregator_id)

                return (
                  <TableRow
                    key={loc.id}
                    className="hover:bg-muted/30 transition-colors border-b border-slate-200/80 dark:border-zinc-800/80 last:border-0 h-10"
                  >
                    {/* 1. SN */}
                    <TableCell className="text-center font-mono text-xs text-muted-foreground py-1.5 px-2 whitespace-nowrap">
                      {idx + 1}
                    </TableCell>

                    {/* 2. Physical Location Name */}
                    <TableCell className="py-1.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                        <span className="font-semibold text-xs text-foreground">{loc.name}</span>
                      </div>
                    </TableCell>

                    {/* 3. Mapped Data Aggregator (Separate Column) */}
                    <TableCell className="py-1.5 px-3 text-xs whitespace-nowrap">
                      {loc.aggregator_name || loc.aggregator_id ? (
                        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span className="font-semibold text-foreground font-mono text-xs">
                            {loc.aggregator_name || loc.aggregator_id}
                          </span>
                          {gw?.role && (
                            <span className="text-[9px] uppercase font-mono px-1 py-0.2 rounded border border-border/80 bg-muted/50 text-muted-foreground">
                              {gw.role}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Unassigned</span>
                      )}
                    </TableCell>

                    {/* 4. Aggregator IP / Endpoint (Separate Column) */}
                    <TableCell className="py-1.5 px-3 text-xs whitespace-nowrap">
                      {gw ? (
                        <span className="font-mono text-xs text-foreground">
                          {gw.host}:{gw.http_port}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground italic font-mono">—</span>
                      )}
                    </TableCell>

                    {/* 5. Assigned Machines (Plain Text, No Chips) */}
                    <TableCell className="text-center py-1.5 px-3 whitespace-nowrap">
                      <span className="font-mono text-xs font-medium text-foreground">
                        {loc.machine_count ?? 0} {loc.machine_count === 1 ? "asset" : "assets"}
                      </span>
                    </TableCell>

                    {/* 6. Actions (Comfortable Spacing) */}
                    <TableCell className="text-center py-1.5 px-3 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenEdit(loc)}
                          title="Edit Location"
                          className="h-7 w-7 rounded p-0 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteConfirmId(loc.id)}
                          title="Delete Location"
                          className="h-7 w-7 rounded p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Add / Edit Location Modal Dialog */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[480px] p-0 overflow-hidden rounded-md border bg-background shadow-lg">
          <DialogHeader className="px-4 py-3 bg-muted/60 border-b">
            <DialogTitle className="text-xs font-bold tracking-wide text-foreground flex items-center gap-2">
              <div className="h-5 w-5 rounded bg-background border flex items-center justify-center text-blue-500">
                <MapPin className="h-3 w-3" />
              </div>
              <span className="uppercase">
                {editingLocation ? "Edit Physical Location" : "Add Physical Location"}
              </span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="p-4 space-y-3.5">
            {modalError && (
              <div className="p-2.5 rounded bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Location Name <span className="text-destructive">*</span>
              </Label>
              <Input
                placeholder="e.g. Bay 1 / Machine Cell 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="h-8 text-xs font-medium"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Description
              </Label>
              <Input
                placeholder="e.g. Primary 5-axis machining line"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Network className="h-3.5 w-3.5 text-emerald-500" />
                <span>Mapped Data Aggregator</span>
              </Label>

              <Select
                value={selectedGatewayId}
                onValueChange={setSelectedGatewayId}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue placeholder="Select Data Aggregator" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__NONE__" className="text-xs text-muted-foreground">
                    None / Unassigned Gateway
                  </SelectItem>
                  {gateways.map((gw) => (
                    <SelectItem key={gw.gateway_id} value={gw.gateway_id} className="text-xs">
                      <span className="font-semibold">{gw.name}</span>
                      <span className="text-muted-foreground ml-1.5">({gw.gateway_id})</span>
                      <span className="text-muted-foreground ml-1 font-mono text-[10px]">— {gw.host}:{gw.http_port}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2 border-t flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModalOpen(false)}
                disabled={modalSubmitting}
                className="text-xs h-7 px-3"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={modalSubmitting}
                className="text-xs font-semibold h-7 px-4 shadow-xs"
              >
                {modalSubmitting ? "Saving..." : editingLocation ? "Update Location" : "Save Location"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteConfirmId !== null}
        onOpenChange={(open) => !open && setDeleteConfirmId(null)}
      >
        <DialogContent className="sm:max-w-[380px] p-4 space-y-3">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-destructive flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              <span>Confirm Deletion</span>
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Are you sure you want to delete this physical location? Machines mapped to this location will have their location unassigned.
          </p>
          <DialogFooter className="pt-2 border-t flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteConfirmId(null)}
              disabled={isDeleting}
              className="text-xs h-7 px-3"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => deleteConfirmId && handleDelete(deleteConfirmId)}
              disabled={isDeleting}
              className="text-xs font-semibold h-7 px-3"
            >
              {isDeleting ? "Deleting..." : "Delete Location"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
