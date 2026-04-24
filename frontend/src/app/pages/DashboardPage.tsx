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

export function DashboardPage() {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-1">
            Real-time PPE compliance monitoring overview
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-success/30 bg-success/10">
            <div className="relative">
              <Activity className="size-4 text-success" />
              <div className="absolute -inset-1 bg-success/30 blur-sm animate-pulse" />
            </div>
            <span className="text-xs font-semibold text-success">All Systems Operational</span>
          </div>
          <Link to="/violations">
            <Button>View All Violations</Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Workers Today"
          value="156"
          icon={Users}
          trend={{ value: 12, isPositive: true }}
          color="primary"
        />
        <KPICard
          title="Active Cameras"
          value="8/10"
          icon={Camera}
          trend={{ value: 2, isPositive: false, label: "offline" }}
          color="success"
        />
        <KPICard
          title="Violations Today"
          value="23"
          icon={AlertTriangle}
          trend={{ value: 8, isPositive: false }}
          color="destructive"
        />
        <KPICard
          title="Compliance Rate"
          value="92.5%"
          icon={TrendingUp}
          trend={{ value: 3.2, isPositive: true }}
          color="success"
        />
      </div>

      {/* Charts Section */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card className="p-6 md:col-span-2">
          <div className="space-y-1 mb-6">
            <h3 className="text-lg font-semibold">Violations Over Time</h3>
            <p className="text-sm text-muted-foreground">Daily violation trends for the past week</p>
          </div>
          <ViolationsChart />
        </Card>

        <Card className="p-6">
          <div className="space-y-1 mb-6">
            <h3 className="text-lg font-semibold">Compliance Status</h3>
            <p className="text-sm text-muted-foreground">Overall compliance distribution</p>
          </div>
          <CompliancePieChart />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <div className="space-y-1 mb-6">
            <h3 className="text-lg font-semibold">Violations by Type</h3>
            <p className="text-sm text-muted-foreground">Breakdown of PPE violations</p>
          </div>
          <ViolationsByTypeChart />
        </Card>

        {/* Live Monitoring Section */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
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
            <Button variant="outline" size="sm">View All</Button>
          </div>
          <LiveCameraFeed />
        </Card>
      </div>

      {/* Recent Violations */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="space-y-1">
            <h3 className="text-lg font-semibold">Recent Violations</h3>
            <p className="text-sm text-muted-foreground">Latest PPE compliance issues detected</p>
          </div>
          <Link to="/violations">
            <Button variant="outline" size="sm">View All</Button>
          </Link>
        </div>
        <RecentViolations />
      </Card>
    </div>
  );
}
