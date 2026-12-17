// Publish the same reviewed Markdown as static HTML and plain text.
import { marked } from 'marked'
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = resolve(root, '_site')
const origin = 'https://forgesworn.github.io/qr/'
const licence = 'LICENSE.txt'
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json')))
const pages = [
  ['docs/index.md', 'index.html', 'QR code scanner and generator for JavaScript and TypeScript', 'A 16.5 kB gzipped QR reader with zero runtime dependencies. Read 180 of 184 test photos correctly with a 96% smaller download than ZXing-WASM 3.1.9.'],
  ['README.md', 'guide.html', 'TypeScript QR code API, examples and migration', 'Generate SVGs, read QR codes from images, scan in a worker and migrate from jsQR or qrcode. Includes Node.js and browser examples.'],
  ['docs/BROWSER.md', 'browser.html', 'Generate and read QR codes in a browser with TypeScript', 'Install @forgesworn/qr to generate QR codes and read images or camera frames locally. Try the browser demo and follow the jsQR migration recipe.'],
  ['docs/KOTLIN.md', 'kotlin.html', 'Generate and read QR codes from luminance in Kotlin/JVM', 'Use io.github.forgesworn:qr to generate QR codes and decode a padded camera luminance plane. Includes a runnable JVM 17 example.'],
  ['docs/EMBEDDED.md', 'embedded.html', 'Generate QR codes on ESP32 with allocation-free Rust', 'Use forgesworn-qr-embedded to encode QR codes in no_std with 543 bytes of caller-owned buffers. Includes a runnable Rust example.'],
  ['rust/README.md', 'rust.html', 'QR code generation and scanning in native Rust', 'Use forgesworn-qr to encode text or bytes, read QR codes from greyscale or RGBA pixels, and track EAN and UPC barcodes.'],
  ['docs/CHOOSING.md', 'choosing.html', 'ForgeSworn QR vs jsQR, ZXing-WASM and Paul Miller’s qr', 'Compare exact reads on 184 photos, wrong results, download sizes and camera frame timings. Choose a QR library and reproduce the measurements.'],
  ['SPEC.md', 'spec.html', 'QR encoder and decoder specification'],
  ['PERFORMANCE.md', 'performance.html', 'QR scanner accuracy and encoder benchmarks', 'Inspect labelled QR photos, distorted images, false positives, bundle sizes, latency and encoder comparisons on Apple M4 Max.'],
  ['CHANGELOG.md', 'changelog.html', 'QR release notes'],
  ['SECURITY.md', 'security.html', 'QR security reporting and boundaries'],
  ['docs/DISTRIBUTION.md', 'distribution.html', 'QR downloads and distribution'],
]
const read = name => readFileSync(resolve(root, name), 'utf8')
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const sourceBase = 'https://github.com/forgesworn/qr/blob/main/'
const markdownName = target => target.replace(/\.html$/, '.md')
const plainText = ['docs/index.md', 'README.md', 'docs/BROWSER.md', 'docs/CHOOSING.md', 'docs/KOTLIN.md', 'docs/EMBEDDED.md', 'rust/README.md', 'docs/DISTRIBUTION.md', 'SPEC.md', 'SECURITY.md']

function localPage(source, path) {
  const local = relative(root, resolve(root, dirname(source), path)).replaceAll('\\', '/')
  return pages.find(([name]) => name === local)?.[1] ?? local
}

// Standalone recipes keep working when a tool reads them outside the repository.
function markdownFor(source) {
  return read(source).trim().replace(/<!-- (demo controls|scanner) -->\n?/g, '').replace(/\]\(([^\s)]+)\)/g, (match, href) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return match
    const [path, hash] = href.split('#')
    const local = path ? localPage(source, path) : pages.find(([name]) => name === source)[1]
    const page = pages.some(([, target]) => target === local)
    const url = new URL(local === 'index.html' ? '' : local, page || ['llms.txt', 'llms-full.txt'].includes(local) ? origin : sourceBase)
    if (hash) url.hash = hash
    return `](${url.href})`
  }) + '\n'
}
const full = `# @forgesworn/qr ${pkg.version}\n\nCanonical documentation: ${origin}\nGenerated from the versioned repository documents.\n\n` +
  plainText.map(name => `<!-- Source: ${name} -->\n\n${markdownFor(name)}`).join('\n\n---\n\n')
