import { Router, Request, Response } from 'express';
import pool from '../config/db.js';
import { authenticate, authorize } from '../middleware/auth.js';
import bcrypt from 'bcrypt';

const router = Router();

/**
 * Create User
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
 * Get All Users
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
 * Get User By ID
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
 * Update User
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
 * Delete User
 */
router.delete("/:id", authenticate, authorize("admin"), async (req: Request, res: Response): Promise<void> => {
  try {
    await pool.query(`DELETE FROM "user" WHERE id = $1`, [req.params.id]);
    res.json({ message: "User deleted" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
