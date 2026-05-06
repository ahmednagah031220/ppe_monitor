import { useEffect, useMemo, useState } from "react";
import { Users, Camera, AlertTriangle, TrendingUp, Activity } from "lucide-react";
import { Link } from "react-router";
import { Card } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { KPICard } from "../components/dashboard/KPICard";
import { ViolationsChart } from "../components/dashboard/ViolationsChart";
import { ViolationsByTypeChart } from "../components/dashboard/ViolationsByTypeChart";
import { CompliancePieChart } from "../components/dashboard/CompliancePieChart";
import { LiveCameraFeed } from "../components/dashboard/LiveCameraFeed";
import { RecentViolations } from "../components/dashboard/RecentViolations";
import { useAuth } from "../components/AuthProvider";
import { apiRequest } from "../lib/api";
import { fetchViolationAnalytics, type ViolationAnalytics } from "../lib/violationAnalytics";
import type { CameraDto, ViolationDto } from "../../../../shared/dto";

const chartWindowDays = 7;

export function DashboardPage() {
  const { token } = useAuth();
  const [cameras, setCameras] = useState<CameraDto[]>([]);
  const [violationsToday, setViolationsToday] = useState<ViolationDto[]>([]);
  const [analytics, setAnalytics] = useState<ViolationAnalytics | null>(null);

  useEffect(() => {
    if (!token) return;
    void apiRequest<CameraDto[]>("/cameras", { token }).then(setCameras).catch(() => {});
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    void apiRequest<{ data: ViolationDto[]; total: number; page: number; limit: number }>(
      `/violations?from=${encodeURIComponent(from.toISOString())}&page=1&limit=200`,
      { token },
    )
      .then((result) => setViolationsToday(result.data))
      .catch(() => {});
    void fetchViolationAnalytics(token, chartWindowDays)
      .then(setAnalytics)
      .catch(() => {
        setAnalytics(null);
      });
  }, [token]);

  const activeCameras = cameras.filter((camera) => camera.status === "active").length;
  const unresolvedToday = violationsToday.filter((item) => !item.resolved_at).length;
  const complianceWeek = analytics?.summary.compliance_rate ?? 100;
  const chartByDay = useMemo(
    () => analytics?.by_day.map((row) => ({ day: row.day, violations: row.violations })) ?? [],
    [analytics],
  );
  const chartByPpe = useMemo(() => analytics?.by_ppe ?? [], [analytics]);
  const noViolationsInRange = (analytics?.summary.total ?? 0) === 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Dashboard</h1>
          <p className="text-muted-foreground mt-1">
            Real-time PPE compliance monitoring overview
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:justify-end">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-success/30 bg-success/10">
            <div className="relative">
              <Activity className="size-4 text-success" />
              <div className="absolute -inset-1 bg-success/30 blur-sm animate-pulse" />
            </div>
            <span className="text-xs font-semibold text-success">All Systems Operational</span>
          </div>
          <Link className="w-full sm:w-auto" to="/violations">
            <Button className="w-full sm:w-auto">View All Violations</Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Workers Today"
          value={String(violationsToday.length)}
          icon={Users}
          trend={{ value: violationsToday.length, isPositive: true }}
          color="primary"
        />
        <KPICard
          title="Active Cameras"
          value={`${activeCameras}/${cameras.length || 0}`}
          icon={Camera}
          trend={{ value: Math.max(cameras.length - activeCameras, 0), isPositive: false, label: "offline" }}
          color="success"
        />
        <KPICard
          title="Violations Today"
          value={String(unresolvedToday)}
          icon={AlertTriangle}
          trend={{ value: unresolvedToday, isPositive: false }}
          color="destructive"
        />
        <KPICard
          title="Compliance (7d)"
          value={`${complianceWeek}%`}
          icon={TrendingUp}
          trend={{ value: complianceWeek, isPositive: true }}
          color="success"
        />
      </div>

      {/* Charts Section */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card className="p-4 sm:p-6 md:col-span-2">
          <div className="space-y-1 mb-6">
            <h3 className="text-lg font-semibold">Violations Over Time</h3>
            <p className="text-sm text-muted-foreground">Daily counts in the last {chartWindowDays} days (server date)</p>
          </div>
          <ViolationsChart data={chartByDay} />
        </Card>

        <Card className="p-4 sm:p-6">
          <div className="space-y-1 mb-6">
            <h3 className="text-lg font-semibold">Compliance Status</h3>
            <p className="text-sm text-muted-foreground">Share of resolved vs open violations (same window)</p>
          </div>
          <CompliancePieChart compliantRate={complianceWeek} empty={noViolationsInRange} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4 sm:p-6">
          <div className="space-y-1 mb-6">
            <h3 className="text-lg font-semibold">Violations by Type</h3>
            <p className="text-sm text-muted-foreground">Breakdown of PPE violations (last {chartWindowDays} days)</p>
          </div>
          <ViolationsByTypeChart data={chartByPpe} />
        </Card>

        {/* Live Monitoring Section */}
        <Card className="p-4 sm:p-6">
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold">Live Monitoring</h3>
                <Badge className="bg-destructive text-destructive-foreground animate-pulse">
                  <Activity className="size-3 mr-1" />
                  LIVE
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">Real-time camera feeds</p>
            </div>
            <Button className="w-full sm:w-auto" variant="outline" size="sm">View All</Button>
          </div>
          <LiveCameraFeed />
        </Card>
      </div>

      {/* Recent Violations */}
      <Card className="p-4 sm:p-6">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="text-lg font-semibold">Recent Violations</h3>
            <p className="text-sm text-muted-foreground">Latest PPE compliance issues detected</p>
          </div>
          <Link className="w-full sm:w-auto" to="/violations">
            <Button className="w-full sm:w-auto" variant="outline" size="sm">View All</Button>
          </Link>
        </div>
        <RecentViolations />
      </Card>
    </div>
  );
}
