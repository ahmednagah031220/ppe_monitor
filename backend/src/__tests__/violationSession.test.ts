import { describe, expect, it } from 'vitest'

import {
  idempotencyKeyFor,
  parseSessionUuid,
  personKeyFor,
  pickCrossCameraCanonicalSessionId,
  type ZoneSessionPeer,
} from '../services/violationSession.js'

describe('personKeyFor', () => {
  it('combines zone and track id', () => {
    expect(personKeyFor('zone-1', 'trk_42')).toBe('zone-1:trk_42')
  })
})

describe('parseSessionUuid', () => {
  it('accepts dashed UUID', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000'
    expect(parseSessionUuid(id)).toBe(id)
  })

  it('normalizes hex without dashes', () => {
    expect(parseSessionUuid('550e8400e29b41d4a716446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000',
    )
  })
})

describe('pickCrossCameraCanonicalSessionId', () => {
  const peer = (id: string, fp: string, lastSeen: string): ZoneSessionPeer => ({
    id,
    identity_fingerprint: fp,
    owner_camera_id: '00000000-0000-4000-a002-000000000002',
    last_seen_at: lastSeen,
    opened_at: lastSeen,
    person_key: 'zone:trk_a',
  })

  it('merges same-person fingerprints across cameras (dHash drift)', () => {
    const peers = [peer('a7962298-4dec-4502-9488-91b2d1b57769', 'd79e3e3e6e4ede08', '2026-05-17T16:48:09.553Z')]
    const canon = pickCrossCameraCanonicalSessionId(
      peers,
      '62391025-fac4-4fa0-94ee-bb497c078b6c',
      'dddc6cf030800003',
      new Date('2026-05-17T16:48:10.542Z'),
    )
    expect(canon).toBe('a7962298-4dec-4502-9488-91b2d1b57769')
  })

  it('does not merge unrelated people in the same zone', () => {
    const peers = [peer('aaaa', 'ffffffffffffffff', '2026-05-17T16:48:09.553Z')]
    const canon = pickCrossCameraCanonicalSessionId(
      peers,
      'bbbb',
      '0000000000000001',
      new Date('2026-05-17T16:48:10.542Z'),
    )
    expect(canon).toBeNull()
  })
})

describe('idempotencyKeyFor uniqueness across cameras', () => {
  it('differs when session_id differs (why zone dedupe is required)', () => {
    const sessionA = '8e8758f4-13a2-47d1-b687-66a3d511f38c'
    const sessionB = '977101dc-f0e1-446b-a54b-565e3ba85dcf'
    const kA = idempotencyKeyFor('1ec2de89692e4d839cbe193f0e7a92a0', sessionA, 'vest')
    const kB = idempotencyKeyFor('beef942869e14615be3389e1f5a370f3', sessionB, 'vest')
    expect(kA).not.toBe(kB)
  })
})

describe('idempotencyKeyFor', () => {
  it('builds event:session:type key', () => {
    const session = '550e8400-e29b-41d4-a716-446655440000'
    expect(idempotencyKeyFor('evt1', session, 'vest')).toBe(
      `evt1:550e8400-e29b-41d4-a716-446655440000:vest`,
    )
  })
})
