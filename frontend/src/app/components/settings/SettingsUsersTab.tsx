import type React from "react";
import { Users } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { TabsContent } from "../ui/tabs";
import { Separator } from "../ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../ui/alert-dialog";
import type { ManagedUserDto, UserRole } from "../../../../../shared/dto";

type SettingsUsersTabProps = {
  inviteName: string;
  setInviteName: React.Dispatch<React.SetStateAction<string>>;
  inviteEmail: string;
  setInviteEmail: React.Dispatch<React.SetStateAction<string>>;
  inviteRole: UserRole;
  setInviteRole: React.Dispatch<React.SetStateAction<UserRole>>;
  inviteSupervisor: () => Promise<void>;
  loadingUsers: boolean;
  users: ManagedUserDto[];
  toggleUserActive: (target: ManagedUserDto) => Promise<void>;
  resetPassword: (target: ManagedUserDto) => Promise<void>;
  deleteManagedUser: (target: ManagedUserDto) => Promise<void>;
  currentUserId?: string;
};

export function SettingsUsersTab({
  inviteName,
  setInviteName,
  inviteEmail,
  setInviteEmail,
  inviteRole,
  setInviteRole,
  inviteSupervisor,
  loadingUsers,
  users,
  toggleUserActive,
  resetPassword,
  deleteManagedUser,
  currentUserId,
}: SettingsUsersTabProps) {
  return (
    <TabsContent value="users" className="space-y-6">
      <Card className="p-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">User Management</h3>
              <p className="text-sm text-muted-foreground">Manage user roles and permissions</p>
            </div>
            <Button onClick={() => void inviteSupervisor()}>Invite user</Button>
          </div>

          <Separator />
          <div className="grid gap-4 md:grid-cols-2">
            <Input placeholder="Full name" value={inviteName} onChange={(event) => setInviteName(event.target.value)} />
            <Input
              placeholder="Email"
              type="email"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
            />
            <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as UserRole)}>
              <SelectTrigger>
                <SelectValue placeholder="Select role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="supervisor">Supervisor</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3">
            {loadingUsers ? <p className="text-sm text-muted-foreground">Loading users...</p> : null}
            {users.map((managedUser) => (
              <div key={managedUser.id} className="flex items-center justify-between p-4 rounded-lg border">
                <div className="flex items-center gap-4">
                  <div className="p-2 rounded-lg bg-primary/10">
                    <Users className="size-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold">{managedUser.full_name}</p>
                    <p className="text-sm text-muted-foreground">{managedUser.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant="outline">{managedUser.role}</Badge>
                  <Badge variant={managedUser.is_active ? "default" : "secondary"}>
                    {managedUser.is_active ? "Active" : "Inactive"}
                  </Badge>
                  <Button variant="outline" size="sm" onClick={() => void toggleUserActive(managedUser)}>
                    {managedUser.is_active ? "Deactivate" : "Activate"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void resetPassword(managedUser)}>
                    Reset Password
                  </Button>
                  {managedUser.role === "supervisor" && managedUser.id !== currentUserId ? (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="sm">
                          Delete
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete supervisor?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This permanently removes {managedUser.full_name} ({managedUser.email}). This cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => void deleteManagedUser(managedUser)}
                          >
                            Delete user
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </TabsContent>
  );
}
