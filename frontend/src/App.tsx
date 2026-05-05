import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Navbar from './components/layout/Navbar'
import DashboardPage from './app/dashboard/page'
import ViolationsPage from './app/violations/page'
import CamerasPage from './app/cameras/page'
import AnalyticsPage from './app/analytics/page'
import SettingsPage from './app/settings/page'
import ZonesPage from './app/zones/page'
import WorkerDetailPage from './app/workers/detail/page'
import LoginPage from './app/login/page'
import ResetPasswordPage from './app/reset-password/page'
import SetupAccountPage from './app/setup-account/page'
import { useAuth } from './lib/auth'

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Navbar />
      <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg-base)' }}>
        {children}
      </main>
    </div>
  )
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public auth routes */}
        <Route path="/login"          element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/setup-account"  element={<SetupAccountPage />} />

        {/* Protected app routes */}
        <Route path="/" element={<AuthGuard><Navigate to="/dashboard" replace /></AuthGuard>} />
        <Route path="/dashboard"   element={<AuthGuard><Layout><DashboardPage /></Layout></AuthGuard>} />
        <Route path="/violations"  element={<AuthGuard><Layout><ViolationsPage /></Layout></AuthGuard>} />
        <Route path="/cameras"     element={<AuthGuard><Layout><CamerasPage /></Layout></AuthGuard>} />
        <Route path="/analytics"   element={<AuthGuard><Layout><AnalyticsPage /></Layout></AuthGuard>} />
        <Route path="/zones"       element={<AuthGuard><Layout><ZonesPage /></Layout></AuthGuard>} />
        <Route path="/settings"    element={<AuthGuard><Layout><SettingsPage /></Layout></AuthGuard>} />
        <Route path="/workers/:id" element={<AuthGuard><Layout><WorkerDetailPage /></Layout></AuthGuard>} />
        <Route path="*"            element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
