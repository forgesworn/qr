// Rebuild the optional native tables from the same character data as the ports.
// All entries are single BMP scalars. Zero is an invalid hanzi cell.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const fixture = JSON.parse(readFileSync(new URL('../test/charsets.json', import.meta.url)))
const write = process.argv[2] === '--write'
assert(write || process.argv[2] === '--check')
function table(name, text, length) {
  assert.equal([...text].length, length)
  assert.equal(text.length, length)
  const bytes = Buffer.from(text, 'utf16le')
  const file = new URL('../rust/src/symbol/' + name + '.bin', import.meta.url)
  if (write) writeFileSync(file, bytes)
  else assert(readFileSync(file).equals(bytes), 'Stale native table ' + name)
}
table('hanzi', fixture.hanzi, 8192)
// A Shift_JIS byte run can also use the extension rows beyond QR kanji
// mode. Rows F0-F9 are contiguous private-use characters, handled by formula.
const sjis = new TextDecoder('shift_jis', { ignoreBOM: true })
let pairs = ''
for (let high = 0x81; high <= 0xfc; high++) {
  if ((high > 0x9f && high < 0xe0) || (high >= 0xf0 && high <= 0xf9)) continue
  for (let low = 0x40; low <= 0xff; low++) {
    const s = sjis.decode(Uint8Array.of(high, low))
    pairs += s.length === 1 ? s : '\ufffd'
  }
}
assert.equal(pairs.slice(0, 8192), fixture.kanji)
table('sjis', pairs, 50 * 192)
const single = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 21, 22, 24]
table('single', single.map(n => fixture.single[n].slice(128)).join(''), single.length * 128)
