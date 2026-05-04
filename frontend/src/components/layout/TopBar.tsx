import React, { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { StatusDot, Btn } from '../ui'
import { useTheme } from '../../lib/theme'

const titles: Record<string, string> = {
  '/dashboard':  'Dashboard',
  '/violations': 'Violations',
  '/cameras':    'Camera Management',
  '/analytics':  'Analytics',
}

export default function TopBar() {
  const { pathname } = useLocation()
  const { theme, toggle } = useTheme()
  const [time, setTime] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setTime(new Date()), 1000); return () => clearInterval(t) }, [])

  const title = titles[pathname] ?? 'PPE Monitor'
  const timeStr = time.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  const dateStr = time.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const isDark = theme === 'dark'

  return (
    <header style={{
      height: 56, background: 'var(--bg-surface)', borderBottom: '0.5px solid var(--border)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 28px', position: 'sticky', top: 0, zIndex: 50, flexShrink: 0,
      transition: 'background 0.2s ease',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>{title}</span>
        <span style={{ fontSize: 11, color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>{dateStr}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {/* WebSocket live indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'var(--bg-card)', border: '0.5px solid var(--border)', borderRadius: 8, padding: '5px 12px' }}>
          <StatusDot color="var(--green)" pulse />
          <span style={{ fontSize: 11, color: 'var(--text-2)', fontFamily: 'var(--font-mono)' }}>WS LIVE</span>
          <span style={{ fontSize: 12, color: 'var(--text-1)', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{timeStr}</span>
        </div>

        {/* System status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {[
            { label: 'Inference', ok: true },
            { label: 'Queue', ok: true },
            { label: 'DB', ok: true },
          ].map(s => (
            <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-3)' }}>
              <StatusDot color={s.ok ? 'var(--green)' : 'var(--red)'} />
              {s.label}
            </div>
          ))}
        </div>

        {/* Theme toggle */}
        <button
          onClick={toggle}
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          style={{
            width: 36, height: 36, borderRadius: 8,
            background: 'var(--bg-card)', border: '0.5px solid var(--border-md)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-2)', cursor: 'pointer', transition: 'all 0.15s', flexShrink: 0,
          }}
          onMouseEnter={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-1)'}
          onMouseLeave={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-2)'}
        >
          {isDark ? (
            /* Sun icon */
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="5"/>
              <line x1="12" y1="1" x2="12" y2="3"/>
              <line x1="12" y1="21" x2="12" y2="23"/>
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
              <line x1="1" y1="12" x2="3" y2="12"/>
              <line x1="21" y1="12" x2="23" y2="12"/>
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
            </svg>
          ) : (
            /* Moon icon */
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
            </svg>
          )}
        </button>

        <Btn size="sm">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Export Report
        </Btn>
      </div>
    </header>
  )
}
