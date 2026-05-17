import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { violationAutoExpireEnabled } from '../config/violationEnv.js'

describe('violationAutoExpireEnabled', () => {
  let prev: string | undefined

  beforeEach(() => {
    prev = process.env.VIOLATION_AUTO_EXPIRE_ENABLED
  })

  afterEach(() => {
    if (prev === undefined) delete process.env.VIOLATION_AUTO_EXPIRE_ENABLED
    else process.env.VIOLATION_AUTO_EXPIRE_ENABLED = prev
  })

  it('defaults to false (manual resolution in production)', () => {
    delete process.env.VIOLATION_AUTO_EXPIRE_ENABLED
    expect(violationAutoExpireEnabled()).toBe(false)
  })

  it('enables when explicitly set', () => {
    process.env.VIOLATION_AUTO_EXPIRE_ENABLED = '1'
    expect(violationAutoExpireEnabled()).toBe(true)
  })
})
