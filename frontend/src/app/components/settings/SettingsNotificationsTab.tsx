import type React from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Separator } from "../ui/separator";
import { TabsContent } from "../ui/tabs";
import type { WebhookDto } from "../../../../../shared/dto";

type WebhookForm = {
  name: string;
  url: string;
  secret: string;
  is_active: boolean;
};

type SettingsNotificationsTabProps = {
  webhooks: WebhookDto[];
  loadingWebhooks: boolean;
  editingWebhookId: string | null;
  webhookForm: WebhookForm;
  setWebhookForm: React.Dispatch<React.SetStateAction<WebhookForm>>;
  beginCreateWebhook: () => void;
  saveWebhook: () => Promise<void>;
  toggleWebhookActive: (webhook: WebhookDto) => Promise<void>;
  beginEditWebhook: (webhook: WebhookDto) => void;
  removeWebhook: (webhookId: string) => Promise<void>;
};

export function SettingsNotificationsTab({
  webhooks,
  loadingWebhooks,
  editingWebhookId,
  webhookForm,
  setWebhookForm,
  beginCreateWebhook,
  saveWebhook,
  toggleWebhookActive,
  beginEditWebhook,
  removeWebhook,
}: SettingsNotificationsTabProps) {
  return (
    <TabsContent value="notifications" className="space-y-6">
      <Card className="p-6">
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-semibold">Notification Preferences</h3>
            <p className="text-sm text-muted-foreground">Configure when and how you receive alerts</p>
          </div>

          <Separator />

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold">Webhook endpoints</h4>
              <Button variant="outline" onClick={beginCreateWebhook}>
                <Plus className="size-4 mr-2" />
                New Webhook
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Configure outbound webhook URLs for violation alerts. Secret is optional and used for request signing.
            </p>
            <Card className="p-4">
              <div className="grid md:grid-cols-2 gap-3">
                <Input
                  placeholder="Webhook name"
                  value={webhookForm.name}
                  onChange={(event) => setWebhookForm((current) => ({ ...current, name: event.target.value }))}
                />
                <Input
                  placeholder="https://endpoint.example/webhook"
                  value={webhookForm.url}
                  onChange={(event) => setWebhookForm((current) => ({ ...current, url: event.target.value }))}
                />
                <Input
                  className="md:col-span-2"
                  placeholder={editingWebhookId ? "Optional: set a new signing secret" : "Signing secret (optional)"}
                  value={webhookForm.secret}
                  onChange={(event) => setWebhookForm((current) => ({ ...current, secret: event.target.value }))}
                />
                <div className="flex items-center gap-3 md:col-span-2">
                  <Switch
                    checked={webhookForm.is_active}
                    onCheckedChange={(checked) => setWebhookForm((current) => ({ ...current, is_active: checked }))}
                  />
                  <span className="text-sm text-muted-foreground">
                    {webhookForm.is_active ? "Endpoint enabled" : "Endpoint disabled"}
                  </span>
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <Button onClick={() => void saveWebhook()}>
                  <Save className="size-4 mr-2" />
                  {editingWebhookId ? "Update Webhook" : "Create Webhook"}
                </Button>
                {editingWebhookId ? (
                  <Button variant="outline" onClick={beginCreateWebhook}>
                    Cancel edit
                  </Button>
                ) : null}
              </div>
            </Card>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {loadingWebhooks ? "Loading..." : `${webhooks.length} webhook endpoint(s)`}
              </p>
              {webhooks.map((webhook) => (
                <div key={webhook.id} className="flex items-center justify-between p-4 rounded-lg border">
                  <div className="space-y-1">
                    <p className="font-semibold">{webhook.name}</p>
                    <p className="text-sm text-muted-foreground break-all">{webhook.url}</p>
                    <p className="text-xs text-muted-foreground">Created {new Date(webhook.created_at).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant={webhook.is_active ? "default" : "secondary"}>
                      {webhook.is_active ? "Active" : "Inactive"}
                    </Badge>
                    <Button variant="outline" size="sm" onClick={() => void toggleWebhookActive(webhook)}>
                      {webhook.is_active ? "Disable" : "Enable"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => beginEditWebhook(webhook)}>
                      Edit
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => void removeWebhook(webhook.id)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </TabsContent>
  );
}
