import { useEffect, useMemo, useState } from "react";
import { MapPin, Plus, Save, Trash2 } from "lucide-react";
import { Card } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Checkbox } from "../components/ui/checkbox";
import { Textarea } from "../components/ui/textarea";
import { useAuth } from "../components/AuthProvider";
import { apiRequest } from "../lib/api";
import { displayPpe, PPE_SLUGS, type PPESlug } from "../lib/ppeLabels";
import { toast } from "sonner";
import type { ZoneDto } from "../../../../shared/dto";

export function ZonesPage() {
  const { token, user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [zones, setZones] = useState<ZoneDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [requiredPpe, setRequiredPpe] = useState<PPESlug[]>([]);
  const [isActive, setIsActive] = useState(true);

  async function loadZones() {
    if (!token) {
      return;
    }
    setLoading(true);
    await apiRequest<ZoneDto[]>("/zones", { token })
      .then(setZones)
      .catch((error) => toast.error(error instanceof Error ? error.message : "Failed to load zones"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    void loadZones();
  }, [token]);

  const editingZone = useMemo(
    () => (editingId ? zones.find((z) => z.id === editingId) ?? null : null),
    [editingId, zones],
  );

  useEffect(() => {
    if (!editingZone) {
      setName("");
      setDescription("");
      setRequiredPpe([]);
      setIsActive(true);
      return;
    }
    setName(editingZone.name);
    setDescription(editingZone.description ?? "");
    setRequiredPpe(
      (editingZone.required_ppe ?? [])
        .map((p) => p.toLowerCase() as PPESlug)
        .filter((p): p is PPESlug => PPE_SLUGS.includes(p)),
    );
    setIsActive(editingZone.is_active);
  }, [editingZone]);

  function togglePpe(slug: PPESlug) {
    setRequiredPpe((cur) => (cur.includes(slug) ? cur.filter((x) => x !== slug) : [...cur, slug]));
  }

  async function saveZone() {
    if (!token || !isAdmin) return;
    if (!name.trim()) {
      toast.error("Zone name is required");
      return;
    }
    setSaving(true);
    const body = {
      name: name.trim(),
      description: description.trim() || null,
      required_ppe: requiredPpe,
      is_active: isActive,
    };
    try {
      if (editingId) {
        await apiRequest(`/zones/${editingId}`, { method: "PUT", token, body });
        toast.success("Zone updated");
      } else {
        await apiRequest(`/zones`, { method: "POST", token, body });
        toast.success("Zone created");
      }
      setEditingId(null);
      await loadZones();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed saving zone");
    } finally {
      setSaving(false);
    }
  }

  async function deleteZone(id: string) {
    if (!token || !isAdmin) return;
    try {
      await apiRequest(`/zones/${id}`, { method: "DELETE", token });
      setZones((cur) => cur.filter((z) => z.id !== id));
      if (editingId === id) setEditingId(null);
      toast.success("Zone deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed deleting zone");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">Zones</h1>
        <p className="text-muted-foreground mt-1">
          {isAdmin ? "Create and manage zones." : "View safety zones and required PPE."}
        </p>
      </div>

      {isAdmin ? (
        <Card className="p-4 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="font-semibold">{editingId ? "Edit zone" : "Create zone"}</h3>
            {editingId ? (
              <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>
                <Plus className="size-4 mr-2" />
                New zone
              </Button>
            ) : null}
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Zone name" />
            <label className="flex items-center gap-2 text-sm rounded-md border px-3">
              <Checkbox checked={isActive} onCheckedChange={(v) => setIsActive(Boolean(v))} />
              Active
            </label>
            <div className="md:col-span-2">
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description (optional)"
              />
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Required PPE</p>
            <div className="flex flex-wrap gap-3">
              {PPE_SLUGS.map((slug) => (
                <label key={slug} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={requiredPpe.includes(slug)} onCheckedChange={() => togglePpe(slug)} />
                  {displayPpe(slug)}
                </label>
              ))}
            </div>
          </div>
          <Button onClick={() => void saveZone()} disabled={saving}>
            <Save className="size-4 mr-2" />
            {saving ? "Saving..." : editingId ? "Update zone" : "Create zone"}
          </Button>
        </Card>
      ) : null}

      <Card>
        <div className="p-4 border-b">
          <p className="text-sm text-muted-foreground">
            {loading ? "Loading..." : `${zones.length} zone(s)`}
          </p>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Required PPE</TableHead>
                <TableHead>Status</TableHead>
                {isAdmin ? <TableHead className="w-[140px]">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {zones.map((zone) => (
                <TableRow key={zone.id}>
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-2">
                      <MapPin className="size-4 text-muted-foreground" />
                      {zone.name}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-md text-muted-foreground text-sm">{zone.description ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {(zone.required_ppe ?? []).length ? (
                        zone.required_ppe.map((p) => (
                          <Badge key={p} variant="secondary" className="text-xs">
                            {displayPpe(p)}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">None set</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={zone.is_active ? "default" : "secondary"}>
                      {zone.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => setEditingId(zone.id)}>
                          Edit
                        </Button>
                        <Button variant="destructive" size="sm" onClick={() => void deleteZone(zone.id)}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
