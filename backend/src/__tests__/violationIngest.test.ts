import { describe, expect, it } from 'vitest'

import {
  expandStartedEventsToViolationPosts,
  normalizePpeLabel,
  violationPostDedupeKey,
} from '../lib/violationIngest.js'

describe('violationIngest (shared with ingestion rules)', () => {
  it('normalizes PPE labels like ingestion worker', () => {
    expect(normalizePpeLabel('no_helmet')).toBe('helmet')
    expect(normalizePpeLabel('vest')).toBe('vest')
    expect(normalizePpeLabel('unknown')).toBeNull()
  })

  it('builds dedupe key per event session and label', () => {
    expect(violationPostDedupeKey('e1', 's1', 'helmet')).toBe('e1:s1:helmet')
  })

  it('expands started_events into per-label POST payloads', () => {
    const posts = expandStartedEventsToViolationPosts(
      [
        {
          id: 'evt-1',
          camera_id: 'cam',
          track_id: 't1',
          session_id: 'sess-1',
          started_at: '2026-01-01T00:00:00Z',
          missing_ppe: ['helmet'],
          delta_missing_ppe: ['no_helmet', 'vest'],
          confidence: 0.9,
          snapshot_url: 'http://snap/x.jpg',
        },
      ],
      'cam-1',
    )
    expect(posts).toHaveLength(2)
    expect(posts[0].delta_missing_ppe).toEqual(['helmet'])
    expect(posts[1].delta_missing_ppe).toEqual(['vest'])
  })
})
