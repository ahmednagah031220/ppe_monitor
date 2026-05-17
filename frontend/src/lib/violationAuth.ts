/** Roles that may confirm or dismiss violations (supervisor = operational advisor). */
export const VIOLATION_RESOLVER_ROLES = ['admin', 'supervisor', 'advisor'] as const

export function canResolveViolations(role: string | undefined): boolean {
  if (!role) return false
  return (VIOLATION_RESOLVER_ROLES as readonly string[]).includes(role)
}
