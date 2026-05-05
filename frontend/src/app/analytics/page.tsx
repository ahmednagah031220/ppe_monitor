import React, { useState, useEffect } from 'react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, RadarChart, Radar, PolarGrid, PolarAngleAxis, Legend,
} from 'recharts'
import { Card, CardHeader, MetricCard, ProgressBar, Badge, Btn, SelectInput, useToast } from '../../components/ui'
import { analyticsTrend, zoneStats, workers } from '../../lib/data'
import { statusColor, statusDim, violationColor, violationDim } from '../../lib/utils'
import { apiRequest, hasApiUrl } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { displayPpe, PPE_SLUGS, ppeColor, ppeIcon } from '../../lib/ppeLabels'
import type { ViolationAnalytics } from '../../types'
import { Link } from 'react-router-dom'
import { useBreakpoint } from '../../lib/useBreakpoint'

function TipBox({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border-md)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      {payload.map((p: any) => (
        <div key={p.name} style={{ color: p.color ?? p.fill, display: 'flex', gap: 8 }}>
          <span>{p.name}:</span>
          <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.value}{p.name?.includes('compliance') || p.name?.includes('rate') ? '%' : ''}</strong>
        </div>
      ))}
    </div>
  )
}

export default function AnalyticsPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'
  const isTablet = bp === 'tablet'
  const [analytics, setAnalytics] = useState<ViolationAnalytics | null>(null)
  const [days, setDays] = useState('30')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!hasApiUrl() || !token) return
    setLoading(true)
    apiRequest<ViolationAnalytics>(`/violations/analytics?days=${days}`, { token })
      .then(setAnalytics)
      .catch(err => toast.error(err instanceof Error ? err.message : 'Failed to load analytics'))
      .finally(() => setLoading(false))
  }, [token, days])

  // Use real API data or fall back to enriched mock data
  const byDay    = analytics?.by_day ?? analyticsTrend.map(d => ({ day: d.day, violations: d.violations }))
  const compRate = analytics?.summary.compliance_rate ?? Math.round(analyticsTrend.reduce((a, d) => a + d.compliance, 0) / analyticsTrend.length)
  const total    = analytics?.summary.total ?? analyticsTrend.reduce((a, d) => a + d.violations, 0)
  const resolved = analytics?.summary.resolved ?? Math.round(total * (compRate / 100))

  const byPpe = analytics?.by_ppe ?? PPE_SLUGS.map((s, i) => ({
    ppe: s, violations: [42, 31, 27, 18, 12][i] ?? 10,
  }))

  const pieData = [
    { name: 'Resolved', value: resolved, color: 'var(--green)' },
    { name: 'Open', value: Math.max(0, total - resolved), color: 'var(--red)' },
  ]

  const radarData = zoneStats.map(z => ({ zone: z.zone, compliance: z.compliance, violations: z.violations }))

  const topWorkers = [...workers].sort((a, b) => b.complianceScore - a.complianceScore).slice(0, 6)
  const bottomWorkers = [...workers].sort((a, b) => a.complianceScore - b.complianceScore).slice(0, 6)

  return (
    <div style={{ padding: isMobile ? '16px' : '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>Analytics</div>
          <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 3 }}>
            {loading ? 'Loading…' : `Last ${days} days · Compliance: ${compRate}% (resolved / total)`}
          </div>
        </div>
        <SelectInput value={days} onChange={setDays}
          options={[{ value: '7', label: 'Last 7 days' }, { value: '14', label: 'Last 14 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]}
          style={{ width: 160 }}
        />
      </div>

      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4, 1fr)', gap: isMobile ? 10 : 14 }}>
        <MetricCard label="Total Violations" value={String(total)} accent={total > 50 ? 'var(--red)' : 'var(--amber)'}
          delta={`${days}-day window`} deltaDir="neutral"
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>}
        />
        <MetricCard label="Resolved" value={String(resolved)} accent="var(--green)"
          delta={`${total > 0 ? Math.round(resolved/total*100) : 0}% of total`} deltaDir="up"
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>}
        />
        <MetricCard label="Compliance Rate" value={`${compRate}%`}
          accent={compRate >= 90 ? 'var(--green)' : compRate >= 75 ? 'var(--amber)' : 'var(--red)'}
          delta={compRate >= 90 ? 'Excellent' : compRate >= 75 ? 'Acceptable' : 'Needs attention'}
          deltaDir={compRate >= 90 ? 'up' : compRate >= 75 ? 'neutral' : 'down'}
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>}
        />
        <MetricCard label="Open Violations" value={String(Math.max(0, total - resolved))}
          accent={total - resolved > 20 ? 'var(--red)' : 'var(--amber)'}
          delta="Awaiting review" deltaDir="down"
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>}
        />
      </div>

      {/* Main charts row */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile || isTablet ? '1fr' : '2fr 1fr', gap: 14 }}>
        <Card>
          <CardHeader title="Violations Over Time" subtitle={`Daily counts — last ${days} days`} />
          <div style={{ padding: '10px 14px 14px' }}>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={byDay} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--blue)" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="var(--blue)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false}/>
                <XAxis dataKey="day" tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false}/>
                <YAxis tick={{ fill: 'var(--text-3)', fontSize: 11, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false}/>
                <Tooltip content={<TipBox />} />
                <Area type="monotone" dataKey="violations" name="violations" stroke="var(--blue)" strokeWidth={2.5} fill="url(#aGrad)" dot={{ r: 4, fill: 'var(--blue)' }} activeDot={{ r: 6 }}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Resolved vs Open" subtitle="All-time" />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '10px 14px' }}>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={52} outerRadius={72} paddingAngle={4} dataKey="value">
                  {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
              {pieData.map(d => (
                <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: d.color }}/>
                  <span style={{ color: 'var(--text-2)' }}>{d.name}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* PPE violations by type */}
      <Card>
        <CardHeader title="Violations by PPE Type" subtitle="Which equipment is most frequently missing" />
        <div style={{ padding: '14px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {byPpe.sort((a, b) => b.violations - a.violations).map(item => {
            const c = ppeColor(item.ppe)
            const pct = byPpe.length > 0 ? Math.round((item.violations / (byPpe.reduce((a, x) => a + x.violations, 0) || 1)) * 100) : 0
            return (
              <div key={item.ppe} style={{ display: 'grid', gridTemplateColumns: isMobile ? '28px 1fr 40px' : '40px 140px 1fr 60px 50px', alignItems: 'center', gap: isMobile ? 8 : 12 }}>
                <span style={{ fontSize: 20, textAlign: 'center' }}>{ppeIcon(item.ppe)}</span>
                <span style={{ fontSize: 13, fontWeight: 500 }}>{displayPpe(item.ppe)}</span>
                <ProgressBar pct={pct} color={c.color} />
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-2)', textAlign: 'right' }}>{item.violations}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', textAlign: 'right' }}>{pct}%</span>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Zone Detail (left) + Zone Radar (right) */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }}>
        <Card>
          <CardHeader title="Zone Detail" subtitle="Compliance and risk per zone" />
          <div style={{ padding: '8px 0' }}>
            {zoneStats.map(z => {
              const sc = statusColor(z.status as any); const sd = statusDim(z.status as any)
              return (
                <div key={z.zone} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 22px', borderBottom: '0.5px solid var(--border)' }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                >
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: sd, border: `0.5px solid ${sc}33`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>📍</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{z.zone}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 700, color: sc }}>{z.compliance}%</span>
                    </div>
                    <ProgressBar pct={z.compliance} color={sc} />
                    <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 11, color: 'var(--text-3)' }}>
                      <span>👷 {z.workers} workers</span>
                      <span>⚠ {z.violations} violations</span>
                      <Badge color={sc} dimColor={sd} size="sm">{z.status}</Badge>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title="Zone Compliance Radar" subtitle="Multi-dimensional zone view" />
          <div style={{ padding: '10px 14px 14px' }}>
            <ResponsiveContainer width="100%" height={260}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(255,255,255,0.06)" />
                <PolarAngleAxis dataKey="zone" tick={{ fill: 'var(--text-2)', fontSize: 11 }} />
                <Radar name="Compliance %" dataKey="compliance" stroke="var(--green)" fill="var(--green)" fillOpacity={0.15} strokeWidth={2} />
                <Radar name="Violations" dataKey="violations" stroke="var(--red)" fill="var(--red)" fillOpacity={0.1} strokeWidth={1.5} />
                <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                <Tooltip content={<TipBox />} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Worker leaderboards */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }}>
        {[
          { title: 'Top Performers', workers: topWorkers, accent: 'var(--green)', dim: 'var(--green-dim)', icon: '🏆' },
          { title: 'Needs Attention', workers: bottomWorkers, accent: 'var(--red)', dim: 'var(--red-dim)', icon: '⚠️' },
        ].map(section => (
          <Card key={section.title}>
            <CardHeader title={section.title} subtitle={`${section.workers.length} workers`} />
            <div style={{ padding: '6px 0' }}>
              {section.workers.map((w, i) => (
                <Link to={`/workers/${w.id}`} key={w.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 22px', borderBottom: i < section.workers.length - 1 ? '0.5px solid var(--border)' : 'none', cursor: 'pointer' }}
                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'}
                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                  >
                    <div style={{ width: 30, height: 30, borderRadius: '50%', background: section.dim, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{w.avatar}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{w.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{w.role} · {w.department}</div>
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 14, color: section.accent }}>{w.complianceScore}%</div>
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
