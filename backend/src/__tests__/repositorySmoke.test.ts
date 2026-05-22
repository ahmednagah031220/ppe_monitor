import { describe, expect, it, vi } from 'vitest'

import { UserRepository } from '../repositories/userRepository.js'
import { WebhookRepository } from '../repositories/webhookRepository.js'
import { ZoneRepository } from '../repositories/zoneRepository.js'
import { ViolationSessionService } from '../services/violationSessionService.js'

describe('repository / service smoke', () => {
  it('WebhookRepository.list queries alert_webhook', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) }
    await new WebhookRepository().list(db as never)
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('alert_webhook'))
  })

  it('ZoneRepository.findById', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) }
    expect(await new ZoneRepository().findById(db as never, 'z1')).toBeNull()
  })

  it('UserRepository.findById', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) }
    expect(await new UserRepository().findById(db as never, 'u1')).toBeNull()
  })

  it('ViolationSessionService exposes recordDeltas', () => {
    expect(typeof new ViolationSessionService().recordDeltas).toBe('function')
  })
})
