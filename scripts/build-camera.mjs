// Ship a classic worker inside the optional entry. No worker script URL,
// module-worker support or bundler-specific loader is required by the app.
import { rolldown } from 'rolldown'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const bundle = await rolldown({
  input: 'dist/camera-worker.js',
  platform: 'browser',
  plugins: [{
    name: 'camera-asset',
    // A blob URL cannot resolve a sibling. The caller passes the asset
    // resolved relative to the installed camera entry instead.
    transform(code, id) {
      if (id.endsWith('/wasm.js')) return code.replace("new URL('./qr.wasm', import.meta.url).href", "''")
    },
  }],
})
try {
  const { output } = await bundle.generate({ format: 'iife', minify: true })
  const [worker] = output
  assert.equal(output.length, 1)
  assert.equal(worker.type, 'chunk')
  assert.deepEqual([...worker.imports, ...worker.dynamicImports], [])
  assert(worker.moduleIds.every(id => !id.includes('node_modules/')), 'Unexpected worker dependency')
  const file = 'dist/camera.js'
  const entry = readFileSync(file, 'utf8')
  const slot = "'__QR_WORKER__'"
  assert.equal(entry.split(slot).length, 2)
  writeFileSync(file, entry.replace(slot, () => JSON.stringify(worker.code)))
} finally {
  await bundle.close()
}
