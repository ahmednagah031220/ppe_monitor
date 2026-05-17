import { describe, expect, it } from 'vitest'

import { buildDedupeGroupKey, personKeyForLogicalZone } from '../services/zoneResolution.js'

describe('buildDedupeGroupKey', () => {
  it('maps Nagah Room and Nagah Room 2 to the same logical group', () => {
    expect(buildDedupeGroupKey('Nagah Room')).toBe('nagah room')
    expect(buildDedupeGroupKey('Nagah Room 2')).toBe('nagah room')
  })

  it('normalizes punctuation and case', () => {
    expect(buildDedupeGroupKey('  WAREHOUSE-A  ')).toBe('warehouse a')
  })
})

describe('personKeyForLogicalZone', () => {
  it('scopes person identity to dedupe group not raw zone uuid', () => {
    expect(personKeyForLogicalZone('nagah room', 'trk_1')).toBe('nagah room:trk_1')
  })
})

