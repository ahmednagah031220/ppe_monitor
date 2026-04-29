import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Filter, Search, Download, Calendar as CalendarIcon, AlertTriangle, ChevronDown } from "lucide-react";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Calendar } from "../components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { Checkbox } from "../components/ui/checkbox";
import { format } from "date-fns";
import { useAuth } from "../components/AuthProvider";
import { apiRequest } from "../lib/api";
import { toast } from "sonner";
import { subscribeToViolationEvents } from "../lib/realtime";
import { displayPpe, isMissingPpe, PPE_SLUGS, type PPESlug } from "../lib/ppeLabels";
import type { ViolationDto } from "../../../../shared/dto";

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function ViolationsPage() {
  const { token, user } = useAuth();
  const isAdmin = user?.role === "admin";
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [violations, setViolations] = useState<ViolationDto[]>([]);
  const [cameras, setCameras] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedViolation, setSelectedViolation] = useState<string | null>(null);
  const [cameraFilter, setCameraFilter] = useState("all");
  const [typeFilters, setTypeFilters] = useState<PPESlug[]>([]);
  const [resolvedFilter, setResolvedFilter] = useState("all");
  const [snapshotLockFilter, setSnapshotLockFilter] = useState("all");
  const [date, setDate] = useState<Date>();

  const pageLimit = 10;
  const violation = useMemo(
    () => violations.find((v) => v.id === selectedViolation),
    [selectedViolation, violations],
  );
  const totalPages = Math.max(1, Math.ceil(total / pageLimit));

  const refetchRef = useRef<() => void>(() => {});

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, cameraFilter, typeFilters, resolvedFilter, snapshotLockFilter, date]);

  const buildParams = useCallback(
    (pageNum: number, limit: number) => {
      const params = new URLSearchParams({
        page: String(pageNum),
        limit: String(limit),
      });
      if (debouncedSearch) {
        params.set("q", debouncedSearch);
      }
      if (cameraFilter !== "all") {
        params.set("camera_id", cameraFilter);
      }
      for (const slug of typeFilters) {
        params.append("missing_ppe", slug);
      }
      if (resolvedFilter !== "all") {
        params.set("resolved", resolvedFilter);
      }
      if (snapshotLockFilter !== "all") {
        params.set("snapshot_locked", snapshotLockFilter);
      }
      if (date) {
        const from = new Date(date);
        from.setHours(0, 0, 0, 0);
        const to = new Date(date);
        to.setHours(23, 59, 59, 999);
        params.set("from", from.toISOString());
        params.set("to", to.toISOString());
      }
      return params;
    },
    [cameraFilter, date, debouncedSearch, resolvedFilter, snapshotLockFilter, typeFilters],
  );

  const loadViolations = useCallback(async () => {
    if (!token) {
      return;
    }
    setLoading(true);
    const params = buildParams(page, pageLimit);
    try {
      const result = await apiRequest<{ data: ViolationDto[]; total: number; page: number; limit: number }>(
        `/violations?${params.toString()}`,
        { token },
      );
      setViolations(result.data);
      setTotal(result.total);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed loading violations");
    } finally {
      setLoading(false);
    }
  }, [buildParams, page, pageLimit, token]);

  useEffect(() => {
    refetchRef.current = () => {
      void loadViolations();
    };
  }, [loadViolations]);

  useEffect(() => {
    void loadViolations();
  }, [loadViolations]);

  useEffect(() => {
    if (!token) return;
    void apiRequest<Array<{ id: string; name: string }>>("/cameras", { token })
      .then((result) => setCameras(result.map((item) => ({ id: item.id, name: item.name }))))
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token) return;
    return subscribeToViolationEvents((evt) => {
      const d = evt.data as Record<string, unknown>;
      const cameraName = typeof d.camera_name === "string" && d.camera_name ? d.camera_name : "Unknown camera";
      const missing = Array.isArray(d.missing_ppe) ? (d.missing_ppe as string[]) : [];
      const labels = missing.map(displayPpe).filter(Boolean).join(", ");
      toast.info("New PPE violation", {
        description: labels ? `${cameraName} · Missing: ${labels}` : cameraName,
        duration: 8000,
      });
      refetchRef.current();
    }, token);
  }, [token]);

  async function exportReport() {
    if (!token) {
      return;
    }
    setExporting(true);
    try {
      const cap = 5000;
      const params = buildParams(1, cap);
      params.set("page", "1");
      params.set("limit", String(cap));
      const result = await apiRequest<{ data: ViolationDto[]; total: number }>(`/violations?${params.toString()}`, {
        token,
      });
      const rows = result.data;
      const header = [
        "id",
        "detected_at",
        "camera_name",
        "zone_name",
        "missing_ppe",
        "confidence",
        "resolved_at",
        "snapshot_locked",
      ].join(",");
      const lines = rows.map((row) =>
        [
          escapeCsvCell(row.id),
          escapeCsvCell(row.detected_at),
          escapeCsvCell(row.camera_name ?? ""),
          escapeCsvCell(row.zone_name ?? ""),
          escapeCsvCell(row.missing_ppe.map(displayPpe).join("; ")),
          row.confidence != null ? String(row.confidence) : "",
          escapeCsvCell(row.resolved_at ?? ""),
          String(Boolean(row.snapshot_locked)),
        ].join(","),
      );
      const csv = [header, ...lines].join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `violations-export-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${rows.length} row(s)${result.total > rows.length ? ` (of ${result.total} matching)` : ""}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  function toggleTypeFilter(slug: PPESlug) {
    setTypeFilters((current) =>
      current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug],
    );
  }

  async function reviewSelected(status: "confirmed" | "dismissed") {
    if (!token || !violation || !isAdmin) {
      return;
    }
    try {
      await apiRequest(`/violations`, {
        method: "PATCH",
        token,
        body: { ids: [violation.id], status },
      });
      toast.success(status === "confirmed" ? "Violation confirmed and marked resolved." : "Violation dismissed.");
      setSelectedViolation(null);
      setViolations((current) =>
        current.map((item) =>
          item.id === violation.id
            ? {
                ...item,
                resolved_at: status === "confirmed" ? new Date().toISOString() : null,
              }
            : item,
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to review violation");
    }
  }

  async function toggleSnapshotLock() {
    if (!token || !violation || !isAdmin) {
      return;
    }
    const nextLocked = !Boolean(violation.snapshot_locked);
    try {
      const updated = await apiRequest<ViolationDto>(`/violations/${violation.id}/snapshot-lock`, {
        method: "PATCH",
        token,
        body: { snapshot_locked: nextLocked },
      });
      setViolations((current) =>
        current.map((item) => (item.id === violation.id ? { ...item, snapshot_locked: updated.snapshot_locked } : item)),
      );
      toast.success(nextLocked ? "Snapshot locked from retention pruning." : "Snapshot unlocked for retention pruning.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed updating snapshot lock");
    }
  }

  async function toggleSnapshotLockById(id: string, currentLocked: boolean | undefined) {
    if (!token || !isAdmin) {
      return;
    }
    const nextLocked = !Boolean(currentLocked);
    try {
      const updated = await apiRequest<ViolationDto>(`/violations/${id}/snapshot-lock`, {
        method: "PATCH",
        token,
        body: { snapshot_locked: nextLocked },
      });
      setViolations((current) =>
        current.map((item) => (item.id === id ? { ...item, snapshot_locked: updated.snapshot_locked } : item)),
      );
      toast.success(nextLocked ? "Snapshot locked from retention pruning." : "Snapshot unlocked for retention pruning.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed updating snapshot lock");
    }
  }

  const typeFilterSummary =
    typeFilters.length === 0 ? "All types" : `${typeFilters.length} type(s): ${typeFilters.map(displayPpe).join(", ")}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Violation Logs</h1>
          <p className="text-muted-foreground mt-1">Detailed history of PPE compliance violations</p>
        </div>
        <Button onClick={() => void exportReport()} disabled={exporting || !token}>
          <Download className="size-4 mr-2" />
          {exporting ? "Exporting…" : "Export Report"}
        </Button>
      </div>

      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="size-5 text-muted-foreground" />
          <h3 className="font-semibold">Filters</h3>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-2">
            <label className="text-sm font-medium">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                placeholder="Violation ID, camera name, zone…"
                className="pl-9"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Camera</label>
            <Select value={cameraFilter} onValueChange={setCameraFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Cameras" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Cameras</SelectItem>
                {cameras.map((camera) => (
                  <SelectItem key={camera.id} value={camera.id}>
                    {camera.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Violation types</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-between font-normal">
                  <span className="truncate">{typeFilterSummary}</span>
                  <ChevronDown className="size-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-3" align="start">
                <p className="text-xs text-muted-foreground mb-2">Show events missing any of the selected PPE.</p>
                <div className="space-y-2">
                  {PPE_SLUGS.map((slug) => (
                    <label key={slug} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox checked={typeFilters.includes(slug)} onCheckedChange={() => toggleTypeFilter(slug)} />
                      <span>{displayPpe(slug)}</span>
                    </label>
                  ))}
                </div>
                {typeFilters.length > 0 ? (
                  <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setTypeFilters([])}>
                    Clear types
                  </Button>
                ) : null}
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Resolution</label>
            <Select value={resolvedFilter} onValueChange={setResolvedFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="false">Open</SelectItem>
                <SelectItem value="true">Resolved</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Snapshot lock</label>
            <Select value={snapshotLockFilter} onValueChange={setSnapshotLockFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="true">Locked</SelectItem>
                <SelectItem value="false">Auto-prune eligible</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Date</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start text-left font-normal">
                  <CalendarIcon className="mr-2 size-4" />
                  {date ? format(date, "PPP") : "Any date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={date} onSelect={setDate} initialFocus />
                {date ? (
                  <div className="p-2 border-t">
                    <Button variant="ghost" size="sm" className="w-full" onClick={() => setDate(undefined)}>
                      Clear date
                    </Button>
                  </div>
                ) : null}
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-bold">Timestamp</TableHead>
                <TableHead className="font-bold">Violation ID</TableHead>
                <TableHead className="font-bold">Camera</TableHead>
                <TableHead className="font-bold">Zone</TableHead>
                <TableHead className="font-bold">Violation Type</TableHead>
                <TableHead className="font-bold">Confidence</TableHead>
                <TableHead className="font-bold">Status</TableHead>
                <TableHead className="font-bold">Snapshot</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {violations.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer hover:bg-accent/50"
                  onClick={() => setSelectedViolation(row.id)}
                >
                  <TableCell className="font-mono text-sm">
                    {new Date(row.detected_at).toLocaleString(undefined, { timeZone: timezone })}
                  </TableCell>
                  <TableCell className="font-mono font-semibold text-xs">{row.id}</TableCell>
                  <TableCell>{row.camera_name ?? "Unknown camera"}</TableCell>
                  <TableCell>{row.zone_name ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {row.missing_ppe.map((type) => (
                        <Badge key={type} variant="destructive" className="text-xs">
                          {displayPpe(type)}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold">
                      {row.confidence != null ? `${Math.round(row.confidence * 100)}%` : "N/A"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.resolved_at ? "default" : "destructive"}>
                      {row.resolved_at ? "Resolved" : "Open"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge variant={row.snapshot_locked ? "default" : "secondary"}>
                        {row.snapshot_locked ? "Locked" : "Auto-prune"}
                      </Badge>
                      {isAdmin ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            void toggleSnapshotLockById(row.id, row.snapshot_locked);
                          }}
                        >
                          {row.snapshot_locked ? "Unlock" : "Lock"}
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between p-4 border-t">
          <p className="text-sm text-muted-foreground">
            {loading ? "Loading…" : `Showing ${violations.length} of ${total} records (${timezone})`}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </Card>

      <Dialog open={!!selectedViolation} onOpenChange={() => setSelectedViolation(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" />
              Violation Details — {violation?.id}
            </DialogTitle>
          </DialogHeader>

          {violation ? (
            <div className="space-y-6">
              <div className="relative aspect-video rounded-lg bg-gradient-to-br from-destructive/20 to-destructive/5 flex items-center justify-center overflow-hidden">
                {violation.snapshot_url ? (
                  <img
                    src={violation.snapshot_url}
                    alt={`Snapshot for ${violation.id}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(239,68,68,0.1),transparent)]" />
                    <AlertTriangle className="size-20 text-destructive relative z-10" />
                  </>
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Timestamp</p>
                  <p className="font-mono font-semibold">
                    {new Date(violation.detected_at).toLocaleString(undefined, { timeZone: timezone })}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Camera</p>
                  <p className="font-semibold">{violation.camera_name ?? "Unknown camera"}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Zone</p>
                  <p className="font-semibold">{violation.zone_name ?? "—"}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Confidence</p>
                  <p className="font-semibold">
                    {violation.confidence != null ? `${Math.round(violation.confidence * 100)}%` : "N/A"}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Snapshot retention</p>
                  <Badge variant={violation.snapshot_locked ? "default" : "secondary"}>
                    {violation.snapshot_locked ? "Locked" : "Auto-prune eligible"}
                  </Badge>
                </div>
              </div>

              <div>
                <p className="text-sm text-muted-foreground mb-2">PPE status</p>
                <div className="grid gap-2 grid-cols-2 md:grid-cols-3">
                  {PPE_SLUGS.map((slug) => {
                    const missing = isMissingPpe(violation.missing_ppe, slug);
                    return (
                      <div
                        key={slug}
                        className={`p-3 rounded-lg border-2 ${
                          missing ? "border-destructive bg-destructive/10" : "border-success bg-success/10"
                        }`}
                      >
                        <p className="text-sm font-semibold">{displayPpe(slug)}</p>
                        <p className="text-xs text-muted-foreground">{missing ? "Missing" : "Detected"}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {isAdmin ? (
                <div className="flex gap-2 flex-wrap">
                  <Button className="flex-1" onClick={() => reviewSelected("confirmed")}>
                    Confirm
                  </Button>
                  <Button variant="outline" className="flex-1" onClick={() => reviewSelected("dismissed")}>
                    Dismiss
                  </Button>
                  <Button variant="outline" className="flex-1" onClick={() => void toggleSnapshotLock()}>
                    {violation.snapshot_locked ? "Unlock Snapshot" : "Lock Snapshot"}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground rounded-md border border-border bg-muted/30 p-3">
                  Only administrators can confirm or dismiss violations.
                </p>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
