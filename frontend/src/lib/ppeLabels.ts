export type PPESlug = 'helmet' | 'vest' | 'gloves' | 'goggles' | 'boots'

export const PPE_SLUGS: PPESlug[] = ['helmet', 'vest', 'gloves', 'goggles', 'boots']

const PPE_LABELS: Record<PPESlug, string> = {
  helmet:  'Helmet',
  vest:    'Safety Vest',
  gloves:  'Gloves',
  goggles: 'Goggles',
  boots:   'Safety Boots',
}

const PPE_ICONS: Record<PPESlug, string> = {
  helmet:  '⛑',
  vest:    '🦺',
  gloves:  '🧤',
  goggles: '🥽',
  boots:   '👢',
}

const PPE_COLORS: Record<PPESlug, { color: string; dim: string }> = {
  helmet:  { color: 'var(--red)',    dim: 'var(--red-dim)' },
  vest:    { color: 'var(--amber)',  dim: 'var(--amber-dim)' },
  gloves:  { color: 'var(--purple)', dim: 'var(--purple-dim)' },
  goggles: { color: 'var(--blue)',   dim: 'var(--blue-dim)' },
  boots:   { color: 'var(--green)',  dim: 'var(--green-dim)' },
}

export function displayPpe(slug: string): string {
  return PPE_LABELS[slug as PPESlug] ?? slug
}

export function ppeIcon(slug: string): string {
  return PPE_ICONS[slug as PPESlug] ?? '⚠️'
}

export function ppeColor(slug: string): { color: string; dim: string } {
  return PPE_COLORS[slug as PPESlug] ?? { color: 'var(--text-2)', dim: 'var(--bg-input)' }
}

export function isMissingPpe(missingList: string[], slug: PPESlug): boolean {
  return missingList.map(s => s.toLowerCase()).includes(slug)
}
