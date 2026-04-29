import type React from "react";
import { Shield } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { Label } from "../ui/label";
import { TabsContent } from "../ui/tabs";
import { Separator } from "../ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import type { ZoneDto } from "../../../../../shared/dto";

type PpeSettings = {
  helmet: boolean;
  vest: boolean;
  gloves: boolean;
  boots: boolean;
  goggles: boolean;
};

type SettingsPpeTabProps = {
  zones: ZoneDto[];
  ppeZoneId: string;
  setPpeZoneId: (value: string) => void;
  ppeSettings: PpeSettings;
  setPpeSettings: React.Dispatch<React.SetStateAction<PpeSettings>>;
  loadCamerasAndZones: () => Promise<void>;
  savePpeRules: () => Promise<void>;
};

export function SettingsPpeTab({
  zones,
  ppeZoneId,
  setPpeZoneId,
  ppeSettings,
  setPpeSettings,
  loadCamerasAndZones,
  savePpeRules,
}: SettingsPpeTabProps) {
  return (
    <TabsContent value="ppe" className="space-y-6">
      <Card className="p-6">
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-semibold mb-2">Required PPE Equipment</h3>
            <p className="text-sm text-muted-foreground">Configure required PPE for a specific zone</p>
          </div>

          <Separator />

          <div className="space-y-2">
            <Label>Zone</Label>
            <Select value={ppeZoneId} onValueChange={setPpeZoneId}>
              <SelectTrigger>
                <SelectValue placeholder="Select zone" />
              </SelectTrigger>
              <SelectContent>
                {zones.length === 0 ? (
                  <SelectItem value="none" disabled>
                    No zones available
                  </SelectItem>
                ) : (
                  zones.map((zone) => (
                    <SelectItem key={zone.id} value={zone.id}>
                      {zone.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-4">
            {Object.entries(ppeSettings).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between p-4 rounded-lg border">
                <div className="flex items-center gap-4">
                  <div className="p-2 rounded-lg bg-primary/10">
                    <Shield className="size-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold capitalize">{key}</p>
                    <p className="text-sm text-muted-foreground">{value ? "Required for all workers" : "Optional"}</p>
                  </div>
                </div>
                <Switch checked={value} onCheckedChange={(checked) => setPpeSettings((prev) => ({ ...prev, [key]: checked }))} />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => void loadCamerasAndZones()}>
              Reload Zone Rules
            </Button>
            <Button onClick={() => void savePpeRules()}>Save Changes</Button>
          </div>
        </div>
      </Card>
    </TabsContent>
  );
}
