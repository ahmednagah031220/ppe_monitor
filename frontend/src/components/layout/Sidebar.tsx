import React from 'react'
import { useLocation, Link } from 'react-router-dom'
import { StatusDot } from '../ui'

const nav = [
  { path: '/dashboard',  label: 'Dashboard',  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg> },
  { path: '/violations', label: 'Violations', icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> },
  { path: '/cameras',    label: 'Cameras',    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg> },
  { path: '/analytics',  label: 'Analytics',  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> },
]

export default function Sidebar() {
  const { pathname } = useLocation()

  return (
    <aside style={{
      width: 228, minWidth: 228, height: '100vh', position: 'sticky', top: 0,
      background: 'var(--bg-surface)', borderRight: '0.5px solid var(--border)',
      display: 'flex', flexDirection: 'column',
    }}>
      {/* Logo */}
      <div style={{ padding: '20px 20px 16px', borderBottom: '0.5px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10, flexShrink: 0,
          background: 'linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 0 16px rgba(59,130,246,0.35)'
        }}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: '-0.01em' }}>PPE Monitor</div>
          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1, display: 'flex', alignItems: 'center', gap: 5 }}>
            <StatusDot color="var(--green)" pulse /> Live System
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav style={{ padding: '14px 10px', flex: 1 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-4)', letterSpacing: '0.1em', padding: '0 10px 8px', textTransform: 'uppercase' }}>Navigation</div>
        {nav.map(item => {
          const active = pathname === item.path || (item.path !== '/' && pathname.startsWith(item.path))
          return (
            <Link key={item.path} to={item.path} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '9px 12px', borderRadius: 'var(--r-sm)', marginBottom: 2,
              color: active ? 'var(--blue)' : 'var(--text-2)',
              background: active ? 'var(--blue-dim)' : 'transparent',
              fontSize: 13, fontWeight: active ? 600 : 400,
              borderLeft: `2px solid ${active ? 'var(--blue)' : 'transparent'}`,
              transition: 'all 0.15s',
            }}>
              {item.icon}
              {item.label}
              {item.path === '/violations' && (
                <span style={{ marginLeft: 'auto', background: 'var(--red-dim)', color: 'var(--red)', borderRadius: 99, padding: '1px 7px', fontSize: 10, fontWeight: 700 }}>3</span>
              )}
            </Link>
          )
        })}

        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-4)', letterSpacing: '0.1em', padding: '16px 10px 8px', textTransform: 'uppercase' }}>System</div>
        {[
          { label: 'AI Model', sub: 'YOLOv8 · Active', color: 'var(--green)' },
          { label: 'Redis Queue', sub: 'BullMQ · 12 jobs', color: 'var(--blue)' },
          { label: 'Supabase DB', sub: 'PostgreSQL · OK', color: 'var(--green)' },
        ].map(s => (
          <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 'var(--r-sm)', marginBottom: 2 }}>
            <StatusDot color={s.color} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-2)' }}>{s.label}</div>
              <div style={{ fontSize: 10, color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>{s.sub}</div>
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div style={{ padding: '14px 18px', borderTop: '0.5px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: '50%',
            background: 'var(--blue-dim)', border: '1px solid var(--blue)44',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 11, fontWeight: 700, color: 'var(--blue)',
          }}>SA</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Safety Admin</div>
            <div style={{ fontSize: 11, color: 'var(--text-3)' }}>Facility Manager</div>
          </div>
        </div>
      </div>
    </aside>
  )
}
