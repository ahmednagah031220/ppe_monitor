import { Router } from 'express'
import { authenticate, authenticateJwtOrInternalApiSecret, authorize } from '../middleware/auth.js'
import { createZone, getZones, getZoneById, updateZone, deleteZone } from '../controllers/zoneController.js'
import { validateCreateZone, validateUpdateZone } from '../middleware/validate.js'

const router = Router()

/**
  * @swagger
  * /api/zones:
  *   post:
  *     summary: Create a new zone
  *     tags: [Zones]
  *     security:
  *       - cookieAuth: []
  *     requestBody:
  *       required: true
  *       content:
  *         application/json:
  *           schema:
  *             type: object
  *             required: [name]
  *             properties:
  *               name:
  *                 type: string
  *               location:
  *                 type: string
  *               description:
  *                 type: string
  *     responses:
  *       201:
  *         description: Zone created successfully
  *       400:
  *         description: Bad request
 */
router.post('/', authenticate, authorize('admin'), validateCreateZone, createZone)

/**
 * @swagger
 * /api/zones:
 *   get:
 *     summary: Get all zones
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: List of zones
 *       500:
 *         description: Server error
 */
router.get('/', authenticateJwtOrInternalApiSecret, getZones)

/**
 * @swagger
 * /api/zones/{id}:
 *   get:
 *     summary: Get zone by ID
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Zone ID
 *     responses:
 *       200:
 *         description: Zone information retrieved successfully
 *       404:
 *         description: Zone not found
 */
router.get('/:id', authenticate, getZoneById)

/**
 * @swagger
 * /api/zones/{id}:
 *   put:
 *     summary: Update zone information
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Zone ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               location:
 *                 type: string
 *               description:
 *                 type: string
 *               is_active:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Zone information updated successfully
 *       404:
 *         description: Zone not found
 */
router.put('/:id', authenticate, authorize('admin'), validateUpdateZone, updateZone)

/**
 * @swagger
 * /api/zones/{id}:
 *   delete:
 *     summary: Delete a zone
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Zone ID
 *     responses:
 *       200:
 *         description: Zone deleted successfully
 *       404:
 *         description: Zone not found
 */
router.delete('/:id', authenticate, authorize('admin'), deleteZone)

export default router
