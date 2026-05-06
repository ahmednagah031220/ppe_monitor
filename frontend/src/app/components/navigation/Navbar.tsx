import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Bell, Menu, Moon, Sun, Settings, LogOut, User, Shield } from "lucide-react";
import { useTheme } from "next-themes";
import { Link, useNavigate } from "react-router";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Badge } from "../ui/badge";
import { Avatar, AvatarFallback } from "../ui/avatar";
import { useAuth } from "../AuthProvider";
import { apiRequest } from "../../lib/api";
import { subscribeToViolationEvents } from "../../lib/realtime";
import { displayPpe } from "../../lib/ppeLabels";

type ViolationNotice = {
  id: string;
  title: string;
  description: string;
  at: number;
};

const NAV_ITEMS = [
  { to: "/", label: "Dashboard" },
  { to: "/violations", label: "Violations" },
  { to: "/cameras", label: "Cameras" },
  { to: "/zones", label: "Zones" },
  { to: "/analytics", label: "Analytics" },
  { to: "/settings", label: "Settings" },
] as const;

export function Navbar() {
  const { theme, setTheme } = useTheme();
  const { user, token, clearAuth } = useAuth();
  const navigate = useNavigate();
  const [violationNotices, setViolationNotices] = useState<ViolationNotice[]>([]);

  useEffect(() => {
    if (!token) {
      return;
    }
    return subscribeToViolationEvents((evt) => {
      const d = evt.data as Record<string, unknown>;
      const id = typeof d.id === "string" ? d.id : `evt-${Date.now()}`;
      const camera = typeof d.camera_name === "string" && d.camera_name ? d.camera_name : "Unknown camera";
      const missing = Array.isArray(d.missing_ppe) ? (d.missing_ppe as string[]) : [];
      const labels = missing.map(displayPpe).join(", ");
      const description = labels ? `${camera} · Missing: ${labels}` : camera;
      setViolationNotices((prev) =>
        [{ id, title: "New PPE violation", description, at: Date.now() }, ...prev].slice(0, 40),
      );
    }, token);
  }, [token]);

  const initials = (user?.full_name ?? "User")
    .split(" ")
    .map((part) => part[0]?.toUpperCase() ?? "")
    .slice(0, 2)
    .join("");

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/60">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo and Site Name */}
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="relative">
                <Shield className="size-8 text-primary transition-transform group-hover:scale-110" />
                <div className="absolute -inset-1 bg-primary/20 blur-lg opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">PPE Monitor</h1>
                <p className="text-xs text-muted-foreground">Construction Site Alpha</p>
              </div>
            </Link>

            {/* Navigation Links */}
            <nav className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => (
                <Link key={item.to} to={item.to}>
                  <Button variant="ghost" size="sm">{item.label}</Button>
                </Link>
              ))}
            </nav>
          </div>

          {/* Right Side Actions */}
          <div className="flex items-center gap-2">
            {/* Keep navigation reachable on mobile where desktop links are hidden. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation menu">
                  <Menu className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {NAV_ITEMS.map((item) => (
                  <DropdownMenuItem key={`mobile-${item.to}`} asChild>
                    <Link to={item.to}>{item.label}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Theme Toggle */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="relative"
            >
              <Sun className="size-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute size-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              <span className="sr-only">Toggle theme</span>
            </Button>

            {/* Notifications */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="relative">
                  <Bell className="size-5" />
                  {violationNotices.length > 0 ? (
                    <Badge className="absolute -top-1 -right-1 min-w-5 h-5 px-1 flex items-center justify-center p-0 bg-destructive text-destructive-foreground text-[10px]">
                      {violationNotices.length > 99 ? "99+" : violationNotices.length}
                    </Badge>
                  ) : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 max-h-[min(420px,70vh)] overflow-y-auto">
                <DropdownMenuLabel>Live violations</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <div className="space-y-1 p-2">
                  {violationNotices.length === 0 ? (
                    <p className="text-sm text-muted-foreground px-2 py-6 text-center">
                      No recent alerts. New detections appear here in real time.
                    </p>
                  ) : (
                    violationNotices.map((item, index) => (
                      <div
                        key={`${item.id}-${item.at}-${index}`}
                        className="flex gap-3 rounded-lg p-2 hover:bg-accent/80"
                      >
                        <div
                          className={`mt-1.5 size-2 shrink-0 rounded-full ${index === 0 ? "bg-destructive animate-pulse" : "bg-muted-foreground/50"}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium leading-tight">{item.title}</p>
                          <p className="text-xs text-muted-foreground leading-snug mt-0.5">{item.description}</p>
                          <p className="text-[11px] text-muted-foreground mt-1">
                            {formatDistanceToNow(item.at, { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User Profile */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2">
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden sm:inline-block">{user?.full_name ?? "User"}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{user?.role ?? "member"}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/settings">
                    <User className="size-4 mr-2" />
                    Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/settings">
                    <Settings className="size-4 mr-2" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await apiRequest("/auth/logout", { method: "POST", token });
                    } catch {
                      // Ignore and clear local session anyway
                    }
                    clearAuth();
                    navigate("/login");
                  }}
                >
                  <LogOut className="size-4 mr-2" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </nav>
  );
}
