import { describe, expect, it, vi } from 'vitest'

import { ViolationRepository } from '../repositories/violationRepository.js'

describe('ViolationRepository', () => {
  it('findLegacyViewById returns row from query', async () => {
    const row = {
      id: 'v1',
      camera_id: 'c1',
      zone_id: null,
      camera_name: 'Cam',
      zone_name: null,
      missing_ppe: ['helmet'],
      confidence: 0.9,
      detected_at: new Date().toISOString(),
      resolved_at: null,
      snapshot_url: 'http://example/s.jpg',
      video_url: null,
      thumbnail_url: null,
    }
    const db = {
      query: vi.fn().mockResolvedValue({ rows: [row] }),
    }
    const repo = new ViolationRepository()
    const found = await repo.findLegacyViewById(db as never, 'v1')
    expect(found).toEqual(row)
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('FROM violation v'), ['v1'])
  })

  it('findLegacyViewById returns null when missing', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) }
    const repo = new ViolationRepository()
    expect(await repo.findLegacyViewById(db as never, 'missing')).toBeNull()
  })

  it('findEventViewById queries violation_event view', async () => {
    const row = { id: 'e1', missing_ppe: ['vest'] }
    const db = {
      query: vi.fn().mockResolvedValue({ rows: [row] }),
    }
    const repo = new ViolationRepository()
    const found = await repo.findEventViewById(db as never, 'e1')
    expect(found).toEqual(row)
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('violation_event ve'),
      ['e1'],
    )
  })
})
