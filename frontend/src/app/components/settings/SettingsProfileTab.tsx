import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { Separator } from "../ui/separator";
import { TabsContent } from "../ui/tabs";
import type { ManagedUserDto } from "../../../../../shared/dto";

type SettingsProfileTabProps = {
  user: ManagedUserDto | null;
};

export function SettingsProfileTab({ user }: SettingsProfileTabProps) {
  return (
    <TabsContent value="profile" className="space-y-6">
      <Card className="p-6">
        <h3 className="text-lg font-semibold mb-2">Your account</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Supervisors can view the dashboard, violations, cameras, zones, and analytics. Changing equipment,
          zones, or resolving violations is limited to administrators.
        </p>
        <Separator className="my-4" />
        <div className="space-y-2 text-sm">
          <p>
            <span className="text-muted-foreground">Name:</span> <span className="font-medium">{user?.full_name}</span>
          </p>
          <p>
            <span className="text-muted-foreground">Email:</span> <span className="font-medium">{user?.email}</span>
          </p>
          <p>
            <span className="text-muted-foreground">Role:</span> <Badge variant="outline">{user?.role}</Badge>
          </p>
        </div>
      </Card>
    </TabsContent>
  );
}
