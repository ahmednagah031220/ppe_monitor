import { Router, Request, Response } from 'express';
import pool from '../config/db.js';
import { authenticate, authorize } from '../middleware/auth.js';
import bcrypt from 'bcrypt';

const router = Router();

/**
  * @swagger
  * /api/users:
  *   post:
  *     summary: Create a new user
  *     tags: [Users]
  *     security:
  *       - cookieAuth: []
  *     requestBody:
  *       required: true
  *       content:
  *         application/json:
  *           schema:
  *             type: object
  *             required: [full_name, email, password, role]
  *             properties:
  *               full_name:
  *                 type: string
  *               email:
  *                 type: string
  *               password:
  *                 type: string
  *               role:
  *                 type: string
  *     responses:
  *       201:
  *         description: User created successfully
  *       400:
  *         description: Bad request
 */
router.post("/", authenticate, authorize("admin"), async (req: Request, res: Response): Promise<void> => {
  try {
    const { full_name, email, password, role } = req.body;

    if (!full_name || !email || !password || !role) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    const password_hash = await bcrypt.hash(password, 10);

    const query = `
      INSERT INTO "user" (full_name, email, password_hash, role)
      VALUES ($1, $2, $3, $4)
      RETURNING id, full_name, email, role, is_active, created_at
    `;

    const { rows } = await pool.query(query, [
      full_name,
      email,
      password_hash,
      role,
    ]);

    res.status(201).json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /api/users:
 *   get:
 *     summary: Get all users
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: List of users
 *       401:
 *         description: Unauthorized
 */
router.get("/", authenticate, authorize("admin"), async (_req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(`
      SELECT id, full_name, email, role, is_active, created_at
      FROM "user"
      ORDER BY created_at DESC
    `);

    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Get user by ID
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: User ID
 *     responses:
 *       200:
 *         description: User information retrieved successfully
 *       404:
 *         description: User not found
 */
router.get("/:id", authenticate, authorize("admin"), async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT id, full_name, email, role, is_active, created_at 
       FROM "user" WHERE id = $1`,
      [req.params.id]
    );

    if (!rows.length) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /api/users/{id}:
 *   put:
 *     summary: Update user information
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: User ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               full_name:
 *                 type: string
 *               role:
 *                 type: string
 *               is_active:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: User information updated successfully
 *       404:
 *         description: User not found
 */
router.put("/:id", authenticate, authorize("admin"), async (req: Request, res: Response): Promise<void> => {
  try {
    const { full_name, role, is_active } = req.body;

    const { rows } = await pool.query(
      `UPDATE "user"
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING id, full_name, email, role, is_active, created_at`,
      [full_name, role, is_active, req.params.id]
    );

    if (!rows.length) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /api/users/{id}:
 *   delete:
 *     summary: Delete a user
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: User ID
 *     responses:
 *       200:
 *         description: User deleted successfully
 *       404:
 *         description: User not found
 */
router.delete("/:id", authenticate, authorize("admin"), async (req: Request, res: Response): Promise<void> => {
  const { rows } = await pool.query(`SELECT id FROM "user" WHERE id = $1`, [req.params.id]);

  if (!rows.length) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  
  try {
    await pool.query(`DELETE FROM "user" WHERE id = $1`, [req.params.id]);
    res.json({ message: "User deleted" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
