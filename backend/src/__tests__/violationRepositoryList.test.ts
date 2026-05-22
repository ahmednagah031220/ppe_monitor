import { describe, expect, it, vi } from 'vitest'

import { ViolationRepository } from '../repositories/violationRepository.js'

describe('ViolationRepository list/analytics', () => {
  it('listEvents returns paginated data', async () => {
    const row = { id: 'e1', missing_ppe: ['helmet'] }
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce({ rows: [row] })
        .mockResolvedValueOnce({ rows: [{ total: 3 }] }),
    }
    const repo = new ViolationRepository()
    const page = await repo.listEvents(db as never, { page: 1, limit: 10 })
    expect(page.data).toEqual([row])
    expect(page.total).toBe(3)
    expect(page.page).toBe(1)
    expect(page.limit).toBe(10)
  })

  it('resolveLegacyIfOpen returns row when updated', async () => {
    const row = { id: 'v1' }
    const db = { query: vi.fn().mockResolvedValue({ rows: [row] }) }
    const repo = new ViolationRepository()
    const found = await repo.resolveLegacyIfOpen(db as never, 'v1', 'user-1')
    expect(found).toEqual(row)
  })

  it('deleteLegacy returns false when missing', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rowCount: 0 }) }
    const repo = new ViolationRepository()
    expect(await repo.deleteLegacy(db as never, 'missing')).toBe(false)
  })

  it('analytics maps summary compliance rate', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ total: '4', resolved: '2', unresolved: '2' }] }),
    }
    const repo = new ViolationRepository()
    const result = await repo.analytics(db as never, 7)
    expect(result.days).toBe(7)
    expect(result.summary.total).toBe(4)
    expect(result.summary.compliance_rate).toBe(50)
  })
})
