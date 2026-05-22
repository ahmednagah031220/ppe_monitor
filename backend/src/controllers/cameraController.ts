import { Request, Response } from 'express'

import { NotFoundError, ValidationError } from '../../../shared/errors/index.js'
import pool from '../config/db.js'
import { container } from '../container.js'
import type { CameraDto } from '../../../shared/dto/camera.dto.js'
import { deriveCameraDisplayStatus } from '../services/cameraConnectivity.js'
import { syncZoneActiveFromCameras } from '../services/zoneLifecycle.js'
import { asyncHandler } from './_base.js'

function cameraIdParam(req: Request): string {
  return String(req.params.id ?? '').trim()
}

function enrichCameraRow(row: CameraDto): CameraDto {
  const connection = row.connection_status ?? 'unknown'
  return {
    ...row,
    connection_status: connection,
    display_status: deriveCameraDisplayStatus(row.status, connection),
  }
}

async function deactivateCamerasWithoutZone(): Promise<void> {
  await container.cameraRepository.deactivateWithoutZone(pool)
}

export const createCamera = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { zone_id, name, rtsp_url, inference_fps, detection_confidence, status } = req.body

  if (!name) {
    throw new ValidationError('name is required')
  }

  const effectiveStatus = zone_id ? (status ?? 'active') : 'inactive'
  try {
    const row = await container.cameraRepository.create(pool, {
      zone_id: zone_id ?? null,
      name,
      rtsp_url,
      inference_fps,
      detection_confidence,
      status: effectiveStatus,
    })

    await syncZoneActiveFromCameras(pool)
    res.status(201).json(enrichCameraRow(row))
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === '23503') {
      throw new NotFoundError('Zone', String(zone_id ?? ''))
    }
    throw err
  }
})

export const getCameras = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { zone_id, status } = req.query
  await deactivateCamerasWithoutZone()
  await syncZoneActiveFromCameras(pool)
  const rows = await container.cameraRepository.list(pool, {
    zoneId: zone_id ? String(zone_id) : undefined,
    status: status ? String(status) : undefined,
  })

  res.json(rows.map(enrichCameraRow))
})

export const getCamera = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const row = await container.cameraRepository.findViewById(pool, cameraIdParam(req))
  if (!row) {
    throw new NotFoundError('Camera', cameraIdParam(req))
  }
  res.json(enrichCameraRow(row))
})

export const updateCamera = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { zone_id, name, rtsp_url, inference_fps, detection_confidence, status } = req.body
  const id = cameraIdParam(req)
  const existing = await container.cameraRepository.findById(pool, id)
  if (!existing) {
    throw new NotFoundError('Camera', id)
  }
  const hasZoneIdField = Object.prototype.hasOwnProperty.call(req.body, 'zone_id')
  const hasDetectionConfidenceField = Object.prototype.hasOwnProperty.call(
    req.body,
    'detection_confidence',
  )
  const nextZoneId = hasZoneIdField ? (zone_id ?? null) : (existing.zone_id ?? null)
  const nextDetectionConfidence = hasDetectionConfidenceField
    ? (detection_confidence ?? null)
    : (existing.detection_confidence ?? null)
  const nextStatus = nextZoneId ? (status ?? existing.status) : 'inactive'

  const row = await container.cameraRepository.update(pool, id, {
    zone_id: nextZoneId,
    name,
    rtsp_url,
    inference_fps,
    detection_confidence: nextDetectionConfidence,
    status: nextStatus,
  })

  if (!row) {
    throw new NotFoundError('Camera', id)
  }

  await syncZoneActiveFromCameras(pool)
  const view = await container.cameraRepository.findViewById(pool, id)
  res.json(enrichCameraRow(view ?? row))
})

export const deleteCamera = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const deleted = await container.cameraRepository.delete(pool, cameraIdParam(req))
  if (!deleted) {
    throw new NotFoundError('Camera', cameraIdParam(req))
  }
  await syncZoneActiveFromCameras(pool)
  res.status(204).send()
})
