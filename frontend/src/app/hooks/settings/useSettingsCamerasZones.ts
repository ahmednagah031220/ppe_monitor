import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import type { CameraDto, ZoneDto } from "../../../../../shared/dto";

type UseSettingsCamerasZonesArgs = {
  token: string | null;
  isAdmin: boolean;
};

export function useSettingsCamerasZones({ token, isAdmin }: UseSettingsCamerasZonesArgs) {
  const [cameras, setCameras] = useState<CameraDto[]>([]);
  const [zones, setZones] = useState<ZoneDto[]>([]);
  const [loadingCameras, setLoadingCameras] = useState(false);
  const [loadingZones, setLoadingZones] = useState(false);
  const [editingCameraId, setEditingCameraId] = useState<string | null>(null);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [cameraForm, setCameraForm] = useState({
    name: "",
    rtsp_url: "",
    zone_id: "none",
    inference_fps: 1,
    status: "active" as CameraDto["status"],
  });
  const [zoneForm, setZoneForm] = useState({
    name: "",
    description: "",
    required_ppe: "",
    is_active: true,
  });

  async function loadCamerasAndZones() {
    if (!token || !isAdmin) return;
    setLoadingCameras(true);
    setLoadingZones(true);
    try {
      const [cameraRows, zoneRows] = await Promise.all([
        apiRequest<CameraDto[]>("/cameras", { token }),
        apiRequest<ZoneDto[]>("/zones", { token }),
      ]);
      setCameras(cameraRows);
      setZones(zoneRows);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed loading cameras");
    } finally {
      setLoadingCameras(false);
      setLoadingZones(false);
    }
  }

  useEffect(() => {
    void loadCamerasAndZones();
  }, [isAdmin, token]);

  const activeCameras = useMemo(() => cameras.filter((c) => c.status === "active").length, [cameras]);

  function beginCreateCamera() {
    setEditingCameraId(null);
    setCameraForm({ name: "", rtsp_url: "", zone_id: "none", inference_fps: 1, status: "active" });
  }

  function beginEditCamera(cam: CameraDto) {
    setEditingCameraId(cam.id);
    setCameraForm({
      name: cam.name,
      rtsp_url: cam.rtsp_url ?? "",
      zone_id: cam.zone_id ?? "none",
      inference_fps: cam.inference_fps ?? 1,
      status: cam.status ?? "active",
    });
  }

  async function saveCamera() {
    if (!token || !isAdmin) return;
    if (!cameraForm.name.trim()) {
      toast.error("Camera name is required");
      return;
    }
    const body = {
      name: cameraForm.name.trim(),
      rtsp_url: cameraForm.rtsp_url.trim() || null,
      zone_id: cameraForm.zone_id === "none" ? null : cameraForm.zone_id,
      inference_fps: Math.max(1, Math.min(5, Number(cameraForm.inference_fps) || 1)),
      status: cameraForm.status,
    };
    try {
      if (editingCameraId) {
        const updated = await apiRequest<CameraDto>(`/cameras/${editingCameraId}`, { method: "PUT", token, body });
        setCameras((cur) => cur.map((c) => (c.id === editingCameraId ? { ...c, ...updated } : c)));
        toast.success("Camera updated");
      } else {
        const created = await apiRequest<CameraDto>("/cameras", { method: "POST", token, body });
        setCameras((cur) => [created, ...cur]);
        toast.success("Camera created");
      }
      beginCreateCamera();
      void loadCamerasAndZones();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed saving camera");
    }
  }

  async function removeCamera(cameraId: string) {
    if (!token || !isAdmin) return;
    try {
      await apiRequest(`/cameras/${cameraId}`, { method: "DELETE", token });
      setCameras((cur) => cur.filter((c) => c.id !== cameraId));
      if (editingCameraId === cameraId) beginCreateCamera();
      toast.success("Camera deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed deleting camera");
    }
  }

  function beginCreateZone() {
    setEditingZoneId(null);
    setZoneForm({ name: "", description: "", required_ppe: "", is_active: true });
  }

  function beginEditZone(zone: ZoneDto) {
    setEditingZoneId(zone.id);
    setZoneForm({
      name: zone.name,
      description: zone.description ?? "",
      required_ppe: (zone.required_ppe ?? []).join(", "),
      is_active: zone.is_active,
    });
  }

  async function saveZone() {
    if (!token || !isAdmin) return;
    if (!zoneForm.name.trim()) {
      toast.error("Zone name is required");
      return;
    }
    const required_ppe = zoneForm.required_ppe
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const body = {
      name: zoneForm.name.trim(),
      description: zoneForm.description.trim() || null,
      required_ppe,
      is_active: zoneForm.is_active,
    };
    try {
      if (editingZoneId) {
        await apiRequest(`/zones/${editingZoneId}`, { method: "PUT", token, body });
        toast.success("Zone updated");
      } else {
        await apiRequest(`/zones`, { method: "POST", token, body });
        toast.success("Zone created");
      }
      beginCreateZone();
      await loadCamerasAndZones();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed saving zone");
    }
  }

  async function removeZone(zoneId: string) {
    if (!token || !isAdmin) return;
    try {
      await apiRequest(`/zones/${zoneId}`, { method: "DELETE", token });
      setZones((cur) => cur.filter((z) => z.id !== zoneId));
      if (editingZoneId === zoneId) beginCreateZone();
      toast.success("Zone deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed deleting zone");
    }
  }

  return {
    cameras,
    setCameras,
    zones,
    setZones,
    loadingCameras,
    loadingZones,
    editingCameraId,
    editingZoneId,
    cameraForm,
    setCameraForm,
    zoneForm,
    setZoneForm,
    activeCameras,
    loadCamerasAndZones,
    beginCreateCamera,
    beginEditCamera,
    saveCamera,
    removeCamera,
    beginCreateZone,
    beginEditZone,
    saveZone,
    removeZone,
  };
}
