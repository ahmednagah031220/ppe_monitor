import type React from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import type { WebhookDto, ZoneDto } from "../../../../../shared/dto";

type PpeSettings = {
  helmet: boolean;
  vest: boolean;
  gloves: boolean;
  boots: boolean;
  goggles: boolean;
};

type UseSettingsPpeWebhooksArgs = {
  token: string | null;
  isAdmin: boolean;
  zones: ZoneDto[];
  setZones: React.Dispatch<React.SetStateAction<ZoneDto[]>>;
  loadCamerasAndZones: () => Promise<void>;
};

export function useSettingsPpeWebhooks({
  token,
  isAdmin,
  zones,
  setZones,
  loadCamerasAndZones,
}: UseSettingsPpeWebhooksArgs) {
  const [ppeZoneId, setPpeZoneId] = useState<string>("none");
  const [ppeSettings, setPpeSettings] = useState<PpeSettings>({
    helmet: true,
    vest: true,
    gloves: true,
    boots: false,
    goggles: false,
  });
  const [webhooks, setWebhooks] = useState<WebhookDto[]>([]);
  const [loadingWebhooks, setLoadingWebhooks] = useState(false);
  const [editingWebhookId, setEditingWebhookId] = useState<string | null>(null);
  const [webhookForm, setWebhookForm] = useState({
    name: "",
    url: "",
    secret: "",
    is_active: true,
  });

  useEffect(() => {
    if (!zones.length) {
      setPpeZoneId("none");
      return;
    }
    const currentExists = zones.some((zone) => zone.id === ppeZoneId);
    if (!currentExists) {
      setPpeZoneId(zones[0].id);
    }
  }, [zones, ppeZoneId]);

  useEffect(() => {
    const selectedZone = zones.find((zone) => zone.id === ppeZoneId);
    if (!selectedZone) return;
    const required = new Set((selectedZone.required_ppe ?? []).map((item) => item.toLowerCase()));
    setPpeSettings({
      helmet: required.has("helmet"),
      vest: required.has("vest"),
      gloves: required.has("gloves"),
      boots: required.has("boots"),
      goggles: required.has("goggles"),
    });
  }, [ppeZoneId, zones]);

  async function loadWebhooks() {
    if (!token || !isAdmin) return;
    setLoadingWebhooks(true);
    try {
      const rows = await apiRequest<WebhookDto[]>("/webhooks", { token });
      setWebhooks(rows);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed loading webhooks");
    } finally {
      setLoadingWebhooks(false);
    }
  }

  useEffect(() => {
    void loadWebhooks();
  }, [isAdmin, token]);

  async function savePpeRules() {
    if (!token || !isAdmin) return;
    if (ppeZoneId === "none") {
      toast.error("Create a zone first to configure PPE requirements.");
      return;
    }
    const required_ppe = Object.entries(ppeSettings)
      .filter(([, enabled]) => enabled)
      .map(([name]) => name);
    try {
      const updated = await apiRequest<ZoneDto>(`/zones/${ppeZoneId}`, { method: "PUT", token, body: { required_ppe } });
      setZones((current) => current.map((zone) => (zone.id === updated.id ? updated : zone)));
      toast.success(`Saved PPE requirements for ${updated.name}`);
      await loadCamerasAndZones();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed saving PPE rules");
    }
  }

  function beginCreateWebhook() {
    setEditingWebhookId(null);
    setWebhookForm({ name: "", url: "", secret: "", is_active: true });
  }

  function beginEditWebhook(webhook: WebhookDto) {
    setEditingWebhookId(webhook.id);
    setWebhookForm({
      name: webhook.name,
      url: webhook.url,
      secret: "",
      is_active: webhook.is_active,
    });
  }

  async function saveWebhook() {
    if (!token || !isAdmin) return;
    if (!webhookForm.name.trim() || !webhookForm.url.trim()) {
      toast.error("Webhook name and URL are required");
      return;
    }
    const body: Record<string, unknown> = {
      name: webhookForm.name.trim(),
      url: webhookForm.url.trim(),
      is_active: webhookForm.is_active,
    };
    if (webhookForm.secret.trim()) body.secret = webhookForm.secret.trim();

    try {
      if (editingWebhookId) {
        const updated = await apiRequest<WebhookDto>(`/webhooks/${editingWebhookId}`, { method: "PATCH", token, body });
        setWebhooks((current) => current.map((item) => (item.id === editingWebhookId ? updated : item)));
        toast.success("Webhook updated");
      } else {
        const created = await apiRequest<WebhookDto>("/webhooks", { method: "POST", token, body });
        setWebhooks((current) => [created, ...current]);
        toast.success("Webhook created");
      }
      beginCreateWebhook();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed saving webhook");
    }
  }

  async function toggleWebhookActive(webhook: WebhookDto) {
    if (!token || !isAdmin) return;
    try {
      const updated = await apiRequest<WebhookDto>(`/webhooks/${webhook.id}`, {
        method: "PATCH",
        token,
        body: { is_active: !webhook.is_active },
      });
      setWebhooks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      toast.success(`Webhook ${updated.is_active ? "enabled" : "disabled"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed updating webhook");
    }
  }

  async function removeWebhook(webhookId: string) {
    if (!token || !isAdmin) return;
    try {
      await apiRequest(`/webhooks/${webhookId}`, { method: "DELETE", token });
      setWebhooks((current) => current.filter((item) => item.id !== webhookId));
      if (editingWebhookId === webhookId) beginCreateWebhook();
      toast.success("Webhook deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed deleting webhook");
    }
  }

  return {
    ppeZoneId,
    setPpeZoneId,
    ppeSettings,
    setPpeSettings,
    webhooks,
    loadingWebhooks,
    editingWebhookId,
    webhookForm,
    setWebhookForm,
    savePpeRules,
    beginCreateWebhook,
    beginEditWebhook,
    saveWebhook,
    toggleWebhookActive,
    removeWebhook,
  };
}
