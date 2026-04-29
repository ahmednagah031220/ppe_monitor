import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

// #region agent log
fetch('http://127.0.0.1:7684/ingest/e181a0e7-9f54-41ec-bc82-769752839243',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'298cc1'},body:JSON.stringify({sessionId:'298cc1',runId:'pre-fix',hypothesisId:'H2-H3',location:'frontend/vite.config.ts:6',message:'vite config module loaded',data:{hasNodeDirname:typeof __dirname!=='undefined'},timestamp:Date.now()})}).catch(()=>{});
// #endregion


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id) {
      if (id.startsWith('figma:asset/')) {
        // #region agent log
        fetch('http://127.0.0.1:7684/ingest/e181a0e7-9f54-41ec-bc82-769752839243',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'298cc1'},body:JSON.stringify({sessionId:'298cc1',runId:'pre-fix',hypothesisId:'H2',location:'frontend/vite.config.ts:16',message:'figma resolver hit',data:{idPrefix:id.slice(0,12),hasNodeDirname:typeof __dirname!=='undefined'},timestamp:Date.now()})}).catch(()=>{});
        // #endregion
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

export default defineConfig({
  // Listen on IPv4 + IPv6 so both http://127.0.0.1:5173 and http://localhost:5173 work
  // (default "localhost" can bind to ::1 only, which breaks 127.0.0.1).
  server: {
    host: true,
    port: 5173,
    strictPort: true,
  },
  plugins: [
    figmaAssetResolver(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
