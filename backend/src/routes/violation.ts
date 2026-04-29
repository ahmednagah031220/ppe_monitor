import { Router, Request, Response } from 'express'
import {
  authenticate,
  authorize,
  requireInternalApiSecret,
} from '../middleware/auth.js'
import {
  validateBulkReviewViolations,
  validateCreateViolation,
  validateReviewViolation,
  validateSnapshotLock,
} from '../middleware/validate.js'
import {
  bulkReviewViolations,
  createViolation,
  setViolationSnapshotLock,
  getViolationAnalytics,
  getViolations,
  getViolationById,
  updateViolation,
  deleteViolation,
} from '../controllers/violationController.js'

const router = Router()

/**
 * @swagger
 * /api/violations:
 *   post:
 *     summary: Create a new violation event (ingestion/internal)
 *     tags: [Violations]
 *     security:
 *       - internalApiSecret: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [missing_ppe]
 *             properties:
 *               camera_id:
 *                 type: string
 *                 nullable: true
 *               zone_id:
 *                 type: string
 *                 nullable: true
 *               missing_ppe:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: [helmet, vest]
 *               snapshot_url:
 *                 type: string
 *                 nullable: true
 *               confidence:
 *                 type: number
 *                 nullable: true
 *               detected_at:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Violation created successfully
 *       400:
 *         description: Bad request
 */
router.post('/', requireInternalApiSecret, validateCreateViolation, createViolation)

/**
 * @swagger
 * /api/violations:
 *   get:
 *     summary: Get paginated violations with optional filters
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: camera_id
 *         schema:
 *           type: string
 *         description: Filter by camera ID
 *       - in: query
 *         name: zone_id
 *         schema:
 *           type: string
 *         description: Filter by zone ID
 *       - in: query
 *         name: missing_ppe
 *         schema:
 *           type: string
 *         description: Repeatable PPE filter (`?missing_ppe=helmet&missing_ppe=vest`)
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         description: Search by id/camera/zone/PPE
 *       - in: query
 *         name: resolved
 *         schema:
 *           type: boolean
 *         description: true for resolved only, false for open only
 *       - in: query
 *         name: snapshot_locked
 *         schema:
 *           type: boolean
 *         description: true for locked snapshots only, false for unlock/prunable only
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Paginated violations
 *       500:
 *         description: Server error
 */
router.get('/analytics', authenticate, getViolationAnalytics)
router.get('/', authenticate, getViolations)
router.patch('/', authenticate, authorize('admin'), validateBulkReviewViolations, bulkReviewViolations)

/**
 * @swagger
 * /api/violations/{id}:
 *   get:
 *     summary: Get violation by ID
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Violation ID
 *     responses:
 *       200:
 *         description: Violation information retrieved successfully
 *       404:
 *         description: Violation not found
 *       500:
 *         description: Server error 
 */
router.get('/:id', authenticate, getViolationById)

/**
 * @swagger
 * /api/violations/{id}/review:
 *   patch:
 *     summary: Review a single violation (confirm or dismiss)
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Violation ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [confirmed, dismissed]
 *     responses:
 *       200:
 *         description: Violation reviewed successfully
 *       400:
 *         description: Bad request
 *       404:
 *         description: Violation not found
 */
router.patch('/:id/review', authenticate, authorize('admin'), validateReviewViolation, updateViolation)
router.patch('/:id/snapshot-lock', authenticate, authorize('admin'), validateSnapshotLock, setViolationSnapshotLock)

/**
 * @swagger
 * /api/violations/{id}:
 *   delete:
 *     summary: Delete a violation
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Violation ID
 *     responses:
 *       200:
 *         description: Violation deleted successfully
 *       404:
 *         description: Violation not found
 */
router.delete('/:id', authenticate, authorize('admin'), deleteViolation)

export default router
