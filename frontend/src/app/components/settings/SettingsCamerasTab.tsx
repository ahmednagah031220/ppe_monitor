import type React from "react";
import { Camera, Plus, Save, Trash2 } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { TabsContent } from "../ui/tabs";
import { Separator } from "../ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import type { CameraDto, ZoneDto } from "../../../../../shared/dto";

type CameraForm = {
  name: string;
  rtsp_url: string;
  zone_id: string;
  inference_fps: number;
  status: CameraDto["status"];
};

type SettingsCamerasTabProps = {
  cameraForm: CameraForm;
  setCameraForm: React.Dispatch<React.SetStateAction<CameraForm>>;
  editingCameraId: string | null;
  beginCreateCamera: () => void;
  saveCamera: () => Promise<void>;
  activeCameras: number;
  loadingCameras: boolean;
  cameras: CameraDto[];
  zones: ZoneDto[];
  beginEditCamera: (camera: CameraDto) => void;
  removeCamera: (cameraId: string) => Promise<void>;
};

export function SettingsCamerasTab({
  cameraForm,
  setCameraForm,
  editingCameraId,
  beginCreateCamera,
  saveCamera,
  activeCameras,
  loadingCameras,
  cameras,
  zones,
  beginEditCamera,
  removeCamera,
}: SettingsCamerasTabProps) {
  return (
    <TabsContent value="cameras" className="space-y-6">
      <Card className="p-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">Camera Management</h3>
              <p className="text-sm text-muted-foreground">Configure and monitor all connected cameras</p>
            </div>
            <Button variant="outline" onClick={beginCreateCamera}>
              <Plus className="size-4 mr-2" />
              New Camera
            </Button>
          </div>

          <Separator />

          <Card className="p-4">
            <div className="grid md:grid-cols-2 gap-3">
              <Input
                placeholder="Camera name"
                value={cameraForm.name}
                onChange={(e) => setCameraForm((p) => ({ ...p, name: e.target.value }))}
              />
              <Input
                placeholder="RTSP URL"
                value={cameraForm.rtsp_url}
                onChange={(e) => setCameraForm((p) => ({ ...p, rtsp_url: e.target.value }))}
              />
              <Select value={cameraForm.zone_id} onValueChange={(zone_id) => setCameraForm((p) => ({ ...p, zone_id }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Zone" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No zone</SelectItem>
                  {zones.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={cameraForm.inference_fps}
                  onChange={(e) => setCameraForm((p) => ({ ...p, inference_fps: Number(e.target.value) || 1 }))}
                />
                <Select
                  value={cameraForm.status}
                  onValueChange={(status) => setCameraForm((p) => ({ ...p, status: status as CameraDto["status"] }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">active</SelectItem>
                    <SelectItem value="inactive">inactive</SelectItem>
                    <SelectItem value="error">error</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              <Button onClick={() => void saveCamera()}>
                <Save className="size-4 mr-2" />
                {editingCameraId ? "Update Camera" : "Create Camera"}
              </Button>
              {editingCameraId ? (
                <Button variant="outline" onClick={beginCreateCamera}>
                  Cancel edit
                </Button>
              ) : null}
            </div>
          </Card>

          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {loadingCameras ? "Loading..." : `${activeCameras}/${cameras.length} cameras active`}
            </p>
            {cameras.map((camera) => (
              <div key={camera.id} className="flex items-center justify-between p-4 rounded-lg border">
                <div className="flex items-center gap-4">
                  <div className="p-2 rounded-lg bg-primary/10">
                    <Camera className="size-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold">{camera.name}</p>
                    <p className="text-sm text-muted-foreground">{camera.zone_name ?? camera.zone_id ?? "No zone"}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge
                    variant={camera.status === "active" ? "default" : camera.status === "error" ? "destructive" : "secondary"}
                    className={camera.status === "active" ? "bg-success text-success-foreground" : ""}
                  >
                    {camera.status}
                  </Badge>
                  <Button variant="outline" size="sm" onClick={() => beginEditCamera(camera)}>
                    Edit
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => void removeCamera(camera.id)}>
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
