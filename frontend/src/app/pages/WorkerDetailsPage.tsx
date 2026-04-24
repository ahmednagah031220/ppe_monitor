import { useParams } from "react-router";
import { ArrowLeft, User, TrendingUp, AlertTriangle, CheckCircle2, Calendar } from "lucide-react";
import { Link } from "react-router";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { Avatar, AvatarFallback } from "../components/ui/avatar";
import { Progress } from "../components/ui/progress";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const complianceData = [
  { date: "Apr 1", rate: 95 },
  { date: "Apr 4", rate: 88 },
  { date: "Apr 7", rate: 92 },
  { date: "Apr 10", rate: 85 },
  { date: "Apr 13", rate: 94 },
  { date: "Apr 14", rate: 90 },
];

const violationHistory = [
  {
    id: "V-2024-001",
    date: "2024-04-14",
    time: "14:32",
    type: "Helmet",
    location: "Zone B",
    status: "Resolved",
  },
  {
    id: "V-2024-015",
    date: "2024-04-12",
    time: "09:15",
    type: "Vest",
    location: "Zone A",
    status: "Resolved",
  },
  {
    id: "V-2024-028",
    date: "2024-04-09",
    time: "16:42",
    type: "Gloves",
    location: "Zone B",
    status: "Resolved",
  },
];

export function WorkerDetailsPage() {
  const { id } = useParams();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to="/">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="size-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Worker Profile</h1>
          <p className="text-muted-foreground mt-1">Compliance history and statistics</p>
        </div>
      </div>

      {/* Worker Info Card */}
      <Card className="p-6">
        <div className="flex items-start gap-6">
          <Avatar className="size-24 border-4 border-primary">
            <AvatarFallback className="bg-primary text-primary-foreground text-2xl">
              JD
            </AvatarFallback>
          </Avatar>

          <div className="flex-1">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-2xl font-bold">John Doe</h2>
                <p className="text-muted-foreground">Worker ID: {id}</p>
                <div className="flex gap-2 mt-2">
                  <Badge>Construction Worker</Badge>
                  <Badge variant="outline">Zone A & B</Badge>
                </div>
              </div>
              <Button>Edit Profile</Button>
            </div>

            <div className="grid gap-4 md:grid-cols-3 mt-6">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Department</p>
                <p className="font-semibold">Construction</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Shift</p>
                <p className="font-semibold">Day (7AM - 3PM)</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Supervisor</p>
                <p className="font-semibold">Mike Johnson</p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Statistics Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card className="p-6">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Overall Compliance</p>
              <p className="text-3xl font-bold">90.5%</p>
              <div className="flex items-center gap-1 text-sm text-success">
                <TrendingUp className="size-4" />
                <span>+2.3%</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-success/10 text-success">
              <CheckCircle2 className="size-6" />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Total Violations</p>
              <p className="text-3xl font-bold">12</p>
              <p className="text-xs text-muted-foreground">Last 30 days</p>
            </div>
            <div className="p-3 rounded-xl bg-destructive/10 text-destructive">
              <AlertTriangle className="size-6" />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Days Active</p>
              <p className="text-3xl font-bold">156</p>
              <p className="text-xs text-muted-foreground">Since Jan 2024</p>
            </div>
            <div className="p-3 rounded-xl bg-primary/10 text-primary">
              <Calendar className="size-6" />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Most Common</p>
              <p className="text-xl font-bold">Helmet</p>
              <p className="text-xs text-muted-foreground">5 violations</p>
            </div>
            <div className="p-3 rounded-xl bg-warning/10 text-warning">
              <User className="size-6" />
            </div>
          </div>
        </Card>
      </div>

      {/* Compliance Trend */}
      <Card className="p-6">
        <div className="space-y-1 mb-6">
          <h3 className="text-lg font-semibold">Compliance Trend</h3>
          <p className="text-sm text-muted-foreground">Daily compliance rate over time</p>
        </div>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={complianceData}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="date"
              className="text-xs"
              tick={{ fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              className="text-xs"
              tick={{ fill: "hsl(var(--muted-foreground))" }}
              domain={[0, 100]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "8px",
              }}
            />
            <Line
              type="monotone"
              dataKey="rate"
              stroke="hsl(var(--primary))"
              strokeWidth={3}
              dot={{ fill: "hsl(var(--primary))", r: 5 }}
              activeDot={{ r: 7 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      {/* PPE Compliance Breakdown */}
      <Card className="p-6">
        <div className="space-y-1 mb-6">
          <h3 className="text-lg font-semibold">PPE Compliance Breakdown</h3>
          <p className="text-sm text-muted-foreground">Compliance rate by equipment type</p>
        </div>
        <div className="space-y-4">
          {[
            { name: "Helmet", rate: 95 },
            { name: "Vest", rate: 88 },
            { name: "Gloves", rate: 92 },
            { name: "Boots", rate: 98 },
            { name: "Goggles", rate: 85 },
          ].map((item) => (
            <div key={item.name} className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">{item.name}</span>
                <span className="font-semibold">{item.rate}%</span>
              </div>
              <Progress value={item.rate} className="h-2" />
            </div>
          ))}
        </div>
      </Card>

      {/* Violation History */}
      <Card className="p-6">
        <div className="space-y-1 mb-6">
          <h3 className="text-lg font-semibold">Recent Violations</h3>
          <p className="text-sm text-muted-foreground">Latest compliance issues</p>
        </div>
        <div className="space-y-3">
          {violationHistory.map((violation) => (
            <div
              key={violation.id}
              className="flex items-center justify-between p-4 rounded-lg border border-border hover:bg-accent/50 transition-colors"
            >
              <div className="flex items-center gap-4">
                <div className="p-2 rounded-lg bg-destructive/10">
                  <AlertTriangle className="size-5 text-destructive" />
                </div>
                <div>
                  <p className="font-semibold font-mono text-sm">{violation.id}</p>
                  <p className="text-sm text-muted-foreground">
                    {violation.date} at {violation.time} - {violation.location}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <Badge variant="destructive">Missing {violation.type}</Badge>
                <Badge variant="outline">{violation.status}</Badge>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
