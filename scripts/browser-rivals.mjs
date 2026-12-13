// Optional in-memory bundles for check-browser.mjs. Use the same disposable
// dependency directory as compare-readers.mjs, outside this project.
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export async function browserRivals(directory) {
  const dir = resolve(directory)
  const external = createRequire(resolve(dir, 'package.json'))
  const versions = { 'zxing-wasm': '3.1.9', jsqr: '1.4.0', qr: '0.7.2', esbuild: '0.27.0' }
  for (const [name, version] of Object.entries(versions)) {
    const pkg = JSON.parse(await readFile(resolve(dir, 'node_modules', name, 'package.json'), 'utf8'))
    assert.equal(pkg.version, version)
  }
  const binary = await readFile(external.resolve('zxing-wasm/reader/zxing_reader.wasm'))
  const { outputFiles } = await external('esbuild').build({
    stdin: {
      resolveDir: dir,
      contents: `
        import jsQR from 'jsqr'
        import miller from 'qr/decode.js'
        import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
        const wasmBinary = new Uint8Array(await (await fetch('/zxing.wasm')).arrayBuffer())
        await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true })
        const options = { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true, tryRotate: true,
          tryInvert: true, tryDownscale: true, textMode: 'Plain' }
        export const readers = {
          zxing: async f => (await readBarcodes(f, options))[0],
          jsqr: f => ({ text: jsQR(f.data, f.width, f.height, { inversionAttempts: 'attemptBoth' })?.data }),
          miller: f => {
            try { return { text: miller(f) } } catch (error) {
              if (!(error instanceof Error && /^(data|dimension|finder|format|alignment|rs|timing|version)$/.test(error.message))) throw error
            }
          },
        }
      `,
    },
    platform: 'browser', target: 'es2022', format: 'esm', bundle: true, write: false,
  })
  const bundle = outputFiles[0].contents
  const hash = data => createHash('sha256').update(data).digest('hex')
  return { binary, bundle, identity: { versions, binary: hash(binary), bundle: hash(bundle) } }
}
