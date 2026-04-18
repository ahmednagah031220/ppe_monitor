import { Router, Request, Response } from 'express'
import { authenticate, authorize } from '../middleware/auth.js'
import { createViolation,getViolations, getViolationById, updateViolation, deleteViolation } from '../controllers/violationController.js'

const router = Router()

/**
 * @swagger
 * /api/violations:
 *   post:
 *     summary: Create a new violation
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [camera_id, violation_type]
 *             properties:
 *               camera_id:
 *                 type: string
 *               violation_type:
 *                 type: string
 *               snapshot_url:
 *                 type: string
 *               severity:
 *                 type: string
 *               occurred_at:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Violation created successfully
 *       400:
 *         description: Bad request
 */
router.post('/', authenticate, createViolation)

/**
 * @swagger
 * /api/violations:
 *   get:
 *     summary: Get all violations with optional filters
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
 *         name: status
 *         schema:
 *           type: string
 *         description: Filter by violation status (pending, confirmed, dismissed)
 *       - in: query
 *         name: severity
 *         schema:
 *           type: string
 *         description: Filter by severity (low, medium, high)
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *         description: Number of records to return
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *         description: Number of records to skip
 *     responses:
 *       200:
 *         description: List of violations
 *       500:
 *         description: Server error
 */
router.get('/', authenticate, getViolations)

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
 * /api/violations:
 *  patch:
 *     summary: Review a violation (confirm or dismiss)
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
router.patch('/:id/review', authenticate, updateViolation)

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
