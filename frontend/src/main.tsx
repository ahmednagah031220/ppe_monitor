import { createRoot } from 'react-dom/client'
import App from './App'
import { logDevEnvHintsOnce } from './config/runtimeEnv'
import { ThemeProvider } from './lib/theme'
import { AuthProvider } from './lib/auth'
import { ToastProvider } from './components/ui'
import './styles/globals.css'

logDevEnvHintsOnce()

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <AuthProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </AuthProvider>
  </ThemeProvider>
)
