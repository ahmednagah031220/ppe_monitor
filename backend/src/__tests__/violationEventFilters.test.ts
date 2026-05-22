import { describe, expect, it } from 'vitest'

import {
  buildViolationEventListWhere,
  normalizeMissingPpeQuery,
  parseViolationListFilters,
} from '../repositories/violationEventFilters.js'

describe('violationEventFilters', () => {
  it('keeps allowed PPE slugs only', () => {
    expect(normalizeMissingPpeQuery(['no_helmet', 'unknown'])).toEqual([])
    expect(normalizeMissingPpeQuery(['helmet', 'VEST'])).toEqual(['helmet', 'vest'])
  })

  it('builds resolved filter', () => {
    const { where, params } = buildViolationEventListWhere({
      resolved: false,
      page: 1,
      limit: 10,
    })
    expect(where).toContain('s.resolved_at IS NULL')
    expect(params).toEqual([])
  })

  it('parses query params into list filters', () => {
    const filters = parseViolationListFilters({
      page: '2',
      limit: '5',
      resolved: 'true',
      missing_ppe: ['helmet'],
    })
    expect(filters.page).toBe(2)
    expect(filters.limit).toBe(5)
    expect(filters.resolved).toBe(true)
    expect(filters.missingPpe).toEqual(['helmet'])
  })
})
