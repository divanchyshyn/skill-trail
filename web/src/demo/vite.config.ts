import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const icon = readFileSync(new URL('../../public/icon-192.png', import.meta.url), 'base64')

/**
 * Builds the demo into one HTML file with everything inside it, so it can be
 * opened from a single private link and loads nothing from anywhere else.
 */
function oneFile(): Plugin {
  return {
    name: 'one-file',
    generateBundle: {
      // Vite finishes the code in this same step, so this has to come last.
      order: 'post',
      handler(_, bundle) {
        const page = bundle['index.html']
        if (page?.type !== 'asset') return
        let html = String(page.source)
        for (const [name, item] of Object.entries(bundle)) {
          if (item.type === 'chunk') {
            const code = item.code
              .replaceAll('</script', '<\\/script')
              .replaceAll('/icon-192.png', `data:image/png;base64,${icon}`)
            html = html
              .replace(/<script type="module"[^>]*><\/script>/, '')
              .replace('</body>', () => `<script type="module">\n${code}\n</script>\n  </body>`)
            delete bundle[name]
          } else if (name.endsWith('.css')) {
            html = html.replace(
              /<link rel="stylesheet"[^>]*>/,
              () => `<style>\n${String(item.source)}\n</style>`,
            )
            delete bundle[name]
          }
        }
        page.source = html
      },
    },
  }
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), oneFile()],
  build: {
    outDir: fileURLToPath(new URL('../../dist/demo', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
