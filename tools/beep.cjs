// A short beep: 16-bit mono WAV, 44.1 kHz, 0.14 s, at 880 Hz.
// node tools/beep.cjs usage-bar/sounds/beep.wav
const fs = require('fs')
const path = require('path')
const out = process.argv[2]
const rate = 44100
const samples = Math.round(rate * 0.14)
const data = Buffer.alloc(samples * 2)
for (let i = 0; i < samples; i++) {
  const t = i / rate
  // Soft at both ends, so it does not click.
  const edge = Math.min(1, t * 400, (samples - i) / rate * 400)
  const value = 0.3 * Math.sin(2 * Math.PI * 880 * t) * edge
  data.writeInt16LE(Math.round(value * 32767), i * 2)
}
const head = Buffer.alloc(44)
head.write('RIFF', 0)
head.writeUInt32LE(36 + data.length, 4)
head.write('WAVEfmt ', 8)
head.writeUInt32LE(16, 16)
head.writeUInt16LE(1, 20)
head.writeUInt16LE(1, 22)
head.writeUInt32LE(rate, 24)
head.writeUInt32LE(rate * 2, 28)
head.writeUInt16LE(2, 32)
head.writeUInt16LE(16, 34)
head.write('data', 36)
head.writeUInt32LE(data.length, 40)
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, Buffer.concat([head, data]))
console.log('beep:', 44 + data.length, 'bytes')
