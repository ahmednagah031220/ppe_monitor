import type { Worker } from '../types'

export const workers: Worker[] = [
  { id: 'W-001', name: 'Ahmed Hassan', role: 'Welder', department: 'Manufacturing', complianceScore: 94, violations: 3, avatar: 'AH' },
  { id: 'W-002', name: 'Sara Mohamed', role: 'Supervisor', department: 'Assembly', complianceScore: 99, violations: 0, avatar: 'SM' },
  { id: 'W-003', name: 'Omar Khalil', role: 'Technician', department: 'Maintenance', complianceScore: 78, violations: 8, avatar: 'OK' },
  { id: 'W-004', name: 'Nadia Farouk', role: 'Operator', department: 'Chemical', complianceScore: 88, violations: 4, avatar: 'NF' },
  { id: 'W-005', name: 'Karim Adel', role: 'Loader', department: 'Warehouse', complianceScore: 82, violations: 6, avatar: 'KA' },
  { id: 'W-006', name: 'Layla Ibrahim', role: 'Packager', department: 'Packaging', complianceScore: 96, violations: 1, avatar: 'LI' },
]

// Legacy worker demo dataset used by worker detail page.
