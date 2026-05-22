export type UserRole = 'admin' | 'supervisor'

export type ManagedUserDto = {
  id: string
  full_name: string
  email: string
  role: UserRole
  is_active: boolean
  force_password_change?: boolean
  email_verified?: boolean
  created_at: string
}

export type LoginResponseDto = {
  token: string
  user: ManagedUserDto
}
