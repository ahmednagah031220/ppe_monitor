import React, { useState, useEffect } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { MetricCard, Card, CardHeader, Badge, StatusDot, ProgressBar, Btn, Tag, useToast } from '../../components/ui'
import { getViolations, analyticsTrend, zoneStats, cameras, onNewViolation, simulateIncomingViolation } from '../../lib/data'
import { timeAgo, violationLabel, violationColor, violationDim, violationIcon, statusColor, statusDim, statusLabel } from '../../lib/utils'
import { subscribeToViolationEvents } from '../../lib/realtime'
import { hasApiUrl } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { displayPpe } from '../../lib/ppeLabels'
import type { Violation } from '../../types'
import { useBreakpoint } from '../../lib/useBreakpoint'

function TooltipContent({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border-md)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      {payload.map((p: any) => (
        <div key={p.name} style={{ color: p.color, display: 'flex', gap: 8 }}>
          <span>{p.name}:</span>
          <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.value}{p.name === 'compliance' ? '%' : ''}</strong>
        </div>
      ))}
    </div>
  )
}

export default function DashboardPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'
  const isTablet = bp === 'tablet'
  const [violations, setViolations] = useState(getViolations)
  const open = violations.filter(v => !v.resolved)
  const onlineCams = cameras.filter(c => c.status === 'online').length

  useEffect(() => {
    // Mock real-time simulation
    const unsub = onNewViolation((v) => {
      setViolations(getViolations())
      toast.info('🚨 New PPE Violation', `${v.camera_name} · ${violationLabel[v.violation_type]}`)
    })
    const interval = setInterval(() => simulateIncomingViolation(), 12000 + Math.random() * 8000)

    // Also subscribe to real WebSocket if API is configured
    let unsubWS = () => {}
    if (hasApiUrl()) {
      unsubWS = subscribeToViolationEvents((evt) => {
        const d = evt.data
        const cam = typeof d.camera_name === 'string' ? d.camera_name : 'Unknown'
        const missing = Array.isArray(d.missing_ppe) ? (d.missing_ppe as string[]).map(displayPpe).join(', ') : ''
        toast.info('🚨 New PPE Violation', missing ? `${cam} · Missing: ${missing}` : cam)
      }, token)
    }

    return () => { unsub(); clearInterval(interval); unsubWS() }
  }, [token])

  return (
    <div style={{ padding: isMobile ? '16px 16px' : '24px 28px', display: 'flex', flexDirection: 'column', gap: isMobile ? 14 : 20 }}>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4, minmax(0,1fr))', gap: isMobile ? 10 : 14 }}>
        <MetricCard
          label="Overall Compliance" value="87.4%" delta="+2.1% from yesterday" deltaDir="up" accent="var(--blue)"
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>}
        />
        <MetricCard
          label="Active Violations" value={String(open.length)} delta="Requires attention" deltaDir={open.length > 2 ? 'down' : 'neutral'} accent={open.length > 0 ? 'var(--red)' : 'var(--green)'}
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>}
        />
        <MetricCard
          label="Cameras Online" value={`${onlineCams}/${cameras.length}`} delta="1 degraded, 1 offline" deltaDir="neutral" accent="var(--green)"
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>}
        />
        <MetricCard
          label="Workers Monitored" value="190" delta="Across 6 zones" deltaDir="up" accent="var(--text-1)"
          icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>}
        />
      </div>

      {/* Charts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: isTablet || isMobile ? '1fr' : '1fr 340px', gap: 14 }}>
        {/* Trend chart */}
        <Card>
          <CardHeader
            title="Violations & Compliance Trend"
            subtitle="Last 7 days — data from compliance engine"
            right={
              <div style={{ display: 'flex', gap: 14 }}>
                {[{ c: 'var(--red)', l: 'Violations' }, { c: 'var(--blue)', l: 'Compliance' }].map(i => (
                  <div key={i.l} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-2)' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: i.c, display: 'inline-block' }}/>
                    {i.l}
                  </div>
                ))}
              </div>
            }
          />
          <div style={{ padding: '16px 12px 12px' }}>
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={analyticsTrend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gBlue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="gRed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false}/>
                <XAxis dataKey="day" tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false}/>
                <YAxis tick={{ fill: 'var(--text-3)', fontSize: 11, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false}/>
                <Tooltip content={<TooltipContent />}/>
                <Area type="monotone" dataKey="violations" name="violations" stroke="#ef4444" strokeWidth={2} fill="url(#gRed)" dot={{ r: 3, fill: '#ef4444' }}/>
                <Area type="monotone" dataKey="compliance" name="compliance" stroke="#3b82f6" strokeWidth={2} fill="url(#gBlue)" dot={{ r: 3, fill: '#3b82f6' }} yAxisId={0}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Violation type breakdown */}
        <Card>
          <CardHeader title="Violation Types" subtitle="Today's breakdown" />
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {[
              { type: 'helmet_missing', count: 4, pct: 50 },
              { type: 'vest_missing',   count: 2, pct: 25 },
              { type: 'gloves_missing', count: 2, pct: 25 },
            ].map((item) => {
              const vt = item.type as any
              return (
                <div key={item.type}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12 }}>
                    <span style={{ color: 'var(--text-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{violationIcon[vt]}</span>
                      {violationLabel[vt]}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: violationColor[vt] }}>{item.count}</span>
                  </div>
                  <ProgressBar pct={item.pct} color={violationColor[vt]} />
                </div>
              )
            })}

            <div style={{ borderTop: '0.5px solid var(--border)', paddingTop: 14, marginTop: 4 }}>
              <div style={{ fontSize: 11, color: 'var(--text-3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600 }}>Detection Confidence</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {[
                  { val: '0.92', label: 'avg', color: 'var(--green)' },
                  { val: '0.97', label: 'max', color: 'var(--blue)' },
                  { val: '0.84', label: 'min', color: 'var(--amber)' },
                ].map(s => (
                  <div key={s.label} style={{ flex: 1, background: 'var(--bg-input)', borderRadius: 8, padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-mono)', color: s.color }}>{s.val}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-3)' }}>{s.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Zone stats + live feed */}
      <div style={{ display: 'grid', gridTemplateColumns: isTablet || isMobile ? '1fr' : '1fr 380px', gap: 14 }}>
        {/* Zone table */}
        <Card style={{ overflow: 'hidden' }}>
          <CardHeader title="Zone Compliance" subtitle="Compliance engine output per zone" right={<Btn size="sm">View All</Btn>} />
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Zone', 'Workers', 'Compliance', 'Status', 'Violations'].map(h => (
                  <th key={h} style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-3)', textAlign: 'left', padding: '10px 22px', borderBottom: '0.5px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {zoneStats.map((z, i) => (
                <tr key={z.zone} style={{ borderBottom: i < zoneStats.length - 1 ? '0.5px solid var(--border)' : 'none' }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                >
                  <td style={{ padding: '11px 22px', fontWeight: 600, fontSize: 13 }}>{z.zone}</td>
                  <td style={{ padding: '11px 22px', color: 'var(--text-2)', fontSize: 13, fontFamily: 'var(--font-mono)' }}>{z.workers}</td>
                  <td style={{ padding: '11px 22px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ProgressBar pct={z.compliance} color={statusColor(z.status)} />
                      <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', fontWeight: 700, color: statusColor(z.status), minWidth: 34 }}>{z.compliance}%</span>
                    </div>
                  </td>
                  <td style={{ padding: '11px 22px' }}>
                    <Badge color={statusColor(z.status)} dimColor={statusDim(z.status)} size="sm">{statusLabel(z.status)}</Badge>
                  </td>
                  <td style={{ padding: '11px 22px', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 13, color: z.violations > 8 ? 'var(--red)' : z.violations > 4 ? 'var(--amber)' : 'var(--green)' }}>
                    {z.violations}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {/* Live violations feed */}
        <Card style={{ display: 'flex', flexDirection: 'column' }}>
          <CardHeader
            title="Live Violations Feed"
            subtitle="Real-time WebSocket updates"
            right={
              <Badge color="var(--red)" dimColor="var(--red-dim)">
                <StatusDot color="var(--red)" pulse />{open.length} Open
              </Badge>
            }
          />
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420 }}>
            {violations.slice(0, 8).map(v => (
              <ViolationCard key={v.id} v={v} />
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

function ViolationCard({ v }: { v: Violation }) {
  const color = violationColor[v.violation_type]
  const dim = violationDim[v.violation_type]
  return (
    <div style={{
      background: v.resolved ? 'var(--bg-input)' : dim,
      border: `0.5px solid ${v.resolved ? 'var(--border)' : color + '44'}`,
      borderRadius: 'var(--r)', padding: '11px 13px',
      opacity: v.resolved ? 0.55 : 1, transition: 'all 0.2s',
      animation: 'fade-in 0.25s ease both',
    }}>
      <div style={{ display: 'flex', gap: 10 }}>
        <span style={{ fontSize: 18, flexShrink: 0 }}>{violationIcon[v.violation_type]}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 3 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: v.resolved ? 'var(--text-2)' : 'var(--text-1)' }}>
              {violationLabel[v.violation_type]}
            </span>
            {v.resolved
              ? <Badge color="var(--text-3)" dimColor="var(--bg-input)" size="sm">Resolved</Badge>
              : <Badge color={color} dimColor={dim + '66'} size="sm">Open</Badge>
            }
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 3 }}>
            {v.camera_name} {v.worker_name ? `· ${v.worker_name}` : ''}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Tag color="var(--text-3)">{timeAgo(v.timestamp)}</Tag>
            <Tag color="var(--blue)">{(v.confidence * 100).toFixed(0)}% conf</Tag>
          </div>
        </div>
      </div>
    </div>
  )
}
