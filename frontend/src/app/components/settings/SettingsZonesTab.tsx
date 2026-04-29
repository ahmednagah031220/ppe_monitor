import type React from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { TabsContent } from "../ui/tabs";
import { Separator } from "../ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { displayPpe } from "../../lib/ppeLabels";
import type { ZoneDto } from "../../../../../shared/dto";

type ZoneForm = {
  name: string;
  description: string;
  required_ppe: string;
  is_active: boolean;
};

type SettingsZonesTabProps = {
  zoneForm: ZoneForm;
  setZoneForm: React.Dispatch<React.SetStateAction<ZoneForm>>;
  editingZoneId: string | null;
  beginCreateZone: () => void;
  saveZone: () => Promise<void>;
  loadingZones: boolean;
  zones: ZoneDto[];
  beginEditZone: (zone: ZoneDto) => void;
  removeZone: (zoneId: string) => Promise<void>;
};

export function SettingsZonesTab({
  zoneForm,
  setZoneForm,
  editingZoneId,
  beginCreateZone,
  saveZone,
  loadingZones,
  zones,
  beginEditZone,
  removeZone,
}: SettingsZonesTabProps) {
  return (
    <TabsContent value="zones" className="space-y-6">
      <Card className="p-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">Zone Management</h3>
              <p className="text-sm text-muted-foreground">Create, edit, and delete safety zones.</p>
            </div>
            <Button variant="outline" onClick={beginCreateZone}>
              <Plus className="size-4 mr-2" />
              New Zone
            </Button>
          </div>

          <Separator />

          <Card className="p-4">
            <div className="grid md:grid-cols-2 gap-3">
              <Input
                placeholder="Zone name"
                value={zoneForm.name}
                onChange={(e) => setZoneForm((p) => ({ ...p, name: e.target.value }))}
              />
              <Select
                value={zoneForm.is_active ? "active" : "inactive"}
                onValueChange={(v) => setZoneForm((p) => ({ ...p, is_active: v === "active" }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">active</SelectItem>
                  <SelectItem value="inactive">inactive</SelectItem>
                </SelectContent>
              </Select>
              <Input
                className="md:col-span-2"
                placeholder="Description (optional)"
                value={zoneForm.description}
                onChange={(e) => setZoneForm((p) => ({ ...p, description: e.target.value }))}
              />
              <Input
                className="md:col-span-2"
                placeholder="Required PPE (comma separated: helmet, vest, gloves)"
                value={zoneForm.required_ppe}
                onChange={(e) => setZoneForm((p) => ({ ...p, required_ppe: e.target.value }))}
              />
            </div>
            <div className="flex gap-2 mt-3">
              <Button onClick={() => void saveZone()}>
                <Save className="size-4 mr-2" />
                {editingZoneId ? "Update Zone" : "Create Zone"}
              </Button>
              {editingZoneId ? (
                <Button variant="outline" onClick={beginCreateZone}>
                  Cancel edit
                </Button>
              ) : null}
            </div>
          </Card>

          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{loadingZones ? "Loading..." : `${zones.length} zones`}</p>
            {zones.map((zone) => (
              <div key={zone.id} className="flex items-center justify-between p-4 rounded-lg border">
                <div className="space-y-1">
                  <p className="font-semibold">{zone.name}</p>
                  <p className="text-sm text-muted-foreground">{zone.description ?? "No description"}</p>
                  <div className="flex flex-wrap gap-1">
                    {(zone.required_ppe ?? []).length ? (
                      zone.required_ppe.map((p) => (
                        <Badge key={p} variant="secondary" className="text-xs">
                          {displayPpe(p)}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">No required PPE set</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={zone.is_active ? "default" : "secondary"}>
                    {zone.is_active ? "Active" : "Inactive"}
                  </Badge>
                  <Button variant="outline" size="sm" onClick={() => beginEditZone(zone)}>
                    Edit
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => void removeZone(zone.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </TabsContent>
  );
}
