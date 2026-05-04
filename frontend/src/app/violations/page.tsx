import React, { useState, useEffect } from 'react'
import { Card, CardHeader, Badge, Btn, Tag, EmptyState, StatusDot } from '../../components/ui'
import { getViolations, resolveViolation, onNewViolation, simulateIncomingViolation } from '../../lib/data'
import { timeAgo, violationLabel, violationColor, violationDim, violationIcon, statusColor } from '../../lib/utils'
import type { Violation, ViolationType } from '../../types'

const ALL_TYPES: ViolationType[] = ['helmet_missing', 'vest_missing', 'gloves_missing']

export default function ViolationsPage() {
  const [violations, setViolations] = useState(getViolations)
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all')
  const [typeFilter, setTypeFilter] = useState<ViolationType | 'all'>('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const unsub = onNewViolation(() => setViolations(getViolations()))
    const interval = setInterval(() => simulateIncomingViolation(), 15000 + Math.random() * 10000)
    return () => { unsub(); clearInterval(interval) }
  }, [])

  const filtered = violations.filter(v => {
    if (filter === 'open' && v.resolved) return false
    if (filter === 'resolved' && !v.resolved) return false
    if (typeFilter !== 'all' && v.violation_type !== typeFilter) return false
    if (search && !v.camera_name.toLowerCase().includes(search.toLowerCase()) &&
        !(v.worker_name ?? '').toLowerCase().includes(search.toLowerCase()) &&
        !v.zone.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const handleResolve = (id: string) => {
    resolveViolation(id)
    setViolations(getViolations())
  }

  const open = violations.filter(v => !v.resolved).length

  return (
    <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Stats bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
        {[
          { label: 'Total Today', val: violations.length, color: 'var(--text-1)' },
          { label: 'Open', val: open, color: 'var(--red)' },
          { label: 'Resolved', val: violations.length - open, color: 'var(--green)' },
          { label: 'Helmet Missing', val: violations.filter(v => v.violation_type === 'helmet_missing').length, color: 'var(--red)' },
        ].map(s => (
          <Card key={s.label} style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ fontSize: 26, fontWeight: 700, fontFamily: 'var(--font-mono)', color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 500 }}>{s.label}</div>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card style={{ padding: '14px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {/* Search */}
          <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
            <svg style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by camera, worker, zone…"
              style={{ width: '100%', background: 'var(--bg-input)', border: '0.5px solid var(--border)', borderRadius: 'var(--r-sm)', padding: '7px 10px 7px 30px', color: 'var(--text-1)', fontSize: 13, fontFamily: 'var(--font-ui)', outline: 'none' }}
            />
          </div>

          {/* Status pills */}
          <div style={{ display: 'flex', gap: 4, background: 'var(--bg-input)', borderRadius: 8, padding: 3 }}>
            {(['all', 'open', 'resolved'] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)} style={{
                padding: '5px 14px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500,
                background: filter === f ? 'var(--bg-card)' : 'transparent',
                color: filter === f ? 'var(--text-1)' : 'var(--text-3)',
                cursor: 'pointer', textTransform: 'capitalize', transition: 'all 0.15s',
              }}>{f}</button>
            ))}
          </div>

          {/* Type filter */}
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => setTypeFilter('all')} style={{ padding: '5px 12px', borderRadius: 6, border: `0.5px solid ${typeFilter === 'all' ? 'var(--blue)' : 'var(--border)'}`, background: typeFilter === 'all' ? 'var(--blue-dim)' : 'transparent', color: typeFilter === 'all' ? 'var(--blue)' : 'var(--text-3)', fontSize: 12, cursor: 'pointer' }}>All Types</button>
            {ALL_TYPES.map(t => (
              <button key={t} onClick={() => setTypeFilter(t)} style={{ padding: '5px 10px', borderRadius: 6, border: `0.5px solid ${typeFilter === t ? violationColor[t] : 'var(--border)'}`, background: typeFilter === t ? violationDim[t] : 'transparent', color: typeFilter === t ? violationColor[t] : 'var(--text-3)', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                <span>{violationIcon[t]}</span>
                {t.replace('_missing', '')}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Table */}
      <Card style={{ overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Type', 'Camera', 'Zone', 'Worker', 'Confidence', 'Time', 'Status', 'Action'].map(h => (
                <th key={h} style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-3)', textAlign: 'left', padding: '11px 18px', borderBottom: '0.5px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.07em', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={8}><EmptyState icon="✅" title="No violations found" sub="Try adjusting your filters" /></td></tr>
            )}
            {filtered.map((v, i) => (
              <tr key={v.id} style={{ borderBottom: i < filtered.length - 1 ? '0.5px solid var(--border)' : 'none', opacity: v.resolved ? 0.6 : 1 }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
              >
                <td style={{ padding: '11px 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{violationIcon[v.violation_type]}</span>
                    <Badge color={violationColor[v.violation_type]} dimColor={violationDim[v.violation_type]} size="sm">{violationLabel[v.violation_type]}</Badge>
                  </div>
                </td>
                <td style={{ padding: '11px 18px', fontSize: 13, fontWeight: 500 }}>{v.camera_name}</td>
                <td style={{ padding: '11px 18px' }}>
                  <Tag>{v.zone}</Tag>
                </td>
                <td style={{ padding: '11px 18px', fontSize: 13, color: 'var(--text-2)' }}>{v.worker_name ?? <span style={{ color: 'var(--text-3)' }}>Unknown</span>}</td>
                <td style={{ padding: '11px 18px', fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--blue)', fontWeight: 600 }}>{(v.confidence * 100).toFixed(0)}%</td>
                <td style={{ padding: '11px 18px', fontSize: 12, color: 'var(--text-3)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{timeAgo(v.timestamp)}</td>
                <td style={{ padding: '11px 18px' }}>
                  {v.resolved
                    ? <Badge color="var(--green)" dimColor="var(--green-dim)" size="sm">Resolved</Badge>
                    : <Badge color="var(--red)" dimColor="var(--red-dim)" size="sm">
                        <StatusDot color="var(--red)" pulse /> Open
                      </Badge>
                  }
                </td>
                <td style={{ padding: '11px 18px' }}>
                  {!v.resolved && (
                    <Btn size="sm" variant="ghost" onClick={() => handleResolve(v.id)}>Resolve</Btn>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
