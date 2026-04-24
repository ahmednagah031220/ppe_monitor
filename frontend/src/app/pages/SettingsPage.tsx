import { useState } from "react";
import { Settings, Shield, Camera, Users, Bell } from "lucide-react";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Switch } from "../components/ui/switch";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { Separator } from "../components/ui/separator";
import { Badge } from "../components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { toast } from "sonner";

export function SettingsPage() {
  const [ppeSettings, setPpeSettings] = useState({
    helmet: true,
    vest: true,
    gloves: true,
    boots: false,
    goggles: false,
  });

  const handleSave = () => {
    toast.success("Settings saved successfully!");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <div className="p-3 rounded-xl bg-primary/10 text-primary">
          <Settings className="size-8" />
        </div>
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Settings</h1>
          <p className="text-muted-foreground mt-1">
            Configure system preferences and monitoring rules
          </p>
        </div>
      </div>

      <Tabs defaultValue="ppe" className="space-y-6">
        <TabsList className="grid w-full grid-cols-4 lg:w-auto">
          <TabsTrigger value="ppe" className="gap-2">
            <Shield className="size-4" />
            <span className="hidden sm:inline">PPE Rules</span>
          </TabsTrigger>
          <TabsTrigger value="cameras" className="gap-2">
            <Camera className="size-4" />
            <span className="hidden sm:inline">Cameras</span>
          </TabsTrigger>
          <TabsTrigger value="users" className="gap-2">
            <Users className="size-4" />
            <span className="hidden sm:inline">Users</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="size-4" />
            <span className="hidden sm:inline">Notifications</span>
          </TabsTrigger>
        </TabsList>

        {/* PPE Rules Tab */}
        <TabsContent value="ppe" className="space-y-6">
          <Card className="p-6">
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold mb-2">Required PPE Equipment</h3>
                <p className="text-sm text-muted-foreground">
                  Configure which PPE items are mandatory for workers
                </p>
              </div>

              <Separator />

              <div className="space-y-4">
                {Object.entries(ppeSettings).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between p-4 rounded-lg border">
                    <div className="flex items-center gap-4">
                      <div className="p-2 rounded-lg bg-primary/10">
                        <Shield className="size-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-semibold capitalize">{key}</p>
                        <p className="text-sm text-muted-foreground">
                          {value ? "Required for all workers" : "Optional"}
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={value}
                      onCheckedChange={(checked) =>
                        setPpeSettings((prev) => ({ ...prev, [key]: checked }))
                      }
                    />
                  </div>
                ))}
              </div>

              <Separator />

              <div className="space-y-4">
                <h4 className="font-semibold">Detection Sensitivity</h4>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Confidence Threshold (%)</Label>
                    <Input type="number" defaultValue="85" min="0" max="100" />
                    <p className="text-xs text-muted-foreground">
                      Minimum confidence score to flag a violation
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label>Detection Interval (seconds)</Label>
                    <Input type="number" defaultValue="5" min="1" max="60" />
                    <p className="text-xs text-muted-foreground">
                      How often to check for PPE compliance
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline">Reset to Default</Button>
                <Button onClick={handleSave}>Save Changes</Button>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* Cameras Tab */}
        <TabsContent value="cameras" className="space-y-6">
          <Card className="p-6">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold">Camera Management</h3>
                  <p className="text-sm text-muted-foreground">
                    Configure and monitor all connected cameras
                  </p>
                </div>
                <Button>Add Camera</Button>
              </div>

              <Separator />

              <div className="space-y-3">
                {[
                  { id: 1, name: "Camera 1 - Entrance", location: "Main Gate", status: "online" },
                  { id: 2, name: "Camera 2 - Zone A", location: "Construction Area", status: "online" },
                  { id: 3, name: "Camera 3 - Zone B", location: "Equipment Storage", status: "online" },
                  { id: 4, name: "Camera 4 - Exit", location: "Exit Gate", status: "offline" },
                  { id: 5, name: "Camera 5 - Parking", location: "Parking Lot", status: "offline" },
                ].map((camera) => (
                  <div
                    key={camera.id}
                    className="flex items-center justify-between p-4 rounded-lg border"
                  >
                    <div className="flex items-center gap-4">
                      <div className="p-2 rounded-lg bg-primary/10">
                        <Camera className="size-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-semibold">{camera.name}</p>
                        <p className="text-sm text-muted-foreground">{camera.location}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge
                        variant={camera.status === "online" ? "default" : "secondary"}
                        className={
                          camera.status === "online"
                            ? "bg-success text-success-foreground"
                            : ""
                        }
                      >
                        {camera.status}
                      </Badge>
                      <Button variant="outline" size="sm">
                        Configure
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* Users Tab */}
        <TabsContent value="users" className="space-y-6">
          <Card className="p-6">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold">User Management</h3>
                  <p className="text-sm text-muted-foreground">
                    Manage user roles and permissions
                  </p>
                </div>
                <Button>Add User</Button>
              </div>

              <Separator />

              <div className="space-y-3">
                {[
                  { name: "John Doe", email: "john@company.com", role: "Safety Officer" },
                  { name: "Jane Smith", email: "jane@company.com", role: "Administrator" },
                  { name: "Mike Johnson", email: "mike@company.com", role: "Supervisor" },
                  { name: "Sarah Wilson", email: "sarah@company.com", role: "Safety Officer" },
                ].map((user) => (
                  <div
                    key={user.email}
                    className="flex items-center justify-between p-4 rounded-lg border"
                  >
                    <div className="flex items-center gap-4">
                      <div className="p-2 rounded-lg bg-primary/10">
                        <Users className="size-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-semibold">{user.name}</p>
                        <p className="text-sm text-muted-foreground">{user.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="outline">{user.role}</Badge>
                      <Button variant="outline" size="sm">
                        Edit
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* Notifications Tab */}
        <TabsContent value="notifications" className="space-y-6">
          <Card className="p-6">
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold">Notification Preferences</h3>
                <p className="text-sm text-muted-foreground">
                  Configure when and how you receive alerts
                </p>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border">
                  <div>
                    <p className="font-semibold">Violation Alerts</p>
                    <p className="text-sm text-muted-foreground">
                      Get notified when a new violation is detected
                    </p>
                  </div>
                  <Switch defaultChecked />
                </div>

                <div className="flex items-center justify-between p-4 rounded-lg border">
                  <div>
                    <p className="font-semibold">Camera Offline Alerts</p>
                    <p className="text-sm text-muted-foreground">
                      Get notified when a camera goes offline
                    </p>
                  </div>
                  <Switch defaultChecked />
                </div>

                <div className="flex items-center justify-between p-4 rounded-lg border">
                  <div>
                    <p className="font-semibold">Daily Summary</p>
                    <p className="text-sm text-muted-foreground">
                      Receive daily compliance summary reports
                    </p>
                  </div>
                  <Switch defaultChecked />
                </div>

                <div className="flex items-center justify-between p-4 rounded-lg border">
                  <div>
                    <p className="font-semibold">Email Notifications</p>
                    <p className="text-sm text-muted-foreground">
                      Send alerts via email
                    </p>
                  </div>
                  <Switch />
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <h4 className="font-semibold">Notification Channels</h4>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Email Address</Label>
                    <Input type="email" defaultValue="safety@company.com" />
                  </div>
                  <div className="space-y-2">
                    <Label>Alert Priority</Label>
                    <Select defaultValue="high">
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline">Reset to Default</Button>
                <Button onClick={handleSave}>Save Changes</Button>
              </div>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
