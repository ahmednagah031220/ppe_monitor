import { useState, useEffect } from 'react'

export type Breakpoint = 'mobile' | 'tablet' | 'desktop'

export function useWindowWidth() {
  const [width, setWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  )
  useEffect(() => {
    const handler = () => setWidth(window.innerWidth)
    window.addEventListener('resize', handler)
    return () => window.removeEventListener('resize', handler)
  }, [])
  return width
}

export function useBreakpoint(): Breakpoint {
  const w = useWindowWidth()
  if (w < 640) return 'mobile'
  if (w < 1024) return 'tablet'
  return 'desktop'
}

// Responsive grid helper
export function cols(desktop: string, tablet: string, mobile: string, bp: Breakpoint) {
  if (bp === 'mobile') return mobile
  if (bp === 'tablet') return tablet
  return desktop
}

// Responsive padding helper
export function pad(bp: Breakpoint, large = '24px 28px', small = '16px 16px') {
  return bp === 'mobile' ? small : large
}
