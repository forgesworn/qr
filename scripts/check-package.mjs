// Exercise the published shape in an isolated consumer, without a Rust toolchain.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'qr-package-'))
try {
  const packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', scratch], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }))
  const archive = join(scratch, packed[0].filename)
  for (const path of ['dist/camera.js', 'dist/camera.d.ts', 'dist/qr.wasm', 'dist/video.wasm', 'dist/video.js', 'dist/video.d.ts', 'dist/video-manifest.json', 'dist/compact.js', 'dist/compact.d.ts', 'dist/index.d.ts', 'dist/wasm.d.ts',
    'LICENSE', 'README.md', 'SPEC.md', 'llms.txt', 'llms-full.txt',
    'docs/BROWSER.md', 'docs/KOTLIN.md', 'docs/EMBEDDED.md', 'docs/CHOOSING.md',
    'SECURITY.md', 'THIRD_PARTY_NOTICES.md', 'licenses/RUST-MIT.txt',
    'licenses/COMPILER-BUILTINS.txt', 'licenses/UNICODE-3.0.txt']) {
    assert(packed[0].files.some(f => f.path === path), `Missing package file: ${path}`)
  }
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', archive], { cwd: scratch, stdio: 'inherit' })
  // Exercise the copyable example from each discovery surface in the installed package.
  const example = path => readFileSync(join(root, path), 'utf8').match(/```js\n([\s\S]*?)\n```/)?.[1]
  const snippet = example('README.md')
  assert(snippet)
  for (const path of ['llms.txt', 'docs/index.md']) assert.equal(example(path), snippet)
  writeFileSync(join(scratch, 'example.mjs'), snippet)
  assert.equal(execFileSync(process.execPath, ['example.mjs'], { cwd: scratch, encoding: 'utf8' }).trim(), 'TICKET-0427')
  writeFileSync(join(scratch, 'check.mjs'), `
    import { strict as assert } from 'node:assert';
    import { readFile } from 'node:fs/promises';
    import { encode, decodeCompact, decodeModules, createDecoder, QrCapacityError } from '@forgesworn/qr';
    import { start } from '@forgesworn/qr/camera';
    assert.equal(typeof start, 'function');
    import { loadWasm, wasmUrl } from '@forgesworn/qr/wasm';
    import { loadVideoReader, videoUrl } from '@forgesworn/qr/video';
    assert.equal(import.meta.resolve('@forgesworn/qr/video.wasm'), videoUrl);
    const video = await loadVideoReader(await readFile(new URL(videoUrl)));
    const bytes = await readFile(new URL(wasmUrl));
    assert.equal(import.meta.resolve('@forgesworn/qr/qr.wasm'), wasmUrl);
    const wasm = await loadWasm(bytes);
    try {
      const qr = wasm.encode('https://example.com/package');
      const width = (qr.size + 8) * 4;
      const data = new Uint8Array(width * width).fill(255);
      for (let i = 0; i < data.length; i++) {
        const x = Math.floor(i % width / 4) - 4, y = Math.floor(i / width / 4) - 4;
        if (x >= 0 && x < qr.size && y >= 0 && y < qr.size && qr.modules[y * qr.size + x]) data[i] = 0;
      }
      assert.equal(video.decode({ data, width, height: width })?.text, 'https://example.com/package');
      video.reset();
      assert.equal(decodeCompact({ data, width, height: width })?.text, 'https://example.com/package');
      assert.deepEqual(qr, encode('https://example.com/package'));
      const found = wasm.decodeModules(qr.modules, qr.size);
      assert.deepEqual(found, decodeModules(qr.modules, qr.size));
      assert.throws(() => wasm.encode(new Uint8Array(3000)), QrCapacityError);
      const session = wasm.createDecoder();
      session.reset();
      wasm.dispose();
      assert.throws(() => session.reset(), /disposed/);
      assert.equal(found.text, 'https://example.com/package');
      createDecoder().reset();
    } finally { wasm.dispose(); }
    console.log('Packed main entry, WASM asset, full results and disposal passed');
  `)
  execFileSync(process.execPath, ['check.mjs'], { cwd: scratch, stdio: 'inherit' })
  assert(readFileSync(join(scratch, 'node_modules/@forgesworn/qr/dist/video.wasm')).equals(readFileSync(new URL('../wasm/video.wasm', import.meta.url))))
  assert(readFileSync(join(scratch, 'node_modules/@forgesworn/qr/dist/qr.wasm')).equals(readFileSync(new URL('../wasm/qr.wasm', import.meta.url))))
} finally { rmSync(scratch, { recursive: true, force: true }) }
