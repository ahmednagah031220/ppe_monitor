import React from 'react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, RadarChart, Radar, PolarGrid, PolarAngleAxis, Legend
} from 'recharts'
import { Card, CardHeader, MetricCard, ProgressBar } from '../../components/ui'
import { analyticsTrend, zoneStats, workers } from '../../lib/data'
import { statusColor, violationColor } from '../../lib/utils'

const COLORS = { helmet_missing: '#ef4444', vest_missing: '#f59e0b', gloves_missing: '#a855f7' }

const pieData = [
  { name: 'Helmet Missing', value: 42, color: '#ef4444' },
  { name: 'Vest Missing',   value: 31, color: '#f59e0b' },
  { name: 'Gloves Missing', value: 27, color: '#a855f7' },
]

const radarData = [
  { zone: 'Welding',     compliance: 73 },
  { zone: 'Assembly',    compliance: 95 },
  { zone: 'Chemical',    compliance: 82 },
  { zone: 'Loading',     compliance: 88 },
  { zone: 'Packaging',   compliance: 91 },
  { zone: 'Maintenance', compliance: 79 },
]

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border-md)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 6, fontFamily: 'var(--font-mono)' }}>{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} style={{ color: p.color, display: 'flex', justifyContent: 'space-between', gap: 16 }}>
          <span>{p.name}</span>
          <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.value}{p.dataKey === 'compliance' ? '%' : ''}</strong>
        </div>
      ))}
    </div>
  )
}

export default function AnalyticsPage() {
  return (
    <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Top metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 14 }}>
        <MetricCard label="Avg Compliance" value="87.4%" delta="+2.1% this week" deltaDir="up" accent="var(--blue)" />
        <MetricCard label="Total Violations" value="93" delta="Last 7 days" deltaDir="neutral" />
        <MetricCard label="Avg Response Time" value="4.2m" delta="To resolve an alert" deltaDir="up" accent="var(--green)" />
        <MetricCard label="Detection Accuracy" value="92.4%" delta="YOLOv8 model" deltaDir="up" accent="var(--purple)" />
      </div>

      {/* Row 1 */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}>
        {/* Violations per day stacked bar */}
        <Card>
          <CardHeader title="Violations Per Day by Type" subtitle="Stacked — helmet / vest / gloves" />
          <div style={{ padding: '16px 12px 12px' }}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={analyticsTrend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-3)', fontSize: 11, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="helmet" name="Helmet" stackId="a" fill="#ef4444" radius={[0,0,0,0]} />
                <Bar dataKey="vest"   name="Vest"   stackId="a" fill="#f59e0b" radius={[0,0,0,0]} />
                <Bar dataKey="gloves" name="Gloves" stackId="a" fill="#a855f7" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Pie chart */}
        <Card>
          <CardHeader title="Type Breakdown" subtitle="All-time distribution" />
          <div style={{ padding: '16px 20px' }}>
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                  {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '0.5px solid var(--border-md)', borderRadius: 8, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              {pieData.map(d => (
                <div key={d.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: d.color, display: 'inline-block' }} />
                    <span style={{ color: 'var(--text-2)' }}>{d.name}</span>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: d.color }}>{d.value}%</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Row 2 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        {/* Compliance trend area */}
        <Card>
          <CardHeader title="Compliance Trend" subtitle="Daily overall & per critical zone" />
          <div style={{ padding: '16px 12px 12px' }}>
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={analyticsTrend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2}/><stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false}/>
                <XAxis dataKey="day" tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false}/>
                <YAxis domain={[70,100]} tick={{ fill: 'var(--text-3)', fontSize: 11, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`}/>
                <Tooltip content={<CustomTooltip />}/>
                <Area type="monotone" dataKey="compliance" name="Compliance" stroke="#3b82f6" strokeWidth={2.5} fill="url(#gc)" dot={{ r: 3, fill: '#3b82f6' }} activeDot={{ r: 5 }}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Zone radar */}
        <Card>
          <CardHeader title="Zone Compliance Radar" subtitle="Compliance score by zone" />
          <div style={{ padding: '8px 12px 12px' }}>
            <ResponsiveContainer width="100%" height={215}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="var(--border)" />
                <PolarAngleAxis dataKey="zone" tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <Radar name="Compliance" dataKey="compliance" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} strokeWidth={2}/>
                <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '0.5px solid var(--border-md)', borderRadius: 8, fontSize: 12 }} formatter={(v: any) => [`${v}%`, 'Compliance']}/>
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Worker leaderboard */}
      <Card>
        <CardHeader title="Worker Compliance Leaderboard" subtitle="Individual scores from workers table" />
        <div style={{ padding: '14px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[...workers].sort((a, b) => b.complianceScore - a.complianceScore).map((w, i) => (
            <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 22, textAlign: 'right', fontSize: 12, fontFamily: 'var(--font-mono)', color: i < 3 ? 'var(--amber)' : 'var(--text-3)', fontWeight: 700 }}>#{i+1}</div>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--blue-dim)', border: '1px solid var(--blue)44', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--blue)', flexShrink: 0 }}>{w.avatar}</div>
              <div style={{ minWidth: 130 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{w.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{w.role} · {w.department}</div>
              </div>
              <ProgressBar pct={w.complianceScore} color={w.complianceScore >= 90 ? 'var(--green)' : w.complianceScore >= 80 ? 'var(--amber)' : 'var(--red)'} />
              <div style={{ minWidth: 44, fontFamily: 'var(--font-mono)', fontSize: 14, fontWeight: 700, textAlign: 'right', color: w.complianceScore >= 90 ? 'var(--green)' : w.complianceScore >= 80 ? 'var(--amber)' : 'var(--red)' }}>
                {w.complianceScore}%
              </div>
              <div style={{ minWidth: 50, fontSize: 12, color: w.violations > 5 ? 'var(--red)' : 'var(--text-3)', fontFamily: 'var(--font-mono)', textAlign: 'right' }}>
                {w.violations} viol.
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
