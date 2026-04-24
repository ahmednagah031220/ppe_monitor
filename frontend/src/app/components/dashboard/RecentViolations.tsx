import { Badge } from "../ui/badge";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router";

const violations = [
  {
    id: "V-2024-001",
    timestamp: "2 minutes ago",
    camera: "Camera 3 - Zone B",
    workerId: "W-1234",
    violations: ["Helmet", "Vest"],
    confidence: 98,
  },
  {
    id: "V-2024-002",
    timestamp: "15 minutes ago",
    camera: "Camera 1 - Entrance",
    workerId: "W-5678",
    violations: ["Gloves"],
    confidence: 95,
  },
  {
    id: "V-2024-003",
    timestamp: "32 minutes ago",
    camera: "Camera 2 - Zone A",
    workerId: "W-9012",
    violations: ["Helmet"],
    confidence: 92,
  },
  {
    id: "V-2024-004",
    timestamp: "1 hour ago",
    camera: "Camera 3 - Zone B",
    workerId: "W-3456",
    violations: ["Vest", "Goggles"],
    confidence: 89,
  },
];

export function RecentViolations() {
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
                <p className="text-sm text-muted-foreground">{violation.camera}</p>
              </div>
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {violation.timestamp}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {violation.violations.map((type) => (
                <Badge key={type} variant="destructive" className="text-xs">
                  Missing {type}
                </Badge>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Worker ID: <span className="font-mono">{violation.workerId}</span>
              </span>
              <span className="text-muted-foreground">
                Confidence: <span className="font-semibold">{violation.confidence}%</span>
              </span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
