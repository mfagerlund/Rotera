import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// js-aruco2 is CommonJS that publishes through top-level `this` (`this.AR = AR`,
// `var CV = this.CV || require(...)`). Vite's dev bundler maps `this` to
// module.exports, but the production CommonJS transform does not, so AR came out
// undefined in the build. Rewrite those top-level uses to `exports`.
function arucoExports(): Plugin {
  return {
    name: 'js-aruco2-exports',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').includes('/node_modules/js-aruco2/')) return null
      return code.replace(/^(var [A-Z]+ = )this\./gm, '$1exports.').replace(/^this\.([A-Z]+ = )/gm, 'exports.$1')
    },
  }
}

export default defineConfig({
  plugins: [arucoExports(), react()],
  server: {
    port: 5173,
    strictPort: true,
  },
})
