/** Roles permitted to manually resolve violations (supervisor = operational advisor). */
export const VIOLATION_RESOLVER_ROLES = ['admin', 'supervisor', 'advisor'] as const

export type ViolationResolverRole = (typeof VIOLATION_RESOLVER_ROLES)[number]

export function canResolveViolations(role: string | undefined): role is ViolationResolverRole {
  if (!role) return false
  return (VIOLATION_RESOLVER_ROLES as readonly string[]).includes(role)
}