if (process.argv.includes('--check')) {
  assert.equal(read('llms-full.txt'), full, 'llms-full.txt is stale: run npm run build:docs')
} else writeFileSync(resolve(root, 'llms-full.txt'), full)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const links = []
const embeddedVersion = read('rust/embedded/Cargo.toml').match(/^version = "([^"]+)"/m)[1]
const reports = {
  'qr-0.3.18-m4.json': 'benchmarks/2026-12-13-m4',
  'qr-0.3.21-browser.json': 'benchmarks/2026-12-17-browser',
}
const npm = 'https://www.npmjs.com/package/@forgesworn/qr'
const projects = {
  'embedded.html': ['forgesworn-qr-embedded', embeddedVersion, 'Rust', ['no_std'], ['https://crates.io/crates/forgesworn-qr-embedded']],
  'rust.html': ['forgesworn-qr', pkg.version, 'Rust', ['Native Rust'], ['https://crates.io/crates/forgesworn-qr']],
  'kotlin.html': ['io.github.forgesworn:qr', pkg.version, 'Kotlin', ['JVM 17+'], ['https://central.sonatype.com/artifact/io.github.forgesworn/qr']],
}
const javascript = [pkg.name, pkg.version, 'TypeScript', ['Browsers', 'Web Workers', 'Node.js 22.13+', 'Deno'], [npm, 'https://jsr.io/@forgesworn/qr']]

const slugsByPage = new Map()
for (const [source, target, title, summary] of pages) {
  const slugs = new Set()
  slugsByPage.set(target, slugs)
  const renderer = new marked.Renderer()
  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens)
    const base = text.replace(/<[^>]*>/g, '').toLowerCase().replace(/&amp;/g, '').replace(/[^\p{L}\p{N}_\-\s]/gu, '').replace(/\s/g, '-')
    let slug = base, i = 1
    while (slugs.has(slug)) slug = `${base}-${i++}`
    slugs.add(slug)
    return `<h${depth} id="${esc(slug)}">${text}</h${depth}>\n`
  }
  renderer.link = function ({ href, title, tokens }) {
    let link = href
    if (href.startsWith('#')) links.push([target, href.slice(1)])
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('//')) {
      const [path, hash] = href.split('#')
      const local = localPage(source, path)
      const page = pages.some(([, file]) => file === local)
      if (page && hash) links.push([local, hash])
      link = (page || ['llms.txt', 'llms-full.txt'].includes(local) ? local : sourceBase + local) + (hash ? `#${hash}` : '')
    }
    assert(!/^(javascript|data|vbscript):/i.test(link), 'Unsafe documentation link')
    return `<a href="${esc(link)}"${title ? ` title="${esc(title)}"` : ''}>${this.parser.parseInline(tokens)}</a>`
  }
  const home = target === 'index.html'
  // Draw the relative downloads from the same numbers visitors and text clients read.
  if (home) renderer.table = function (table) {
    if (table.header[1]?.text === 'Gzip bytes') {
      const sizes = table.rows.map(row => Number(row[1].text.replaceAll(',', '')))
      assert(sizes.every(size => Number.isSafeInteger(size) && size > 0))
      const largest = Math.max(...sizes)
      table.rows.forEach((row, i) => row[1].tokens.push({
        type: 'html', text: `<span aria-hidden="true" class="download-bar" style="--width:${100 * sizes[i] / largest}%"></span>`,
      }))
    }
    return marked.Renderer.prototype.table.call(this, table)
  }
  const markdown = read(source)
  const render = text => marked.parse(text, { renderer })
  let body
  if (home) {
    const [intro, rest] = markdown.split('<!-- scanner -->')
    assert(rest, 'Homepage is missing the sample placement')
    body = `<section class="hero"><div>${render(intro)}</div>${read('docs/scan-sample.html')}</section>${render(rest)}`
  } else body = render(markdown)
  writeFileSync(resolve(out, markdownName(target)), markdownFor(source))
  if (target === 'browser.html') {
    const marker = '<!-- demo controls -->'
    assert(body.includes(marker), 'Browser recipe is missing the demo placement')
    body = body.replace(marker, read('docs/browser-demo.html'))
  }
  const canonical = origin + (target === 'index.html' ? '' : target)
  const description = summary ?? (source === 'docs/index.md' ? pkg.description : `${title}. Documentation for @forgesworn/qr ${pkg.version}.`)
  const [name, version, language, runtimePlatform, sameAs] = projects[target] ?? javascript
  const projectUrl = projects[target] ? canonical : origin
  const schema = {
    '@context': 'https://schema.org', '@type': home ? 'WebPage' : 'TechArticle',
    name: title, description, url: canonical, inLanguage: 'en-GB',
    author: { '@type': 'Organization', name: 'ForgeSworn', url: 'https://github.com/forgesworn' },
    about: {
      '@type': 'SoftwareSourceCode', '@id': projectUrl + '#software', name, version,
      codeRepository: 'https://github.com/forgesworn/qr', license: origin + licence,
      url: projectUrl, programmingLanguage: language, runtimePlatform, sameAs,
    },
  }
  const label = projects[target] ? `${name} ${version}` : `QR ${version}`
  const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | ForgeSworn QR</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}"><link rel="alternate" type="text/markdown" href="${markdownName(target)}" title="This page as Markdown">
