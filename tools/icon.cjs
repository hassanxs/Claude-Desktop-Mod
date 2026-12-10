// The mod's icon: a 512 px violet square with three usage bars, as a PNG.
// node tools/icon.cjs usage-bar/.claude-plugin/icon.png
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const SIZE = 512
const out = process.argv[2]
const pixels = Buffer.alloc(SIZE * SIZE * 4)

const hex = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
// How much of a pixel a rounded rectangle covers, for soft edges.
const cover = (x, y, left, top, width, height, radius) => {
  const cx = Math.min(Math.max(x, left + radius), left + width - radius)
  const cy = Math.min(Math.max(y, top + radius), top + height - radius)
  const distance = Math.hypot(x - cx, y - cy)
  return Math.max(0, Math.min(1, radius - distance + 0.5))
}
const paint = (shape, color, alpha = 1) => {
  const [r, g, b] = hex(color)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const a = shape(x + 0.5, y + 0.5) * alpha
      if (a <= 0) continue
      const i = (y * SIZE + x) * 4
      const under = pixels[i + 3] / 255
      const total = a + under * (1 - a)
      for (const [k, v] of [[0, r], [1, g], [2, b]]) {
        pixels[i + k] = Math.round((v * a + pixels[i + k] * under * (1 - a)) / total)
      }
      pixels[i + 3] = Math.round(total * 255)
    }
  }
}

// The square, then a track and a fill for each bar.
paint((x, y) => cover(x, y, 0, 0, SIZE, SIZE, 112), '#6d3fe0')
const bars = [
  { top: 136, fill: 0.42, color: '#3fb55a' },
  { top: 232, fill: 0.62, color: '#f2c12e' },
  { top: 328, fill: 0.86, color: '#ef5350' },
]
for (const { top, fill, color } of bars) {
  paint((x, y) => cover(x, y, 96, top, 320, 48, 24), '#ffffff', 0.28)
  paint((x, y) => cover(x, y, 96, top, 320 * fill, 48, 24), color)
}

// PNG: signature, header, one deflated image, end.
const table = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = data => {
  let c = 0xffffffff
  for (const byte of data) c = table[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4)
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, sum])
}
const header = Buffer.alloc(13)
header.writeUInt32BE(SIZE, 0)
header.writeUInt32BE(SIZE, 4)
header[8] = 8
header[9] = 6
const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let y = 0; y < SIZE; y++) {
  pixels.copy(rows, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, png)
console.log('icon:', SIZE, 'x', SIZE, png.length, 'bytes')
