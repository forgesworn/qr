// Standalone pixel operations for the small video reader. Ordinary consumers
// use the verified, frozen asset. Only a rebuild needs the pinned compiler.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compiler, root, sha256 } from './wasm-source.mjs'

const asset = new URL('wasm/video.wasm', root)
const metadata = new URL('wasm/video-manifest.json', root)
const cwd = fileURLToPath(new URL('rust/', root))
const target = 'wasm32-unknown-unknown'

function manifest(bytes) {
  const module = new WebAssembly.Module(bytes)
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  const { __heap_base, plane, edges } = new WebAssembly.Instance(module).exports
  assert(__heap_base.value <= 65536, 'video reader reserves one page for the stack and static data')
  assert.equal(typeof plane, 'function')
  assert.equal(typeof edges, 'function')
  const sourceSha256 = sha256(Buffer.concat([readFileSync(import.meta.filename),
    readFileSync(new URL('rust/video.rs', root))]))
  return { abi: 1, compiler, target, sourceSha256, sha256: sha256(bytes), bytes: bytes.length }
}

export function verifyVideo() {
  const expected = JSON.parse(readFileSync(metadata, 'utf8'))
  assert.deepEqual(manifest(readFileSync(asset)), expected, 'Stale video asset, run npm run build:wasm')
  return expected
}

if (process.argv[1] === import.meta.filename) {
  const mode = process.argv[2]
  if (mode === '--copy') {
    verifyVideo()
    copyFileSync(asset, new URL('dist/video.wasm', root))
    copyFileSync(metadata, new URL('dist/video-manifest.json', root))
  } else {
    assert(['--write', '--check'].includes(mode))
    assert.equal(execFileSync('rustc', ['--version'], { cwd, encoding: 'utf8' }).trim(), compiler)
    mkdirSync(new URL('rust/target/', root), { recursive: true })
    execFileSync('rustc', ['--edition=2021', '--target', target, '--crate-type', 'cdylib',
      '-C', 'opt-level=s', '-C', 'panic=abort', '-C', 'strip=symbols', '-C', 'link-arg=-zstack-size=16384',
      '-C', 'target-feature=+bulk-memory', 'video.rs', '-o', 'target/video.wasm'], { cwd, stdio: 'inherit' })
    const bytes = readFileSync(new URL('rust/target/video.wasm', root))
    if (mode === '--write') {
      writeFileSync(asset, bytes)
      writeFileSync(metadata, JSON.stringify(manifest(bytes), null, 2) + '\n')
    } else {
      assert(bytes.equals(readFileSync(asset)), 'Video WASM differs from the distributed bytes')
      verifyVideo()
    }
    console.log('Video WASM', mode, bytes.length, sha256(bytes))
  }
}
