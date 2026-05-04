import type { ViolationType } from '../types'

export function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export const violationLabel: Record<ViolationType, string> = {
  helmet_missing: 'Helmet Missing',
  vest_missing:   'Vest Missing',
  gloves_missing: 'Gloves Missing',
}

export const violationColor: Record<ViolationType, string> = {
  helmet_missing: 'var(--red)',
  vest_missing:   'var(--amber)',
  gloves_missing: 'var(--purple)',
}

export const violationDim: Record<ViolationType, string> = {
  helmet_missing: 'var(--red-dim)',
  vest_missing:   'var(--amber-dim)',
  gloves_missing: 'var(--purple-dim)',
}

export const violationIcon: Record<ViolationType, string> = {
  helmet_missing: '⛑',
  vest_missing:   '🦺',
  gloves_missing: '🧤',
}

export function statusColor(s: string) {
  if (s === 'compliant' || s === 'online') return 'var(--green)'
  if (s === 'at-risk'   || s === 'degraded') return 'var(--amber)'
  return 'var(--red)'
}

export function statusDim(s: string) {
  if (s === 'compliant' || s === 'online') return 'var(--green-dim)'
  if (s === 'at-risk'   || s === 'degraded') return 'var(--amber-dim)'
  return 'var(--red-dim)'
}

export function statusLabel(s: string) {
  const map: Record<string,string> = { compliant: 'Compliant', 'at-risk': 'At Risk', critical: 'Critical', online: 'Online', offline: 'Offline', degraded: 'Degraded' }
  return map[s] ?? s
}
