import { describe, expect, it } from 'vitest'

import {
  anchorSetForRow,
  hammingU64Hex,
  mergeFingerprintAnchors,
  minHammingToAnchorSet,
  pickActiveIncidentMergeTarget,
} from '../services/violationDedupe.js'

describe('anchorSetForRow', () => {
  it('merges primary with json anchors', () => {
    expect(anchorSetForRow('aaaaaaaaaaaaaaaa', ['bbbbbbbbbbbbbbbb'])).toEqual([
      'aaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbb',
    ])
  })
})

describe('minHammingToAnchorSet', () => {
  it('returns min distance to any anchor', () => {
    const anchors = ['ffffffffffffffff', '0000000000000001']
    expect(minHammingToAnchorSet('ffffffffffffffff', anchors)).toBe(0)
    expect(minHammingToAnchorSet('fffffffffffffffe', anchors)).toBe(1)
  })
})

describe('mergeFingerprintAnchors', () => {
  it('does not append when within cluster max', () => {
    const base = ['aaaaaaaaaaaaaaaa']
    expect(mergeFingerprintAnchors(base, 'aaaaaaaaaaaaaaaa', 8, 26)).toEqual(base)
  })

  it('appends when outside cluster max', () => {
    const base = ['aaaaaaaaaaaaaaaa']
    const out = mergeFingerprintAnchors(base, '0000000000000000', 8, 26)
    expect(out).toEqual(['aaaaaaaaaaaaaaaa', '0000000000000000'])
  })
})

describe('real-world drift pair (same person, dHash drift)', () => {
  it('has Hamming 27 between the two logged fingerprints', () => {
    expect(hammingU64Hex('febefeeeae6efc38', '7fff7fb7b7b72748')).toBe(27)
  })
})

describe('pickActiveIncidentMergeTarget', () => {
  const row = (
    id: string,
    fp: string,
    opts: { cam?: string | null; lastSeen?: string; detected?: string; anchors?: unknown } = {},
  ) => ({
    id,
    event_id: `e-${id}`,
    detected_at: opts.detected ?? '2026-05-14T20:30:29.785Z',
    last_seen_at: opts.lastSeen ?? '2026-05-14T20:30:29.785Z',
    camera_id: opts.cam ?? '00000000-0000-4000-a002-000000000002',
    identity_fingerprint: fp,
    identity_fp_anchors: opts.anchors ?? [],
  })

  const pick = (
    candidates: ReturnType<typeof row>[],
    fp: string | null,
    cross: number,
    same: number,
    incCam: string | null,
    incAt: string | Date | null,
    reidSec: number,
    reidMax: number,
    mergeSingle: boolean,
  ) =>
    pickActiveIncidentMergeTarget(
      candidates,
      fp,
      cross,
      same,
      incCam,
      incAt,
      reidSec,
      reidMax,
      mergeSingle,
    )

  it('merges drifted fingerprint when same camera threshold allows it', () => {
    const c = [row('1', 'febefeeeae6efc38')]
    const incoming = '7fff7fb7b7b72748'
    const cam = '00000000-0000-4000-a002-000000000002'
    const t = pick(c, incoming, 26, 38, cam, '2026-05-14T20:31:31.211Z', 0, 38, false)
    expect(t?.id).toBe('1')
  })

  it('does not merge at cross-camera threshold when same-camera slack is not applied', () => {
    const c = [row('1', 'febefeeeae6efc38')]
    const incoming = '7fff7fb7b7b72748'
    const t = pick(c, incoming, 26, 38, 'other-cam-uuid', '2026-05-14T20:31:31.211Z', 0, 26, false)
    expect(t).toBeNull()
  })

  it('merges cross-camera when within re-id temporal window and re-id Hamming max', () => {
    const c = [
      row('1', 'febefeeeae6efc38', {
        cam: 'cam-a',
        lastSeen: '2026-05-14T20:30:29.785Z',
      }),
    ]
    const incoming = '7fff7fb7b7b72748'
    const t = pick(c, incoming, 26, 26, 'cam-b', '2026-05-14T20:31:00.000Z', 120, 38, false)
    expect(t?.id).toBe('1')
  })

  it('merges high drift across cameras (user cross-NVR pair, Hamming 39)', () => {
    const c = [
      row('1', 'cc666a0400000006', {
        cam: '2fc8075d-2a7a-488d-9f8b-7e8e86bc50d3',
        lastSeen: '2026-05-14T20:40:16.245Z',
        detected: '2026-05-14T20:40:16.245Z',
      }),
    ]
    const t = pick(
      c,
      '7f7fafaf6efefd37',
      30,
      38,
      '00000000-0000-4000-a002-000000000002',
      '2026-05-14T20:41:03.183Z',
      180,
      44,
      false,
    )
    expect(t?.id).toBe('1')
  })

  it('disables cross-camera re-ID slack when multiple open incidents exist for same zone+missing', () => {
    const c = [
      row('1', 'cc666a0400000006', { cam: 'cam-a', lastSeen: '2026-05-14T20:40:16.245Z' }),
      row('2', '1111111111111111', {
        cam: 'cam-b',
        lastSeen: '2026-05-14T20:40:20.000Z',
        detected: '2026-05-14T20:40:20.000Z',
      }),
    ]
    const incoming = '7f7fafaf6efefd37'
    expect(pick(c, incoming, 30, 38, 'cam-c', '2026-05-14T20:41:03.183Z', 180, 44, false)).toBeNull()
    expect(pick([c[0]], incoming, 30, 38, 'cam-c', '2026-05-14T20:41:03.183Z', 180, 44, false)?.id).toBe('1')
  })

  it('returns the only candidate when merge-single-active is on', () => {
    const c = [row('1', 'aaaaaaaaaaaaaaaa')]
    expect(pick(c, 'ffffffffffffffff', 26, 34, 'cam', null, 0, 34, true)).toEqual(c[0])
  })

  it('picks best hamming when multiple candidates', () => {
    const a = row('1', 'aaaaaaaaaaaaaaaa', { cam: 'c1' })
    const b = row('2', 'aaaaaaaaaaaaaaaa', {
      cam: 'c1',
      detected: '2026-05-15T00:00:00.000Z',
      lastSeen: '2026-05-15T00:00:00.000Z',
    })
    const p = pick([a, b], 'aaaaaaaaaaaaaaaa', 26, 34, 'c1', null, 0, 34, false)
    expect(p?.id).toBe('1')
  })

  it('returns null for single candidate when merge-single is off and fingerprint is far', () => {
    const c = [row('1', 'aaaaaaaaaaaaaaaa')]
    expect(pick(c, 'ffffffffffffffff', 26, 34, 'other', null, 0, 34, false)).toBeNull()
  })

  it('returns null when no cluster match and merge-single is off', () => {
    const c = [
      row('1', 'aaaaaaaaaaaaaaaa'),
      row('2', 'bbbbbbbbbbbbbbbb', { detected: '2026-01-02T00:00:00.000Z', lastSeen: '2026-01-02T00:00:00.000Z' }),
    ]
    expect(pick(c, '0000000000000000', 5, 5, 'c1', null, 0, 5, false)).toBeNull()
  })
})
