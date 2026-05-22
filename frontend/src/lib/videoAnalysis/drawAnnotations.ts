import type { InferenceDetectionDto } from '../inference/types'
import { displayPpe } from '../ppeLabels'

const COLOR_OK = '#22c55e'
const COLOR_MISSING = '#ef4444'
const COLOR_TEXT = '#ffffff'

function ppePresent(det: InferenceDetectionDto, slug: string): boolean {
  const key = slug.toLowerCase()
  if (key in det.ppe_status) return Boolean(det.ppe_status[key])
  return !det.missing_ppe.map((p) => p.toLowerCase()).includes(key)
}

/** Draw bounding boxes and per-required-PPE badges (green = found, red = missing). */
export function drawFrameAnnotations(
  ctx: CanvasRenderingContext2D,
  detections: InferenceDetectionDto[],
  requiredPpe: string[],
  scaleX: number,
  scaleY: number,
): void {
  for (const det of detections) {
    const [x, y, w, h] = det.bbox
    if (!Number.isFinite(x + y + w + h) || w <= 0 || h <= 0) continue

    const bx = x * scaleX
    const by = y * scaleY
    const bw = w * scaleX
    const bh = h * scaleY
    const boxColor = det.violation ? COLOR_MISSING : COLOR_OK

    ctx.lineWidth = 2
    ctx.strokeStyle = boxColor
    ctx.strokeRect(bx, by, bw, bh)

    const statusLabel = det.violation ? 'VIOLATION' : 'OK'
    const header = `${statusLabel} ${Math.round(det.confidence * 100)}%`
    ctx.font = '600 12px system-ui, sans-serif'
    const headerW = ctx.measureText(header).width + 8
    const headerH = 18
    ctx.fillStyle = boxColor
    ctx.fillRect(bx, Math.max(0, by - headerH), headerW, headerH)
    ctx.fillStyle = COLOR_TEXT
    ctx.fillText(header, bx + 4, Math.max(12, by - 5))

    const slugs = requiredPpe.length ? requiredPpe : det.missing_ppe
    let chipX = bx
    const chipY = by + bh + 4
    ctx.font = '500 11px system-ui, sans-serif'
    for (const slug of slugs) {
      const present = ppePresent(det, slug)
      const label = `${displayPpe(slug)}: ${present ? 'Found' : 'Missing'}`
      const chipW = ctx.measureText(label).width + 10
      const chipH = 16
      if (chipX + chipW > bx + bw + 40) chipX = bx
      ctx.fillStyle = present ? COLOR_OK : COLOR_MISSING
      ctx.fillRect(chipX, chipY, chipW, chipH)
      ctx.fillStyle = COLOR_TEXT
      ctx.fillText(label, chipX + 5, chipY + 12)
      chipX += chipW + 4
    }
  }
}
