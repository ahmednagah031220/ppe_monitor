import os from 'node:os'
import path from 'node:path'

import type { OfflineVideoAnalysisResultDto } from '../../../shared/inferenceDto.js'
import { streamAnalyzeVideoFile, type VideoAnalysisInput } from './videoStreamAnalysis.js'

export type AnalyzeVideoFileInput = VideoAnalysisInput & {
  filePath: string
}

export function allowedRoots(): string[] {
  const raw = process.env.VIDEO_ANALYZE_ALLOWED_ROOTS?.trim()
  if (!raw) {
    return [os.tmpdir(), process.cwd()]
  }
  return raw.split(',').map((p) => p.trim()).filter(Boolean)
}

export function resolveAllowedVideoPath(filePath: string): string {
  const resolved = path.resolve(filePath)
  if (resolved.includes('..')) {
    throw new Error('Invalid file path')
  }
  const roots = allowedRoots().map((r) => path.resolve(r))
  const ok = roots.some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`))
  if (!ok) {
    throw new Error(
      'File path is outside allowed roots. Set VIDEO_ANALYZE_ALLOWED_ROOTS (comma-separated).',
    )
  }
  return resolved
}

/** @deprecated Prefer streamAnalyzeVideoFile — thin wrapper for sync API. */
export async function analyzeVideoFileOnServer(
  input: AnalyzeVideoFileInput,
): Promise<OfflineVideoAnalysisResultDto> {
  const { filePath, ...analysis } = input
  return streamAnalyzeVideoFile(filePath, analysis, () => undefined)
}
