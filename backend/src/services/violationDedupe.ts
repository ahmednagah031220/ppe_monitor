export {
  violationActiveExitTimeoutSec,
  violationClusterHammingMax,
  violationDedupeHammingMax,
  violationDedupeWindowSec,
  violationFingerprintAnchorsCap,
  violationLogDedupeEnabled,
  violationMergeSingleActiveInZone,
  violationReidClusterHammingMax,
  violationReidTemporalSec,
  violationSameCameraClusterHammingMax,
} from '../config/violationEnv.js'

export function parseAnchorsJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x): x is string => typeof x === 'string' && /^[0-9a-f]{16}$/i.test(x.trim()))
    .map((s) => s.trim().toLowerCase())
}

export function anchorSetForRow(primary: string | null | undefined, anchorsJson: unknown): string[] {
  const fromJson = parseAnchorsJson(anchorsJson)
  const p =
    primary && typeof primary === 'string' && /^[0-9a-f]{16}$/i.test(primary.trim())
      ? primary.trim().toLowerCase()
      : null
  return [...new Set(p ? [p, ...fromJson] : fromJson)]
}

export function minHammingToAnchorSet(fp: string | null, anchors: string[]): number {
  if (!fp || anchors.length === 0) return 64
  return Math.min(...anchors.map((a) => hammingU64Hex(fp, a)))
}

export function mergeFingerprintAnchors(
  existing: string[],
  incoming: string | null,
  cap: number,
  clusterMax: number,
): string[] {
  const base = [...existing]
  if (!incoming) return base
  if (minHammingToAnchorSet(incoming, base) <= clusterMax) return base
  base.push(incoming)
  while (base.length > cap) base.shift()
  return base
}

export type ActiveIncidentCandidate = {
  id: string
  event_id: string | null
  detected_at: string | Date
  last_seen_at: string | Date
  camera_id: string | null
  identity_fingerprint: string | null
  identity_fp_anchors: unknown
}

/**
 * Computes the effective Hamming threshold for one candidate row vs the incoming frame.
 *
 * - **Same camera** as the open row → `sameCamMax` (tolerates lighting / pose drift on one stream).
 * - **Different cameras** → normally `crossMax` (stricter cross-view matching).
 * - **Re-ID window**: if there is only one open row for this zone+missing_ppe, the incoming time
 *   falls within `reidTemporalSec` after the row's `last_seen_at`, and re-ID is enabled
 *   (`reidTemporalSec > 0`), use `max(crossMax, reidMax)` so overlapping cameras can extend
 *   one incident without splitting on appearance drift.
 * - **Multiple simultaneous open rows** → re-ID slack is **disabled** (`multipleSimultaneousOpen`)
 *   so two different people in the same zone are never merged via the looser cross-camera cap.
 */
function effectiveClusterHammingMax(
  row: ActiveIncidentCandidate,
  incomingCameraId: string | null,
  crossMax: number,
  sameCamMax: number,
  reidTemporalSec: number,
  reidMax: number,
  incomingAt: Date | null,
  /** When several unresolved rows exist for the same zone+missing_ppe, do not use loose re-ID (avoids merging two different people). */
  multipleSimultaneousOpen: boolean,
): number {
  const incCam = incomingCameraId?.trim() || null
  const rowCam = row.camera_id?.trim() || null
  if (incCam && rowCam && incCam === rowCam) return sameCamMax

  if (
    !multipleSimultaneousOpen &&
    reidTemporalSec > 0 &&
    incomingAt !== null &&
    !Number.isNaN(incomingAt.getTime())
  ) {
    const last = new Date(row.last_seen_at).getTime()
    if (!Number.isNaN(last)) {
      const gapSec = (incomingAt.getTime() - last) / 1000
      if (gapSec >= 0 && gapSec <= reidTemporalSec) return Math.max(crossMax, reidMax)
    }
  }
  return crossMax
}

/**
 * Choose which open violation row to extend, or null to insert a new row.
 *
 * Callers must pre-filter candidates by `zone_id` + `missing_ppe` + `last_seen_at` exit window;
 * this function adds the person-identity dimension via fingerprint anchors.
 *
 * **Concurrency:** `createViolation` must hold the `(zone_id, missing_ppe)` advisory transaction
 * lock so concurrent workers never read/write candidate anchor sets interleaved.
 * **Stale opens:** Callers run `expireStaleOpenViolations` before candidate selection so ghosts
 * outside the exit window cannot absorb new detections.
 *
 * `mergeSingleActive` bypasses fingerprint matching only when **exactly one** open candidate exists
 * (single-occupant mode); with multiple opens, re-ID slack is disabled so incidents stay separate.
 *
 * Uses stricter Hamming for cross-camera rows unless optional re-id temporal window applies;
 * same reporting camera as the row uses a looser same-camera threshold to tolerate appearance drift.
 * When several open rows match zone+missing_ppe, cross-camera re-ID slack is disabled so distinct
 * simultaneous violators are not collapsed into one incident.
 */
export function pickActiveIncidentMergeTarget(
  candidates: ActiveIncidentCandidate[],
  fpValue: string | null,
  crossCameraClusterMax: number,
  sameCameraClusterMax: number,
  incomingCameraId: string | null | undefined,
  incomingDetectedAt: string | Date | null | undefined,
  reidTemporalSec: number,
  reidClusterMax: number,
  mergeSingleActive: boolean,
): ActiveIncidentCandidate | null {
  if (candidates.length === 0) return null
  if (mergeSingleActive && candidates.length === 1) return candidates[0]

  const incomingAt =
    incomingDetectedAt === null || incomingDetectedAt === undefined
      ? null
      : new Date(incomingDetectedAt)

  const incCam = typeof incomingCameraId === 'string' ? incomingCameraId : null
  const multipleSimultaneousOpen = candidates.length > 1

  let best: ActiveIncidentCandidate | null = null
  let bestDist = 999
  for (const row of candidates) {
    const anchors = anchorSetForRow(row.identity_fingerprint, row.identity_fp_anchors)
    const dist = fpValue ? minHammingToAnchorSet(fpValue, anchors) : 64
    const maxH = effectiveClusterHammingMax(
      row,
      incCam,
      crossCameraClusterMax,
      sameCameraClusterMax,
      reidTemporalSec,
      reidClusterMax,
      incomingAt,
      multipleSimultaneousOpen,
    )
    if (dist > maxH) continue
    const rowT = new Date(row.detected_at).getTime()
    const bestT = best ? new Date(best.detected_at).getTime() : 0
    if (best === null || dist < bestDist || (dist === bestDist && rowT < bestT)) {
      best = row
      bestDist = dist
    }
  }
  return best
}

/**
 * Hamming distance on 16-char lowercase hex strings (64-bit fingerprints).
 */
export function hammingU64Hex(a: string, b: string): number {
  const norm = (s: string) => s.trim().toLowerCase().replace(/^0x/, '')
  const x = norm(a)
  const y = norm(b)
  if (x.length !== y.length || x.length !== 16) {
    return 64
  }
  try {
    const ax = BigInt('0x' + x)
    const bx = BigInt('0x' + y)
    let diff = ax ^ bx
    let c = 0
    while (diff !== 0n) {
      c += Number(diff & 1n)
      diff >>= 1n
    }
    return c
  } catch {
    return 64
  }
}
