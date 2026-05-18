import { Router } from 'express'
import {
  authenticate,
  authenticateJwtOrInternalApiSecret,
  authorize,
  requireInternalApiSecret,
} from '../middleware/auth.js'
import { postCameraConnectionReport } from '../controllers/cameraConnectivityController.js'
import { getSystemStatus, postServiceHeartbeat } from '../controllers/systemController.js'
import {
  getConfidenceMin,
  updateConfidenceMin,
} from '../controllers/systemSettingsController.js'

const router = Router()

router.get('/status', authenticate, getSystemStatus)
router.post('/heartbeat', requireInternalApiSecret, postServiceHeartbeat)
router.post('/cameras/connection-report', requireInternalApiSecret, postCameraConnectionReport)

// Read is open to JWT users (admins/supervisors) and internal services so the
// ingestion worker can pull the global threshold via its existing secret.
router.get('/settings/confidence-min', authenticateJwtOrInternalApiSecret, getConfidenceMin)
router.patch('/settings/confidence-min', authenticate, authorize('admin'), updateConfidenceMin)

export default router
