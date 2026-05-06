import { Bell, Camera, Settings, Shield, User, Users } from "lucide-react";
import { Card } from "../components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "../components/ui/tabs";
import { useAuth } from "../components/AuthProvider";
import { SettingsCamerasTab } from "../components/settings/SettingsCamerasTab";
import { SettingsNotificationsTab } from "../components/settings/SettingsNotificationsTab";
import { SettingsPpeTab } from "../components/settings/SettingsPpeTab";
import { SettingsProfileTab } from "../components/settings/SettingsProfileTab";
import { SettingsUsersTab } from "../components/settings/SettingsUsersTab";
import { SettingsZonesTab } from "../components/settings/SettingsZonesTab";
import { useSettingsAdminState } from "../hooks/useSettingsAdminState";

export function SettingsPage() {
  const { token, user } = useAuth();

  const isAdmin = user?.role === "admin";
  const {
    users,
    inviteName,
    setInviteName,
    inviteEmail,
    setInviteEmail,
    inviteRole,
    setInviteRole,
    loadingUsers,
    cameras,
    zones,
    loadingCameras,
    loadingZones,
    editingCameraId,
    editingZoneId,
    cameraForm,
    setCameraForm,
    zoneForm,
    setZoneForm,
    ppeZoneId,
    setPpeZoneId,
    webhooks,
    loadingWebhooks,
    editingWebhookId,
    webhookForm,
    setWebhookForm,
    ppeSettings,
    setPpeSettings,
    activeCameras,
    loadCamerasAndZones,
    inviteSupervisor,
    toggleUserActive,
    resetPassword,
    deleteManagedUser,
    beginCreateCamera,
    beginEditCamera,
    saveCamera,
    removeCamera,
    beginCreateZone,
    beginEditZone,
    saveZone,
    removeZone,
    beginCreateWebhook,
    beginEditWebhook,
    saveWebhook,
    toggleWebhookActive,
    removeWebhook,
    savePpeRules,
  } = useSettingsAdminState({ token, isAdmin, currentUserId: user?.id });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="p-3 rounded-xl bg-primary/10 text-primary">
          <Settings className="size-8" />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Settings</h1>
          <p className="text-muted-foreground mt-1">
            {isAdmin
              ? "Configure system preferences and monitoring rules"
              : "View your profile. Only administrators can change cameras, zones, violations, or users."}
          </p>
        </div>
      </div>

      <Tabs defaultValue={isAdmin ? "ppe" : "profile"} key={isAdmin ? "admin-tabs" : "user-tabs"} className="space-y-6">
        <TabsList className={`inline-flex h-auto w-full justify-start gap-2 overflow-x-auto p-1 ${isAdmin ? "max-w-full" : "max-w-xs"}`}>
          {isAdmin ? (
            <>
              <TabsTrigger value="ppe" className="shrink-0 gap-2">
                <Shield className="size-4" />
                <span className="hidden sm:inline">PPE Rules</span>
              </TabsTrigger>
              <TabsTrigger value="cameras" className="shrink-0 gap-2">
                <Camera className="size-4" />
                <span className="hidden sm:inline">Cameras</span>
              </TabsTrigger>
              <TabsTrigger value="users" className="shrink-0 gap-2">
                <Users className="size-4" />
                <span className="hidden sm:inline">Users</span>
              </TabsTrigger>
              <TabsTrigger value="zones" className="shrink-0 gap-2">
                <Shield className="size-4" />
                <span className="hidden sm:inline">Zones</span>
              </TabsTrigger>
              <TabsTrigger value="notifications" className="shrink-0 gap-2">
                <Bell className="size-4" />
                <span className="hidden sm:inline">Notifications</span>
              </TabsTrigger>
            </>
          ) : (
            <TabsTrigger value="profile" className="gap-2">
              <User className="size-4" />
              Profile
            </TabsTrigger>
          )}
        </TabsList>

        {!isAdmin ? <SettingsProfileTab user={user} /> : null}

        {/* PPE Rules Tab */}
        {isAdmin ? (
          <SettingsPpeTab
            zones={zones}
            ppeZoneId={ppeZoneId}
            setPpeZoneId={setPpeZoneId}
            ppeSettings={ppeSettings}
            setPpeSettings={setPpeSettings}
            loadCamerasAndZones={loadCamerasAndZones}
            savePpeRules={savePpeRules}
          />
        ) : null}

        {/* Cameras Tab */}
        {isAdmin ? (
          <SettingsCamerasTab
            cameraForm={cameraForm}
            setCameraForm={setCameraForm}
            editingCameraId={editingCameraId}
            beginCreateCamera={beginCreateCamera}
            saveCamera={saveCamera}
            activeCameras={activeCameras}
            loadingCameras={loadingCameras}
            cameras={cameras}
            zones={zones}
            beginEditCamera={beginEditCamera}
            removeCamera={removeCamera}
          />
        ) : null}

        {/* Users Tab */}
        {isAdmin ? (
          <SettingsUsersTab
            inviteName={inviteName}
            setInviteName={setInviteName}
            inviteEmail={inviteEmail}
            setInviteEmail={setInviteEmail}
            inviteRole={inviteRole}
            setInviteRole={setInviteRole}
            inviteSupervisor={inviteSupervisor}
            loadingUsers={loadingUsers}
            users={users}
            toggleUserActive={toggleUserActive}
            resetPassword={resetPassword}
            deleteManagedUser={deleteManagedUser}
            currentUserId={user?.id}
          />
        ) : null}

        {/* Zones Tab */}
        {isAdmin ? (
          <SettingsZonesTab
            zoneForm={zoneForm}
            setZoneForm={setZoneForm}
            editingZoneId={editingZoneId}
            beginCreateZone={beginCreateZone}
            saveZone={saveZone}
            loadingZones={loadingZones}
            zones={zones}
            beginEditZone={beginEditZone}
            removeZone={removeZone}
          />
        ) : null}

        {/* Notifications Tab */}
        {isAdmin ? (
          <SettingsNotificationsTab
            webhooks={webhooks}
            loadingWebhooks={loadingWebhooks}
            editingWebhookId={editingWebhookId}
            webhookForm={webhookForm}
            setWebhookForm={setWebhookForm}
            beginCreateWebhook={beginCreateWebhook}
            saveWebhook={saveWebhook}
            toggleWebhookActive={toggleWebhookActive}
            beginEditWebhook={beginEditWebhook}
            removeWebhook={removeWebhook}
          />
        ) : null}
      </Tabs>
    </div>
  );
}
