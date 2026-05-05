import type { Camera, Worker, Violation, AnalyticsStat, ZoneStat } from '../types'

export const cameras: Camera[] = [
  { id: 'cam_1', name: 'Welding Bay A', location: 'Building 1 - Floor 2', status: 'online', fps: 25, resolution: '1080p', zone: 'Welding', lastSeen: '2 sec ago' },
  { id: 'cam_2', name: 'Assembly Line B', location: 'Building 2 - Floor 1', status: 'online', fps: 30, resolution: '1080p', zone: 'Assembly', lastSeen: '1 sec ago' },
  { id: 'cam_3', name: 'Chemical Storage', location: 'Building 3 - Ground', status: 'online', fps: 15, resolution: '720p', zone: 'Chemical', lastSeen: '3 sec ago' },
  { id: 'cam_4', name: 'Loading Dock', location: 'Warehouse - East', status: 'degraded', fps: 8, resolution: '720p', zone: 'Loading', lastSeen: '12 sec ago' },
  { id: 'cam_5', name: 'Packaging Zone', location: 'Building 2 - Floor 2', status: 'online', fps: 25, resolution: '1080p', zone: 'Packaging', lastSeen: '1 sec ago' },
  { id: 'cam_6', name: 'Maintenance Bay', location: 'Building 4 - Floor 1', status: 'offline', fps: 0, resolution: '1080p', zone: 'Maintenance', lastSeen: '4 min ago' },
]

export const workers: Worker[] = [
  { id: 'W-001', name: 'Ahmed Hassan', role: 'Welder', department: 'Manufacturing', complianceScore: 94, violations: 3, avatar: 'AH' },
  { id: 'W-002', name: 'Sara Mohamed', role: 'Supervisor', department: 'Assembly', complianceScore: 99, violations: 0, avatar: 'SM' },
  { id: 'W-003', name: 'Omar Khalil', role: 'Technician', department: 'Maintenance', complianceScore: 78, violations: 8, avatar: 'OK' },
  { id: 'W-004', name: 'Nadia Farouk', role: 'Operator', department: 'Chemical', complianceScore: 88, violations: 4, avatar: 'NF' },
  { id: 'W-005', name: 'Karim Adel', role: 'Loader', department: 'Warehouse', complianceScore: 82, violations: 6, avatar: 'KA' },
  { id: 'W-006', name: 'Layla Ibrahim', role: 'Packager', department: 'Packaging', complianceScore: 96, violations: 1, avatar: 'LI' },
]

let _violations: Violation[] = [
  { id: 'v001', camera_id: 'cam_1', camera_name: 'Welding Bay A', worker_id: 'W-001', worker_name: 'Ahmed Hassan', violation_type: 'helmet_missing', image_url: '', timestamp: new Date(Date.now() - 2*60000).toISOString(), resolved: false, zone: 'Welding', confidence: 0.97 },
  { id: 'v002', camera_id: 'cam_3', camera_name: 'Chemical Storage', worker_id: 'W-004', worker_name: 'Nadia Farouk', violation_type: 'gloves_missing', image_url: '', timestamp: new Date(Date.now() - 7*60000).toISOString(), resolved: false, zone: 'Chemical', confidence: 0.91 },
  { id: 'v003', camera_id: 'cam_4', camera_name: 'Loading Dock', worker_id: null, worker_name: null, violation_type: 'vest_missing', image_url: '', timestamp: new Date(Date.now() - 14*60000).toISOString(), resolved: false, zone: 'Loading', confidence: 0.88 },
  { id: 'v004', camera_id: 'cam_1', camera_name: 'Welding Bay A', worker_id: 'W-003', worker_name: 'Omar Khalil', violation_type: 'helmet_missing', image_url: '', timestamp: new Date(Date.now() - 28*60000).toISOString(), resolved: true, zone: 'Welding', confidence: 0.95 },
  { id: 'v005', camera_id: 'cam_4', camera_name: 'Loading Dock', worker_id: 'W-005', worker_name: 'Karim Adel', violation_type: 'vest_missing', image_url: '', timestamp: new Date(Date.now() - 45*60000).toISOString(), resolved: true, zone: 'Loading', confidence: 0.92 },
  { id: 'v006', camera_id: 'cam_3', camera_name: 'Chemical Storage', worker_id: 'W-004', worker_name: 'Nadia Farouk', violation_type: 'gloves_missing', image_url: '', timestamp: new Date(Date.now() - 90*60000).toISOString(), resolved: true, zone: 'Chemical', confidence: 0.89 },
  { id: 'v007', camera_id: 'cam_6', camera_name: 'Maintenance Bay', worker_id: 'W-003', worker_name: 'Omar Khalil', violation_type: 'vest_missing', image_url: '', timestamp: new Date(Date.now() - 120*60000).toISOString(), resolved: true, zone: 'Maintenance', confidence: 0.86 },
  { id: 'v008', camera_id: 'cam_2', camera_name: 'Assembly Line B', worker_id: null, worker_name: null, violation_type: 'helmet_missing', image_url: '', timestamp: new Date(Date.now() - 180*60000).toISOString(), resolved: true, zone: 'Assembly', confidence: 0.93 },
]

