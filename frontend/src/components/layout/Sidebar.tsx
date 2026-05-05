import React from 'react'
import { useLocation, Link } from 'react-router-dom'
import { StatusDot } from '../ui'
import { useAuth } from '../../lib/auth'

const nav = [
  { path: '/dashboard',  label: 'Dashboard',  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg> },
  { path: '/violations', label: 'Violations', icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> },
  { path: '/cameras',    label: 'Cameras',    icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg> },
  { path: '/zones',      label: 'Zones',      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg> },
  { path: '/analytics',  label: 'Analytics',  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> },
]

const adminNav = [
  { path: '/settings', label: 'Settings', icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg> },
]

export default function Sidebar() {
  const { pathname } = useLocation()
  const { user, clearAuth } = useAuth()
  const isAdmin = user?.role === 'admin'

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
      <nav style={{ padding: '14px 10px', flex: 1, overflowY: 'auto' }}>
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
                <span style={{ marginLeft: 'auto', background: 'var(--red-dim)', color: 'var(--red)', borderRadius: 99, padding: '1px 7px', fontSize: 10, fontWeight: 700 }}>!</span>
              )}
            </Link>
          )
        })}

        {/* System status */}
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

        {/* Admin section */}
        {isAdmin && (
          <>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-4)', letterSpacing: '0.1em', padding: '16px 10px 8px', textTransform: 'uppercase' }}>Admin</div>
            {adminNav.map(item => {
              const active = pathname.startsWith(item.path)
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
                  {item.icon}{item.label}
                </Link>
              )
            })}
          </>
        )}
      </nav>

      {/* Footer - user info */}
      <div style={{ padding: '14px 18px', borderTop: '0.5px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: '50%',
            background: 'var(--blue-dim)', border: '1px solid var(--blue)44',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 11, fontWeight: 700, color: 'var(--blue)', flexShrink: 0,
          }}>
            {user ? user.full_name.split(' ').map(n => n[0]).join('').slice(0,2).toUpperCase() : 'SA'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user?.full_name ?? 'Safety Admin'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'capitalize' }}>
              {user?.role ?? 'Facility Manager'}
            </div>
          </div>
          {user && (
            <button onClick={clearAuth} title="Sign out" style={{
              background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-3)',
              padding: 4, borderRadius: 4, display: 'flex', flexShrink: 0,
            }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
