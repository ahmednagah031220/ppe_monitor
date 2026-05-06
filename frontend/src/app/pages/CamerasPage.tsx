import { useEffect, useMemo, useState } from "react";
import { Camera, Plus } from "lucide-react";
import { Card } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { useAuth } from "../components/AuthProvider";
import { apiRequest } from "../lib/api";
import { toast } from "sonner";
import type { CameraDto } from "../../../../shared/dto";

export function CamerasPage() {
  const { token, user } = useAuth();
  const [cameras, setCameras] = useState<CameraDto[]>([]);
  const [name, setName] = useState("");
  const [rtspUrl, setRtspUrl] = useState("");
  const [zoneId, setZoneId] = useState("");

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!token) return;
    void apiRequest<CameraDto[]>("/cameras", { token })
      .then(setCameras)
      .catch((error) => toast.error(error instanceof Error ? error.message : "Failed to load cameras"));
  }, [token]);

  const activeCount = useMemo(() => cameras.filter((c) => c.status === "active").length, [cameras]);

  async function addCamera() {
    if (!token) return;
    try {
      const created = await apiRequest<CameraDto>("/cameras", {
        method: "POST",
        token,
        body: { name, rtsp_url: rtspUrl || null, zone_id: zoneId || null },
      });
      setCameras((current) => [created, ...current]);
      setName("");
      setRtspUrl("");
      setZoneId("");
      toast.success("Camera created");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create camera");
    }
  }

  async function toggleStatus(camera: CameraDto) {
    if (!token) return;
    const nextStatus = camera.status === "active" ? "inactive" : "active";
    try {
      const updated = await apiRequest<CameraDto>(`/cameras/${camera.id}`, {
        method: "PUT",
        token,
        body: { status: nextStatus },
      });
      setCameras((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update camera");
    }
  }

  async function removeCamera(camera: CameraDto) {
    if (!token) return;
    try {
      await apiRequest(`/cameras/${camera.id}`, {
        method: "DELETE",
        token,
      });
      setCameras((current) => current.filter((item) => item.id !== camera.id));
      toast.success("Camera removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove camera");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Cameras</h1>
        <p className="text-muted-foreground mt-1">
          {activeCount}/{cameras.length} cameras active
        </p>
      </div>

      {!isAdmin ? (
        <p className="text-sm text-muted-foreground rounded-lg border border-border bg-muted/30 p-3">
          View-only access. Only administrators can add, edit, or remove cameras.
        </p>
      ) : null}

      {isAdmin ? (
        <Card className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-3">
            <Input placeholder="Camera name" value={name} onChange={(event) => setName(event.target.value)} />
            <Input placeholder="RTSP URL" value={rtspUrl} onChange={(event) => setRtspUrl(event.target.value)} />
            <Input placeholder="Zone ID" value={zoneId} onChange={(event) => setZoneId(event.target.value)} />
          </div>
          <Button className="w-full md:w-auto" onClick={addCamera}>
            <Plus className="size-4 mr-2" />
            Add Camera
          </Button>
        </Card>
      ) : null}

      <div className="grid gap-3">
        {cameras.map((camera) => (
          <Card key={camera.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <Camera className="size-5 text-primary" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{camera.name}</p>
                <p className="truncate text-sm text-muted-foreground">{camera.zone_name ?? camera.zone_id ?? "No zone"}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={camera.status === "active" ? "default" : camera.status === "error" ? "destructive" : "secondary"}>
                {camera.status}
              </Badge>
              {isAdmin ? (
                <>
                  <Button variant="outline" size="sm" onClick={() => toggleStatus(camera)}>
                    Toggle
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => removeCamera(camera)}>
                    Remove
                  </Button>
                </>
              ) : null}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
