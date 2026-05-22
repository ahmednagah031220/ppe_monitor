import type { Pool, PoolClient } from 'pg'

import type { WebhookDto } from '../../../shared/dto/webhook.dto.js'

const PUBLIC_COLUMNS = `id, name, url, is_active, created_at`

export type WebhookCreateInput = {
  name: string
  url: string
  secret?: string | null
  is_active?: boolean | null
}

export type WebhookUpdateInput = {
  name?: string
  url?: string
  secret?: string | null
  is_active?: boolean | null
}

export interface IWebhookRepository {
  list(db: Pool | PoolClient): Promise<WebhookDto[]>
  create(db: Pool | PoolClient, input: WebhookCreateInput): Promise<WebhookDto>
  update(db: Pool | PoolClient, id: string, input: WebhookUpdateInput): Promise<WebhookDto | null>
  delete(db: Pool | PoolClient, id: string): Promise<boolean>
}

export class WebhookRepository implements IWebhookRepository {
  async list(db: Pool | PoolClient): Promise<WebhookDto[]> {
    const { rows } = await db.query<WebhookDto>(
      `SELECT ${PUBLIC_COLUMNS}
       FROM alert_webhook
       ORDER BY created_at DESC`,
    )
    return rows
  }

  async create(db: Pool | PoolClient, input: WebhookCreateInput): Promise<WebhookDto> {
    const { rows } = await db.query<WebhookDto>(
      `INSERT INTO alert_webhook (name, url, secret, is_active)
       VALUES ($1, $2, $3, COALESCE($4, true))
       RETURNING ${PUBLIC_COLUMNS}`,
      [input.name, input.url, input.secret ?? null, input.is_active ?? null],
    )
    return rows[0]
  }

  async update(
    db: Pool | PoolClient,
    id: string,
    input: WebhookUpdateInput,
  ): Promise<WebhookDto | null> {
    const { rows } = await db.query<WebhookDto>(
      `UPDATE alert_webhook
       SET name = COALESCE($1, name),
           url = COALESCE($2, url),
           secret = COALESCE($3, secret),
           is_active = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING ${PUBLIC_COLUMNS}`,
      [input.name, input.url, input.secret, input.is_active, id],
    )
    return rows[0] ?? null
  }

  async delete(db: Pool | PoolClient, id: string): Promise<boolean> {
    const { rowCount } = await db.query(`DELETE FROM alert_webhook WHERE id = $1`, [id])
    return (rowCount ?? 0) > 0
  }
}

export const webhookRepository = new WebhookRepository()
