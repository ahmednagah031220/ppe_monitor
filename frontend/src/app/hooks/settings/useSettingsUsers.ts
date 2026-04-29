import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import type { ManagedUserDto, UserRole } from "../../../../../shared/dto";

type UseSettingsUsersArgs = {
  token: string | null;
  isAdmin: boolean;
  currentUserId?: string;
};

export function useSettingsUsers({ token, isAdmin, currentUserId }: UseSettingsUsersArgs) {
  const [users, setUsers] = useState<ManagedUserDto[]>([]);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>("supervisor");
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    if (!token || !isAdmin) return;
    setLoadingUsers(true);
    void apiRequest<ManagedUserDto[]>("/users", { token })
      .then((result) => setUsers(result))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Failed loading users"))
      .finally(() => setLoadingUsers(false));
  }, [isAdmin, token]);

  async function inviteSupervisor() {
    if (!token) return;
    if (!inviteName || !inviteEmail) {
      toast.error("Please fill name and email");
      return;
    }
    try {
      const result = await apiRequest<ManagedUserDto>("/users", {
        method: "POST",
        token,
        body: { full_name: inviteName, email: inviteEmail, role: inviteRole },
      });
      setUsers((current) => [result, ...current]);
      setInviteName("");
      setInviteEmail("");
      setInviteRole("supervisor");
      toast.success("User invited. They were emailed a link to verify and set a password.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed creating user");
    }
  }

  async function toggleUserActive(target: ManagedUserDto) {
    if (!token) return;
    try {
      const updated = await apiRequest<ManagedUserDto>(`/users/${target.id}`, {
        method: "PATCH",
        token,
        body: { is_active: !target.is_active },
      });
      setUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      toast.success(`${updated.full_name} is now ${updated.is_active ? "active" : "inactive"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed updating user");
    }
  }

  async function resetPassword(target: ManagedUserDto) {
    if (!token) return;
    try {
      const updated = await apiRequest<ManagedUserDto & { temporary_password: string }>(`/users/${target.id}/reset-password`, {
        method: "POST",
        token,
      });
      toast.success(`Temporary password for ${updated.full_name}: ${updated.temporary_password}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed resetting password");
    }
  }

  async function deleteManagedUser(target: ManagedUserDto) {
    if (!token) return;
    if (target.role === "admin") {
      toast.error("Administrator accounts cannot be deleted.");
      return;
    }
    if (target.id === currentUserId) {
      toast.error("You cannot delete your own account.");
      return;
    }
    try {
      await apiRequest(`/users/${target.id}`, { method: "DELETE", token });
      setUsers((current) => current.filter((item) => item.id !== target.id));
      toast.success(`${target.full_name} was removed from the system.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete user");
    }
  }

  return {
    users,
    inviteName,
    setInviteName,
    inviteEmail,
    setInviteEmail,
    inviteRole,
    setInviteRole,
    loadingUsers,
    inviteSupervisor,
    toggleUserActive,
    resetPassword,
    deleteManagedUser,
  };
}
