import { Router } from 'express'
import { authenticate, authorize } from '../middleware/auth.js'
import { createWebhook, deleteWebhook, getWebhooks, updateWebhook } from '../controllers/webhookController.js'
import { validateCreateWebhook, validateUpdateWebhook } from '../middleware/validate.js'

const router = Router()

router.get('/', authenticate, authorize('admin'), getWebhooks)
router.post('/', authenticate, authorize('admin'), validateCreateWebhook, createWebhook)
router.patch('/:id', authenticate, authorize('admin'), validateUpdateWebhook, updateWebhook)
router.delete('/:id', authenticate, authorize('admin'), deleteWebhook)

export default router
