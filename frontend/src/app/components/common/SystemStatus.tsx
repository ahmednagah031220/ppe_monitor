import { Activity } from "lucide-react";
import { Badge } from "../ui/badge";

export function SystemStatus() {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-success/30 bg-success/10">
      <div className="relative">
        <Activity className="size-4 text-success" />
        <div className="absolute -inset-1 bg-success/30 blur-sm animate-pulse" />
      </div>
      <span className="text-xs font-semibold text-success">All Systems Operational</span>
    </div>
  );
}
