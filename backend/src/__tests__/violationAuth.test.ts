import { describe, expect, it } from 'vitest'

import { canResolveViolations } from '../lib/violationAuth.js'

describe('canResolveViolations', () => {
  it('allows admin and supervisor (advisor)', () => {
    expect(canResolveViolations('admin')).toBe(true)
    expect(canResolveViolations('supervisor')).toBe(true)
    expect(canResolveViolations('advisor')).toBe(true)
  })

  it('denies viewer and unknown roles', () => {
    expect(canResolveViolations('viewer')).toBe(false)
    expect(canResolveViolations(undefined)).toBe(false)
  })
})
