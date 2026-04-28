import { createHmac } from 'node:crypto'
import pool from '../config/db.js'
import type { ViolationDto } from '../../../shared/dto.js'

type WebhookViolationEvent = Pick<ViolationDto, 'missing_ppe' | 'snapshot_url' | 'detected_at'> & {
  violation_id: string
  camera: string | null
  zone: string | null
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const signPayload = (payload: string, secret: string): string =>
  `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`

const postWithRetry = async (
  url: string,
  body: string,
  signature: string | null,
  maxAttempts = 3,
): Promise<void> => {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      if (signature) {
        headers['X-PPE-Signature'] = signature
      }

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body,
      })
      if (response.ok) {
        return
      }
      lastError = new Error(`HTTP ${response.status}`)
    } catch (error) {
      lastError = error
    }
    await wait(250 * 2 ** (attempt - 1))
  }
  throw lastError instanceof Error ? lastError : new Error('Webhook dispatch failed')
}

export const dispatchViolationWebhooks = async (event: WebhookViolationEvent): Promise<void> => {
  const payload = {
    event: 'violation.created',
    ...event,
  }
  const payloadString = JSON.stringify(payload)

  const { rows } = await pool.query(
    `SELECT url, secret
     FROM alert_webhook
     WHERE is_active = true`,
  )

  await Promise.allSettled(
    rows.map((row: { url: string; secret: string | null }) => {
      const signature = row.secret ? signPayload(payloadString, row.secret) : null
      return postWithRetry(row.url, payloadString, signature)
    }),
  )
}
