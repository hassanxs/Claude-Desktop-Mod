// A quiet two-note chime: 16-bit mono WAV, 44.1 kHz, 0.7 s.
const fs = require('fs')
const path = require('path')
const out = process.argv[2]
const rate = 44100
const samples = Math.round(rate * 0.7)
const data = Buffer.alloc(samples * 2)
for (let i = 0; i < samples; i++) {
  const t = i / rate
  const note = (freq, start) => {
    const at = t - start
    return at < 0 ? 0 : Math.sin(2 * Math.PI * freq * at) * Math.exp(-6 * at) * Math.min(1, at * 200)
  }
  const value = 0.25 * (note(659.25, 0) + note(880, 0.18))
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), i * 2)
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
console.log('chime:', 44 + data.length, 'bytes')
