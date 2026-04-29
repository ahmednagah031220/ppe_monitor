import { useEffect, useState } from "react";
import { Badge } from "../ui/badge";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router";
import { useAuth } from "../AuthProvider";
import { apiRequest } from "../../lib/api";
import { subscribeToViolationEvents } from "../../lib/realtime";
import type { ViolationDto } from "../../../../../shared/dto";

export function RecentViolations() {
  const { token } = useAuth();
  const [violations, setViolations] = useState<ViolationDto[]>([]);

  useEffect(() => {
    if (!token) return;
    const load = () =>
      apiRequest<{ data: ViolationDto[]; total: number; page: number; limit: number }>("/violations?page=1&limit=5", {
        token,
      }).then((result) => setViolations(result.data));
    void load();
    const unsubscribe = subscribeToViolationEvents(() => {
      void load();
    }, token);
    return unsubscribe;
  }, [token]);

  return (
    <div className="space-y-3">
      {violations.map((violation) => (
        <Link
          key={violation.id}
          to={`/violations`}
          className="flex gap-4 p-4 rounded-lg border border-border hover:bg-accent/50 transition-colors group"
        >
          {/* Violation Image Placeholder */}
          <div className="relative size-24 flex-shrink-0 rounded-lg bg-gradient-to-br from-destructive/20 to-destructive/5 flex items-center justify-center overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(239,68,68,0.1),transparent)]" />
            <AlertTriangle className="size-10 text-destructive relative z-10" />
            <div className="absolute top-2 right-2">
              <Badge variant="destructive" className="text-xs">
                NEW
              </Badge>
            </div>
          </div>

          {/* Violation Details */}
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold font-mono text-sm">{violation.id}</p>
                <p className="text-sm text-muted-foreground">{violation.camera_name ?? "Unknown camera"}</p>
              </div>
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {new Date(violation.detected_at).toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {violation.missing_ppe.map((type) => (
                <Badge key={type} variant="destructive" className="text-xs">
                  Missing {type}
                </Badge>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Source: <span className="font-mono">{violation.camera_name ?? "N/A"}</span>
              </span>
              <span className="text-muted-foreground">
                Confidence:{" "}
                <span className="font-semibold">
                  {violation.confidence ? `${Math.round(violation.confidence * 100)}%` : "N/A"}
                </span>
              </span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
