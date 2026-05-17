import type { NextFunction, Request, Response } from 'express'
import { describe, expect, it } from 'vitest'

import {
  validateCreateViolation,
  validateUpdateViolationMedia,
} from '../middleware/validate.js'

interface MockRes {
  statusCode?: number
  body?: unknown
  status: (code: number) => MockRes
  json: (body: unknown) => MockRes
}

function makeRes(): MockRes {
  return {
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
}

function run(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
  body: unknown,
): { status: number | undefined; body: unknown; nextCalled: boolean } {
  const res = makeRes()
  let nextCalled = false
  const next: NextFunction = () => {
    nextCalled = true
  }
  handler({ body } as unknown as Request, res as unknown as Response, next)
  return { status: res.statusCode, body: res.body, nextCalled }
}

describe('validateCreateViolation', () => {
  it('rejects missing snapshot_url with 400', () => {
    const result = run(validateCreateViolation, {
      missing_ppe: ['helmet'],
    })
    expect(result.status).toBe(400)
    expect(result.nextCalled).toBe(false)
    expect(result.body).toMatchObject({ error: expect.stringContaining('snapshot_url') })
  })

  it('rejects empty-string snapshot_url with 400', () => {
    const result = run(validateCreateViolation, {
      missing_ppe: ['helmet'],
      snapshot_url: '   ',
    })
    expect(result.status).toBe(400)
  })

  it('accepts a valid payload with snapshot_url + event_id', () => {
    const result = run(validateCreateViolation, {
      missing_ppe: ['helmet'],
      snapshot_url: 'http://x/y.jpg',
      event_id: 'evt-aaa',
    })
    expect(result.nextCalled).toBe(true)
    expect(result.status).toBeUndefined()
  })

  it('accepts delta_missing_ppe with track_id and session_id', () => {
    const result = run(validateCreateViolation, {
      delta_missing_ppe: ['vest'],
      track_id: 'trk_1',
      session_id: '550e8400-e29b-41d4-a716-446655440000',
      snapshot_url: 'http://x/y.jpg',
      event_id: 'evt-aaa',
    })
    expect(result.nextCalled).toBe(true)
  })

  it('requires track_id and session_id when delta_missing_ppe is set', () => {
    expect(
      run(validateCreateViolation, {
        delta_missing_ppe: ['vest'],
        snapshot_url: 'http://x/y.jpg',
      }).status,
    ).toBe(400)
    expect(
      run(validateCreateViolation, {
        delta_missing_ppe: ['vest'],
        track_id: 'trk_1',
        snapshot_url: 'http://x/y.jpg',
      }).status,
    ).toBe(400)
  })

  it('rejects empty event_id when present', () => {
    const result = run(validateCreateViolation, {
      missing_ppe: ['helmet'],
      snapshot_url: 'http://x/y.jpg',
      event_id: '   ',
    })
    expect(result.status).toBe(400)
  })

  it('accepts optional identity_fingerprint hex', () => {
    const result = run(validateCreateViolation, {
      missing_ppe: ['helmet'],
      snapshot_url: 'http://x/y.jpg',
      identity_fingerprint: 'a1b2c3d4e5f60718',
    })
    expect(result.nextCalled).toBe(true)
  })

  it('rejects invalid identity_fingerprint length', () => {
    const result = run(validateCreateViolation, {
      missing_ppe: ['helmet'],
      snapshot_url: 'http://x/y.jpg',
      identity_fingerprint: 'abc',
    })
    expect(result.status).toBe(400)
  })
})

describe('validateUpdateViolationMedia', () => {
  it('rejects empty body with 400', () => {
    const result = run(validateUpdateViolationMedia, {})
    expect(result.status).toBe(400)
  })

  it('rejects empty-string media URL with 400', () => {
    const result = run(validateUpdateViolationMedia, { video_url: '' })
    expect(result.status).toBe(400)
  })

  it('accepts a valid video_url', () => {
    const result = run(validateUpdateViolationMedia, { video_url: 'http://x/y.mp4' })
    expect(result.nextCalled).toBe(true)
  })

  it('accepts thumbnail_url alone', () => {
    const result = run(validateUpdateViolationMedia, { thumbnail_url: 'http://x/y.jpg' })
    expect(result.nextCalled).toBe(true)
  })
})
