import React from 'react'

/* ── Badge ─────────────────────────────────────────────────── */
interface BadgeProps { color: string; dimColor: string; children: React.ReactNode; size?: 'sm' | 'md' }
export function Badge({ color, dimColor, children, size = 'md' }: BadgeProps) {
  return (
    <span style={{
      background: dimColor, color, border: `0.5px solid ${color}44`,
      borderRadius: 99, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: size === 'sm' ? '2px 8px' : '3px 10px',
      fontSize: size === 'sm' ? 10 : 11, whiteSpace: 'nowrap',
    }}>{children}</span>
  )
}

/* ── StatusDot ─────────────────────────────────────────────── */
export function StatusDot({ color, pulse }: { color: string; pulse?: boolean }) {
  return (
    <span style={{
      width: 7, height: 7, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0,
      boxShadow: `0 0 5px ${color}88`,
      animation: pulse ? 'pulse-dot 2s ease-in-out infinite' : 'none',
    }}/>
  )
}

/* ── Card ──────────────────────────────────────────────────── */
interface CardProps { children: React.ReactNode; style?: React.CSSProperties; className?: string }
export function Card({ children, style, className }: CardProps) {
  return (
    <div className={className} style={{
      background: 'var(--bg-card)', border: '0.5px solid var(--border)',
      borderRadius: 'var(--r-lg)', ...style
    }}>{children}</div>
  )
}

/* ── CardHeader ────────────────────────────────────────────── */
export function CardHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div style={{ padding: '18px 22px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '0.5px solid var(--border)' }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{subtitle}</div>}
      </div>
      {right && <div>{right}</div>}
    </div>
  )
}

/* ── Button ────────────────────────────────────────────────── */
interface BtnProps { onClick?: () => void; children: React.ReactNode; variant?: 'ghost' | 'primary' | 'danger'; size?: 'sm' | 'md'; style?: React.CSSProperties }
export function Btn({ onClick, children, variant = 'ghost', size = 'md', style }: BtnProps) {
  const base: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    border: '0.5px solid var(--border-md)', borderRadius: 'var(--r-sm)',
    fontSize: size === 'sm' ? 11 : 13, fontWeight: 500, cursor: 'pointer',
    padding: size === 'sm' ? '4px 10px' : '7px 14px',
    transition: 'all 0.15s',
  }
  const variants: Record<string, React.CSSProperties> = {
    ghost:   { background: 'var(--bg-surface)', color: 'var(--text-2)' },
    primary: { background: 'var(--blue)', color: '#fff', border: 'none' },
    danger:  { background: 'var(--red-dim)', color: 'var(--red)', borderColor: 'var(--red)44' },
  }
  return <button onClick={onClick} style={{ ...base, ...variants[variant], ...style }}>{children}</button>
}

/* ── ProgressBar ───────────────────────────────────────────── */
export function ProgressBar({ pct, color }: { pct: number; color: string }) {
  return (
    <div style={{ height: 5, background: 'var(--bg-input)', borderRadius: 3, overflow: 'hidden', flex: 1 }}>
      <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.6s ease' }}/>
    </div>
  )
}

/* ── Stat Metric Card ──────────────────────────────────────── */
interface MetricProps { label: string; value: string; delta?: string; deltaDir?: 'up' | 'down' | 'neutral'; accent?: string; icon?: React.ReactNode }
export function MetricCard({ label, value, delta, deltaDir = 'neutral', accent, icon }: MetricProps) {
  const dc = deltaDir === 'up' ? 'var(--green)' : deltaDir === 'down' ? 'var(--red)' : 'var(--text-3)'
  return (
    <Card style={{ padding: '18px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</div>
        {icon && <div style={{ color: 'var(--text-3)', opacity: 0.6 }}>{icon}</div>}
      </div>
      <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', color: accent ?? 'var(--text-1)', lineHeight: 1, marginBottom: 8, fontFamily: 'var(--font-mono)' }}>{value}</div>
      {delta && (
        <div style={{ fontSize: 12, color: dc, display: 'flex', alignItems: 'center', gap: 4 }}>
          {deltaDir === 'up' && '↑'}{deltaDir === 'down' && '↓'} {delta}
        </div>
      )}
    </Card>
  )
}

/* ── Empty State ───────────────────────────────────────────── */
export function EmptyState({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return (
    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-3)' }}>
      <div style={{ fontSize: 36, marginBottom: 12 }}>{icon}</div>
      <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-2)', marginBottom: 6 }}>{title}</div>
      {sub && <div style={{ fontSize: 12 }}>{sub}</div>}
    </div>
  )
}

/* ── Tag ───────────────────────────────────────────────────── */
export function Tag({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <span style={{
      fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 500,
      color: color ?? 'var(--text-3)', background: 'var(--bg-input)',
      border: '0.5px solid var(--border)', borderRadius: 4, padding: '2px 7px'
    }}>{children}</span>
  )
}
