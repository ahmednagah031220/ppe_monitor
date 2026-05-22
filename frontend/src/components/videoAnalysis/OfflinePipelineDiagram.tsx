import React from 'react'

/** Visualizes offline file flow (parallel to live CCTV, not graphify-out). */
export function OfflinePipelineDiagram() {
  const steps = [
    { label: 'Video file', sub: 'Upload or server path' },
    { label: 'Frame adapter', sub: 'Sample @ configurable FPS' },
    { label: 'POST /detect', sub: 'Same inference API as CCTV' },
    { label: 'EventManager', sub: 'started + finalized events' },
    { label: 'POST /violations', sub: 'Same ingest as CCTV' },
    { label: 'Results', sub: 'DetectResponse + dashboard' },
  ]

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
        padding: '12px 14px',
        background: 'var(--bg-input)',
        borderRadius: 'var(--r)',
        border: '0.5px solid var(--border)',
        fontSize: 11,
      }}
    >
      {steps.map((step, i) => (
        <React.Fragment key={step.label}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: 'var(--text-1)' }}>{step.label}</div>
            <div style={{ color: 'var(--text-3)', marginTop: 2 }}>{step.sub}</div>
          </div>
          {i < steps.length - 1 && (
            <span style={{ color: 'var(--text-4)', padding: '0 4px' }}>→</span>
          )}
        </React.Fragment>
      ))}
    </div>
  )
}
