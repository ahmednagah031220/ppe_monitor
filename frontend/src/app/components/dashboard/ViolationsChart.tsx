import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const data = [
  { day: "Mon", violations: 12 },
  { day: "Tue", violations: 19 },
  { day: "Wed", violations: 15 },
  { day: "Thu", violations: 25 },
  { day: "Fri", violations: 22 },
  { day: "Sat", violations: 18 },
  { day: "Sun", violations: 23 },
];

export function ViolationsChart() {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
        <XAxis
          dataKey="day"
          className="text-xs"
          tick={{ fill: "hsl(var(--muted-foreground))" }}
        />
        <YAxis
          className="text-xs"
          tick={{ fill: "hsl(var(--muted-foreground))" }}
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
          dataKey="violations"
          stroke="hsl(var(--destructive))"
          strokeWidth={3}
          dot={{ fill: "hsl(var(--destructive))", r: 5 }}
          activeDot={{ r: 7 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
