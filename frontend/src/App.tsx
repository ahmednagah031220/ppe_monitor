import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Sidebar from './components/layout/Sidebar'
import TopBar from './components/layout/TopBar'
import DashboardPage from './app/dashboard/page'
import ViolationsPage from './app/violations/page'
import CamerasPage from './app/cameras/page'
import AnalyticsPage from './app/analytics/page'

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <Sidebar />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
        <TopBar />
        <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg-base)' }}>
          {children}
        </main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard"  element={<Layout><DashboardPage /></Layout>} />
        <Route path="/violations" element={<Layout><ViolationsPage /></Layout>} />
        <Route path="/cameras"    element={<Layout><CamerasPage /></Layout>} />
        <Route path="/analytics"  element={<Layout><AnalyticsPage /></Layout>} />
        <Route path="*"           element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
