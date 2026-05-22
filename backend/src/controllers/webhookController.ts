import { Request, Response } from 'express'

import { NotFoundError, ValidationError } from '../../../shared/errors/index.js'
import pool from '../config/db.js'
import { container } from '../container.js'
import { asyncHandler } from './_base.js'

function webhookIdParam(req: Request): string {
  return String(req.params.id ?? '').trim()
}

export const getWebhooks = asyncHandler(async (_req: Request, res: Response): Promise<void> => {
  const rows = await container.webhookRepository.list(pool)
  res.json(rows)
})

export const createWebhook = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { name, url, secret, is_active } = req.body
  if (!name || !url) {
    throw new ValidationError('name and url are required')
  }
  const row = await container.webhookRepository.create(pool, {
    name,
    url,
    secret,
    is_active,
  })
  res.status(201).json(row)
})

export const updateWebhook = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const id = webhookIdParam(req)
  const { name, url, secret, is_active } = req.body
  const row = await container.webhookRepository.update(pool, id, {
    name,
    url,
    secret,
    is_active,
  })
  if (!row) {
    throw new NotFoundError('Webhook', id)
  }
  res.json(row)
})

export const deleteWebhook = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const id = webhookIdParam(req)
  const deleted = await container.webhookRepository.delete(pool, id)
  if (!deleted) {
    throw new NotFoundError('Webhook', id)
  }
  res.status(204).send()
})
