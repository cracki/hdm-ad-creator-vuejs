import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const pkg = JSON.parse(readFileSync('package.json', 'utf-8'))
const version = pkg.version
function localCommit(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}
const gitSha = (value?: string) => /^[a-f0-9]{7,40}$/i.test(value?.trim() ?? '') ? value!.trim() : ''
const commitHash = gitSha(process.env.SOURCE_COMMIT) || localCommit() || gitSha(process.env.VITE_GIT_COMMIT) || 'unknown'
const builtAt = new Date().toISOString()

/**
 * Emits `/version.json` next to the bundle so a release can be verified from
 * outside (qa-remediation/verify_release.mjs) without reading the footer.
 */
function buildInfoPlugin(): Plugin {
  return {
    name: 'hdm-build-info',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version, commit: commitHash, builtAt }),
      })
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commitHash),
    __BUILD_INFO__: JSON.stringify({ commit: commitHash, builtAt }),
  },
  plugins: [
    vue(),
    tailwindcss(),
    buildInfoPlugin(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    modulePreload: {
      // Let the browser request the entry's imports normally on a cold
      // connection. Keep route-level preloads for navigations inside the app.
      resolveDependencies: (_filename, dependencies, { hostType }) =>
        hostType === 'html' ? [] : dependencies,
    },
    target: 'esnext',
    sourcemap: true,
  },
})
