import React, { useEffect, useState } from 'react'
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
import { fetchSystemStatus } from './lib/systemStatus'

function Layout({ children, livePipelineReady }: { children: React.ReactNode; livePipelineReady: boolean | null }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Navbar livePipelineReady={livePipelineReady} />
      <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg-base)' }}>
        {children}
      </main>
    </div>
  )
}

function AuthGuard({ children }: { children: (state: { livePipelineReady: boolean | null }) => React.ReactNode }) {
  const { token } = useAuth()
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [livePipelineReady, setLivePipelineReady] = useState<boolean | null>(null)

  useEffect(() => {
    async function checkReadiness() {
      if (!token) return
      try {
        const backendOk = await fetch('http://localhost:3000/api/health').then((res) => res.ok)
        if (!backendOk) {
          throw new Error('Backend service is not ready')
        }
        const status = await fetchSystemStatus(token)
        setLivePipelineReady(status.live_pipeline_ok)
        setReady(true)
        setError(null)
      } catch (err) {
        setReady(false)
        setError(err instanceof Error ? err.message : 'System readiness checks failed')
      }
    }
    void checkReadiness()
  }, [token])

  if (!token) return <Navigate to="/login" replace />
  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 500, textAlign: 'center' }}>
          <h2 style={{ marginBottom: 8 }}>System readiness check</h2>
          <p style={{ color: 'var(--text-3)' }}>{error ?? 'Waiting for backend service to become ready...'}</p>
        </div>
      </div>
    )
  }
  return (
    <>
      {livePipelineReady === false && (
        <div
          style={{
            background: 'rgba(245, 158, 11, 0.15)',
            borderBottom: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#f59e0b',
            padding: '10px 16px',
            fontSize: 13,
            textAlign: 'center',
          }}
        >
          Live detection pipeline is unavailable. You can still review historical violations and analytics.
        </div>
      )}
      {children({ livePipelineReady })}
    </>
  )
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
        <Route path="/" element={<AuthGuard>{() => <Navigate to="/dashboard" replace />}</AuthGuard>} />
        <Route path="/dashboard"   element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><DashboardPage /></Layout>}</AuthGuard>} />
        <Route path="/violations"  element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><ViolationsPage /></Layout>}</AuthGuard>} />
        <Route path="/cameras"     element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><CamerasPage /></Layout>}</AuthGuard>} />
        <Route path="/analytics"   element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><AnalyticsPage /></Layout>}</AuthGuard>} />
        <Route path="/zones"       element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><ZonesPage /></Layout>}</AuthGuard>} />
        <Route path="/settings"    element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><SettingsPage /></Layout>}</AuthGuard>} />
        <Route path="/workers/:id" element={<AuthGuard>{({ livePipelineReady }) => <Layout livePipelineReady={livePipelineReady}><WorkerDetailPage /></Layout>}</AuthGuard>} />
        <Route path="*"            element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
