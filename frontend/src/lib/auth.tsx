import React, { createContext, useContext, useState } from 'react'

export interface AuthUser {
  id: string
  full_name: string
  email: string
  role: 'admin' | 'supervisor'
  is_active: boolean
  force_password_change: boolean
}

interface AuthState {
  user: AuthUser | null
  token: string | null
}

interface AuthContextValue extends AuthState {
  setAuth: (state: AuthState) => void
  clearAuth: () => void
}

const AuthContext = createContext<AuthContextValue>({
  user: null, token: null,
  setAuth: () => {}, clearAuth: () => {},
})

const STORAGE_KEY = 'ppe-auth'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuthState] = useState<AuthState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      return saved ? (JSON.parse(saved) as AuthState) : { user: null, token: null }
    } catch { return { user: null, token: null } }
  })

  const setAuth = (state: AuthState) => {
    setAuthState(state)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }

  const clearAuth = () => {
    setAuthState({ user: null, token: null })
    localStorage.removeItem(STORAGE_KEY)
  }

  return (
    <AuthContext.Provider value={{ ...auth, setAuth, clearAuth }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
