import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from "recharts";

const COLORS = ["hsl(var(--success))", "hsl(var(--destructive))"];

export function CompliancePieChart({
  compliantRate = 100,
  empty = false,
}: {
  compliantRate?: number;
  /** When there are no violations in the range, show a message instead of a chart. */
  empty?: boolean;
}) {
  if (empty) {
    return <p className="text-sm text-muted-foreground text-center py-12">No violations in this range.</p>;
  }
  const data = [
    { name: "Compliant (resolved)", value: compliantRate },
    { name: "Open / not resolved", value: Number((100 - compliantRate).toFixed(1)) },
  ];
  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          labelLine={false}
          label={({ name, value }) => `${name}: ${value}%`}
          outerRadius={80}
          fill="#8884d8"
          dataKey="value"
        >
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "8px",
          }}
        />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
