import { Request, Response } from 'express'

import { NotFoundError, ValidationError } from '../../../shared/errors/index.js'
import pool from '../config/db.js'
import { container } from '../container.js'
import { syncZoneActiveFromCameras } from '../services/zoneLifecycle.js'
import { buildDedupeGroupKey } from '../services/zoneResolution.js'
import { asyncHandler } from './_base.js'

function zoneIdParam(req: Request): string {
  return String(req.params.id ?? '').trim()
}

export const createZone = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { name, description, required_ppe, is_active } = req.body

  if (!name) {
    throw new ValidationError('Name is required')
  }

  const row = await container.zoneRepository.create(pool, {
    name,
    description,
    required_ppe,
    is_active,
    dedupe_group_key: buildDedupeGroupKey(name),
  })

  await syncZoneActiveFromCameras(pool)
  res.status(201).json(row)
})

export const getZones = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { is_active } = req.query
  const filters =
    typeof is_active !== 'undefined' ? { isActive: String(is_active) === 'true' } : undefined

  const rows = await container.zoneRepository.list(pool, filters)
  res.json(rows)
})

export const getZoneById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const row = await container.zoneRepository.findById(pool, zoneIdParam(req))
  if (!row) {
    throw new NotFoundError('Zone', zoneIdParam(req))
  }
  res.json(row)
})

export const updateZone = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { name, description, required_ppe, is_active } = req.body

  const dedupeKey = typeof name === 'string' ? buildDedupeGroupKey(name) : null
  const row = await container.zoneRepository.update(pool, zoneIdParam(req), {
    name,
    description,
    required_ppe,
    is_active,
    dedupe_group_key: dedupeKey,
  })

  if (!row) {
    throw new NotFoundError('Zone', zoneIdParam(req))
  }

  await syncZoneActiveFromCameras(pool)
  res.json(row)
})

export const deleteZone = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const deleted = await container.zoneRepository.delete(pool, zoneIdParam(req))
  if (!deleted) {
    throw new NotFoundError('Zone', zoneIdParam(req))
  }
  res.status(204).send()
})
