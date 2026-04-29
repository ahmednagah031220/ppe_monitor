import { useSettingsCamerasZones } from "./settings/useSettingsCamerasZones";
import { useSettingsPpeWebhooks } from "./settings/useSettingsPpeWebhooks";
import { useSettingsUsers } from "./settings/useSettingsUsers";

type UseSettingsAdminStateArgs = {
  token: string | null;
  isAdmin: boolean;
  currentUserId?: string;
};

export function useSettingsAdminState({ token, isAdmin, currentUserId }: UseSettingsAdminStateArgs) {
  const usersState = useSettingsUsers({ token, isAdmin, currentUserId });
  const cameraZoneState = useSettingsCamerasZones({ token, isAdmin });
  const ppeWebhookState = useSettingsPpeWebhooks({
    token,
    isAdmin,
    zones: cameraZoneState.zones,
    setZones: cameraZoneState.setZones,
    loadCamerasAndZones: cameraZoneState.loadCamerasAndZones,
  });

  return {
    ...usersState,
    ...cameraZoneState,
    ...ppeWebhookState,
  };
}