export function getViolations() { return [..._violations] }
export function resolveViolation(id: string) {
  _violations = _violations.map(v => v.id === id ? { ...v, resolved: true } : v)
}

export const analyticsTrend: AnalyticsStat[] = [
  { day: 'Mon', violations: 18, helmet: 9, vest: 6, gloves: 3, compliance: 83 },
  { day: 'Tue', violations: 14, helmet: 7, vest: 4, gloves: 3, compliance: 86 },
  { day: 'Wed', violations: 20, helmet: 10, vest: 5, gloves: 5, compliance: 81 },
  { day: 'Thu', violations: 11, helmet: 5, vest: 3, gloves: 3, compliance: 89 },
  { day: 'Fri', violations: 9,  helmet: 4, vest: 3, gloves: 2, compliance: 91 },
  { day: 'Sat', violations: 13, helmet: 6, vest: 4, gloves: 3, compliance: 88 },
  { day: 'Today', violations: 8, helmet: 4, vest: 2, gloves: 2, compliance: 87 },
]

export const zoneStats: ZoneStat[] = [
  { zone: 'Welding',     workers: 18, compliance: 73, violations: 11, status: 'critical' },
  { zone: 'Assembly',    workers: 54, compliance: 95, violations: 2,  status: 'compliant' },
  { zone: 'Chemical',    workers: 12, compliance: 82, violations: 7,  status: 'at-risk' },
  { zone: 'Loading',     workers: 38, compliance: 88, violations: 5,  status: 'compliant' },
  { zone: 'Packaging',   workers: 46, compliance: 91, violations: 4,  status: 'compliant' },
  { zone: 'Maintenance', workers: 22, compliance: 79, violations: 6,  status: 'at-risk' },
]

// Simulated WebSocket-style violation feed
let _listeners: ((v: Violation) => void)[] = []
export function onNewViolation(cb: (v: Violation) => void) {
  _listeners.push(cb)
  return () => { _listeners = _listeners.filter(l => l !== cb) }
}
export function simulateIncomingViolation() {
  const types = ['helmet_missing', 'vest_missing', 'gloves_missing'] as const
  const cam = cameras[Math.floor(Math.random() * cameras.length)]
  const worker = Math.random() > 0.3 ? workers[Math.floor(Math.random() * workers.length)] : null
  const v: Violation = {
    id: 'v' + Date.now(),
    camera_id: cam.id, camera_name: cam.name,
    worker_id: worker?.id ?? null, worker_name: worker?.name ?? null,
    violation_type: types[Math.floor(Math.random() * 3)],
    image_url: '', timestamp: new Date().toISOString(),
    resolved: false, zone: cam.zone,
    confidence: Math.round((0.82 + Math.random() * 0.16) * 100) / 100
  }
  _violations = [v, ..._violations]
  _listeners.forEach(l => l(v))
}
