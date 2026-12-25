import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

/**
 * Builds the look test into one HTML file with everything inside it, so it can
 * be opened from a single link and loads nothing from anywhere else.
 */
function oneFile(): Plugin {
  return {
    name: 'dive-one-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') return
      let html = String(page.source)
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk') {
          const code = item.code.replaceAll('</script', '<\\/script')
          html = html.replace(/<script type="module"[^>]*><\/script>/, '')
          html = html.replace('</body>', () => `<script type="module">\n${code}\n</script>\n  </body>`)
          delete bundle[name]
        } else if (name.endsWith('.css')) {
          html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>\n${String(item.source)}\n</style>`)
          delete bundle[name]
        }
      }
      page.source = html
    },
  }
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [oneFile()],
  build: {
    outDir: fileURLToPath(new URL('../../../dist/dive-demo', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    modulePreload: false,
  },
})
