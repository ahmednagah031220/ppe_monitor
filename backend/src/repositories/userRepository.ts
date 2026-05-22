import type { Pool, PoolClient } from 'pg'

import type { ManagedUserDto } from '../../../shared/dto/auth.dto.js'

const PUBLIC_COLUMNS = `id, full_name, email, role, is_active, force_password_change, email_verified, created_at`

export type UserListFilters = {
  role?: string
  isActive?: boolean
}

export type UserInviteInput = {
  full_name: string
  email: string
  role: string
  password_hash: string
  verify_token_hash: string
  verify_expires_at: Date
}

export type UserUpdateInput = {
  full_name?: string
  role?: string
  is_active?: boolean
}

export interface IUserRepository {
  list(db: Pool | PoolClient, filters?: UserListFilters): Promise<ManagedUserDto[]>
  findById(db: Pool | PoolClient, id: string): Promise<ManagedUserDto | null>
  findRoleById(db: Pool | PoolClient, id: string): Promise<string | null>
  createInvite(db: Pool | PoolClient, input: UserInviteInput): Promise<ManagedUserDto>
  update(db: Pool | PoolClient, id: string, input: UserUpdateInput): Promise<ManagedUserDto | null>
  updatePasswordHash(
    db: Pool | PoolClient,
    id: string,
    password_hash: string,
  ): Promise<ManagedUserDto | null>
  delete(db: Pool | PoolClient, id: string): Promise<boolean>
}

export class UserRepository implements IUserRepository {
  async list(db: Pool | PoolClient, filters: UserListFilters = {}): Promise<ManagedUserDto[]> {
    const conditions: string[] = []
    const params: Array<string | boolean> = []

    if (filters.role) {
      params.push(filters.role)
      conditions.push(`role = $${params.length}`)
    }
    if (typeof filters.isActive === 'boolean') {
      params.push(filters.isActive)
      conditions.push(`is_active = $${params.length}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const { rows } = await db.query<ManagedUserDto>(
      `SELECT ${PUBLIC_COLUMNS}
       FROM "user"
       ${where}
       ORDER BY created_at DESC`,
      params,
    )
    return rows
  }

  async findById(db: Pool | PoolClient, id: string): Promise<ManagedUserDto | null> {
    const { rows } = await db.query<ManagedUserDto>(
      `SELECT ${PUBLIC_COLUMNS} FROM "user" WHERE id = $1`,
      [id],
    )
    return rows[0] ?? null
  }

  async findRoleById(db: Pool | PoolClient, id: string): Promise<string | null> {
    const { rows } = await db.query<{ role: string }>(
      `SELECT role FROM "user" WHERE id = $1`,
      [id],
    )
    return rows[0]?.role ?? null
  }

  async createInvite(db: Pool | PoolClient, input: UserInviteInput): Promise<ManagedUserDto> {
    const { rows } = await db.query<ManagedUserDto>(
      `INSERT INTO "user" (
         full_name, email, password_hash, role, force_password_change,
         email_verified, email_verification_token_hash, email_verification_expires_at
       )
       VALUES ($1, $2, $3, $4, true, false, $5, $6)
       RETURNING ${PUBLIC_COLUMNS}`,
      [
        input.full_name,
        input.email,
        input.password_hash,
        input.role,
        input.verify_token_hash,
        input.verify_expires_at,
      ],
    )
    return rows[0]
  }

  async update(
    db: Pool | PoolClient,
    id: string,
    input: UserUpdateInput,
  ): Promise<ManagedUserDto | null> {
    const { rows } = await db.query<ManagedUserDto>(
      `UPDATE "user"
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING ${PUBLIC_COLUMNS}`,
      [input.full_name, input.role, input.is_active, id],
    )
    return rows[0] ?? null
  }

  async updatePasswordHash(
    db: Pool | PoolClient,
    id: string,
    password_hash: string,
  ): Promise<ManagedUserDto | null> {
    const { rows } = await db.query<ManagedUserDto>(
      `UPDATE "user"
       SET password_hash = $1, force_password_change = true
       WHERE id = $2
       RETURNING ${PUBLIC_COLUMNS}`,
      [password_hash, id],
    )
    return rows[0] ?? null
  }

  async delete(db: Pool | PoolClient, id: string): Promise<boolean> {
    const { rowCount } = await db.query(`DELETE FROM "user" WHERE id = $1`, [id])
    return (rowCount ?? 0) > 0
  }
}

export const userRepository = new UserRepository()
