import type { Pool, PoolClient } from 'pg'

import type { ViolationDto } from '../../../shared/dto/violation.dto.js'
import {
  bulkReviewViolationEvents,
  recordSessionDeltas,
  reviewViolationEvent,
  setViolationSessionSnapshotLock,
  type RecordDeltaInput,
  type RecordDeltaResult,
} from './violationSession.js'
import {
  fetchViolationEventDto,
  findZoneCanonicalEventForType,
  type ZoneCanonicalEvent,
} from './violationSessionQuery.js'

export type { RecordDeltaInput, RecordDeltaResult, ZoneCanonicalEvent }

/**
 * DIP facade for violation session lifecycle writes and session-scoped reads.
 * Controllers depend on this class via `container` instead of importing modules directly.
 */
export class ViolationSessionService {
  findZoneCanonicalEventForType(
    client: Pool | PoolClient,
    zoneIds: string[],
    violationType: string,
    detectedAt: Date | null,
    windowSec?: number,
  ) {
    return findZoneCanonicalEventForType(
      client,
      zoneIds,
      violationType,
      detectedAt,
      windowSec,
    )
  }

  fetchEventDto(client: Pool | PoolClient, eventId: string) {
    return fetchViolationEventDto(client, eventId)
  }

  recordDeltas(client: Pool | PoolClient, input: RecordDeltaInput): Promise<RecordDeltaResult> {
    return recordSessionDeltas(client, input)
  }

  setSnapshotLock(
    client: Pool | PoolClient,
    sessionId: string,
    locked: boolean,
  ): Promise<ViolationDto | null> {
    return setViolationSessionSnapshotLock(client, sessionId, locked)
  }

  reviewEvent(
    client: Pool | PoolClient,
    violationId: string,
    resolvedBy: string,
  ): Promise<ViolationDto | null> {
    return reviewViolationEvent(client, violationId, resolvedBy)
  }

  bulkReview(
    client: Pool | PoolClient,
    violationIds: string[],
    resolvedBy: string,
  ): Promise<ViolationDto[]> {
    return bulkReviewViolationEvents(client, violationIds, resolvedBy)
  }
}

export const violationSessionService = new ViolationSessionService()
