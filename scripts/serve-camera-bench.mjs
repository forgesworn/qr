// node scripts/serve-camera-bench.mjs [bind-address] [Safari device name|chrome]
// Serve only the benchmark and built package under a disposable URL.
import { createServer } from 'node:http'
import { randomUUID, createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const host = process.argv[2] || '127.0.0.1'
const device = process.argv[3]
const smoke = process.argv[4]
let requests = 0
const prefix = '/' + randomUUID() + '/'
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const server = createServer((req, res) => {
  const path = req.url.slice(prefix.length)
  if (!req.url.startsWith(prefix)) return res.writeHead(404).end()
  res.setHeader('Cache-Control', 'no-store')
  if (path === 'result' && req.method === 'POST') {
    let body = ''
    req.on('data', data => { body += data; if (body.length > 16384) req.destroy() })
    req.on('end', () => {
      res.end('ok')
      const result = JSON.parse(body)
      if (smoke && (requests !== 1 || result.backend !== smoke || !result.exact)) process.exitCode = 1
      console.log(JSON.stringify({ version: JSON.parse(readFileSync('package.json')).version,
        wasmSha256: digest('dist/qr.wasm'), cameraSha256: digest('dist/camera.js'),
        scriptSha256: digest('scripts/camera-bench.mjs'), ...result }, null, 2))
      if (result.error) process.exitCode = 1
      server.close()
    })
  } else if (!path) {
    res.setHeader('Content-Type', 'text/html')
    if (smoke) {
      res.setHeader('Content-Security-Policy', "default-src 'self'; worker-src blob:; script-src 'self'" +
        (smoke === 'wasm' ? " 'wasm-unsafe-eval'" : ''))
      res.end('<!doctype html><body data-backend="' + smoke + '"><script type="module" src="scripts/camera-smoke.mjs"></script>')
      return
    }
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><pre>Starting QR benchmark</pre><script type="module" src="scripts/camera-bench.mjs"></script>')
  } else if (/^dist\/[a-z-]+\.(js|wasm)$/.test(path) || /^scripts\/camera-(bench|smoke)\.mjs$/.test(path)) {
    if (path === 'dist/qr.wasm') requests++
    res.setHeader('Content-Type', path.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
    try { res.end(readFileSync(path)) } catch { res.writeHead(404).end() }
  } else res.writeHead(404).end()
})
let chrome, profile
try {
  await new Promise(resolve => server.listen(0, host, resolve))
  const url = 'http://' + host + ':' + server.address().port + prefix
  console.error(url)
  const finished = new Promise(resolve => server.once('close', resolve))
  if (device === 'chrome') {
    profile = mkdtempSync(join(tmpdir(), 'qr-camera-'))
    chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ['--headless','--no-first-run','--disable-background-networking','--user-data-dir=' + profile, url], { stdio: 'ignore' })
  } else if (device) {
    execFileSync('xcrun', ['devicectl', 'device', 'process', 'launch', '--device', device,
      '--payload-url', url, 'com.apple.mobilesafari'], { stdio: ['ignore', 2, 2] })
  }
  const timeout = setTimeout(() => { process.exitCode = 1; server.close() }, 90000)
  await finished
  clearTimeout(timeout)
} finally {
  server.close()
  if (chrome && chrome.exitCode === null) {
    const closed = new Promise(resolve => chrome.once('exit', resolve))
    chrome.kill()
    await closed
  }
  // Chrome children can still be writing the profile just after it exits.
  if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
