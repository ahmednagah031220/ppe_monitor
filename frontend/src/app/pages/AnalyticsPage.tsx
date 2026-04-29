import { useEffect, useMemo, useState } from "react";
import { Card } from "../components/ui/card";
import { useAuth } from "../components/AuthProvider";
import { ViolationsChart } from "../components/dashboard/ViolationsChart";
import { ViolationsByTypeChart } from "../components/dashboard/ViolationsByTypeChart";
import { CompliancePieChart } from "../components/dashboard/CompliancePieChart";
import { toast } from "sonner";
import { fetchViolationAnalytics, type ViolationAnalytics } from "../lib/violationAnalytics";

const analyticsDays = 30;

export function AnalyticsPage() {
  const { token } = useAuth();
  const [analytics, setAnalytics] = useState<ViolationAnalytics | null>(null);

  useEffect(() => {
    if (!token) return;
    void fetchViolationAnalytics(token, analyticsDays)
      .then(setAnalytics)
      .catch((error) => toast.error(error instanceof Error ? error.message : "Failed loading analytics"));
  }, [token]);

  const complianceRate = analytics?.summary.compliance_rate ?? 100;
  const noViolationsInRange = (analytics?.summary.total ?? 0) === 0;

  const violationsByDay = useMemo(
    () => analytics?.by_day.map((row) => ({ day: row.day, violations: row.violations })) ?? [],
    [analytics],
  );

  const violationsByType = useMemo(() => analytics?.by_ppe ?? [], [analytics]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">Analytics</h1>
        <p className="text-muted-foreground mt-1">
          Last {analyticsDays} days — compliance: {complianceRate}% (resolved / total events)
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card className="p-6 md:col-span-2">
          <h3 className="text-lg font-semibold mb-4">Violations Over Time</h3>
          <ViolationsChart data={violationsByDay} />
        </Card>
        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Compliance</h3>
          <CompliancePieChart compliantRate={complianceRate} empty={noViolationsInRange} />
        </Card>
      </div>

      <Card className="p-6">
        <h3 className="text-lg font-semibold mb-4">Violations by PPE Type</h3>
        <ViolationsByTypeChart data={violationsByType} />
      </Card>
    </div>
  );
}