<link rel="alternate" type="text/plain" href="llms.txt" title="QR guide for AI tools"><link rel="license" href="${licence}"><link rel="stylesheet" href="style.css"><link rel="icon" href="icon.svg" type="image/svg+xml">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${canonical}">
<meta property="og:site_name" content="ForgeSworn QR"><meta property="og:image" content="${origin}share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="ForgeSworn QR for TypeScript, WebAssembly, Kotlin and Rust. Scan the QR code for documentation.">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${origin}share.png"><link rel="sitemap" type="application/xml" href="sitemap.xml"><link rel="alternate" type="text/plain" href="llms-full.txt" title="Complete plain-text documentation">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script></head>
<body${home ? ' class="home"' : ''}><a class="skip" href="#content">Skip to content</a><header><a class="brand" href="./"><img src="icon.svg" alt="" width="32" height="32">ForgeSworn <strong>QR</strong></a><nav aria-label="Main"><a href="guide.html">Guide</a><a href="browser.html#try-it">Demo</a><a href="choosing.html">Compare</a><a href="performance.html">Benchmarks</a><a href="https://github.com/forgesworn/qr">GitHub</a></nav></header>
<main id="content"><p class="eyebrow">${esc(label)} · MIT${target === 'kotlin.html' ? ' · JVM 17+' : ' · No runtime dependencies'}</p>${body}</main>
<footer><p>ForgeSworn QR · <a href="distribution.html">Downloads</a> · <a href="security.html">Security</a> · <a href="${licence}">MIT licence</a> · <a href="${markdownName(target)}">Markdown</a> · <a href="llms.txt">llms.txt</a> · <a href="https://github.com/forgesworn/qr/blob/main/${source}">Page source</a></p><p>Static documentation. No analytics, cookies or third-party scripts.</p></footer></body></html>`
  writeFileSync(resolve(out, target), html)
}
for (const [, href] of read('llms.txt').matchAll(/\]\(([^\s)]+)\)/g)) {
  assert(href.startsWith('https://'), `Expected an absolute HTTPS link in llms.txt: ${href}`)
  if (!href.startsWith(origin)) continue
  const [path, hash] = href.slice(origin.length).split('#')
  if (path === 'llms-full.txt' || Object.hasOwn(reports, path)) continue
  const target = (path || 'index.html').replace(/\.md$/, '.html')
  assert(slugsByPage.has(target), `Broken llms.txt reference: ${href}`)
  if (hash) links.push([target, hash])
}
for (const [page, slug] of links) assert(slugsByPage.get(page)?.has(slug), `Broken documentation anchor: ${page}#${slug}`)
for (const name of ['llms.txt', 'llms-full.txt']) writeFileSync(resolve(out, name), read(name))
copyFileSync(resolve(root, 'docs/share.png'), resolve(out, 'share.png'))
for (const [file, folder] of Object.entries(reports)) copyFileSync(resolve(root, folder, file), resolve(out, file))
copyFileSync(resolve(root, 'LICENSE'), resolve(out, licence))
writeFileSync(resolve(out, 'style.css'), read('docs/style.css'))
for (const script of ['browser-demo.js', 'scan-sample.js']) copyFileSync(resolve(root, 'docs', script), resolve(out, script))
copyFileSync(resolve(root, 'vectors/conformance/contrast-thresholds-dark.png'), resolve(out, 'faint-qr.png'))
execFileSync(process.execPath, [
  resolve(root, 'node_modules/typescript/bin/tsc'),
  '-p', resolve(root, 'tsconfig.json'),
  '--outDir', resolve(out, 'qr-module'),
  '--declaration', 'false',
], { stdio: 'inherit' })
writeFileSync(resolve(out, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#135a48"/><path fill="#fff" d="M6 6h8v8H6zm12 0h8v8h-8zM6 18h8v8H6zm12 0h4v4h-4zm4 4h4v4h-4z"/></svg>')
writeFileSync(resolve(out, '.nojekyll'), '')
writeFileSync(resolve(out, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + pages.map(([, target]) => `<url><loc>${origin}${target === 'index.html' ? '' : target}</loc></url>`).join('') + '</urlset>\n')
console.log(`Built ${pages.length} static pages; documentation anchors and plain-text freshness checked`)
