// Generates the placeholder Hotel OS app icons (pilot only): a white "S" on the
// site's primary-500 colour. Dependency-free: writes PNGs with node:zlib.
// Usage: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BG = [0xff, 0x38, 0x5c] // --color-primary-500 (#ff385c) in src/index.css
const FG = [0xff, 0xff, 0xff]
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(size, rgbAt) {
  const raw = Buffer.alloc(size * (size * 3 + 1))
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1)
    raw[row] = 0 // filter: none
    for (let x = 0; x < size; x++) raw.set(rgbAt(x, y), row + 1 + x * 3)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // colour type: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const DEG = Math.PI / 180
const inArc = (deg, from, to) => deg >= from && deg <= to

/**
 * An "S" built from two ring arcs in unit space (0..1), y pointing down.
 * `height` is the mark's total height as a fraction of the icon.
 */
function sMark(height) {
  const w = height * 0.17 // stroke width
  const r = (height - w) / 4 // ring radius (centre line)
  const cx = 0.5
  const up = { x: cx, y: 0.5 - r }
  const lo = { x: cx, y: 0.5 + r }
  const caps = [
    { x: up.x + r * Math.cos(-30 * DEG), y: up.y + r * Math.sin(-30 * DEG) },
    { x: lo.x + r * Math.cos(150 * DEG), y: lo.y + r * Math.sin(150 * DEG) },
  ]
  const onRing = (c, px, py) => Math.abs(Math.hypot(px - c.x, py - c.y) - r) <= w / 2
  const angle = (c, px, py) => Math.atan2(py - c.y, px - c.x) / DEG
  return (px, py) => {
    if (onRing(up, px, py)) {
      const a = angle(up, px, py)
      if (inArc(a, 90, 180) || inArc(a, -180, -30)) return true
    }
    if (onRing(lo, px, py) && inArc(angle(lo, px, py), -90, 150)) return true
    return caps.some((p) => Math.hypot(px - p.x, py - p.y) <= w / 2)
  }
}

function drawIcon(size, markHeight) {
  const inside = sMark(markHeight)
  const SS = 4 // 4x4 supersampling for smooth edges
  return png(size, (x, y) => {
    let hits = 0
    for (let j = 0; j < SS; j++)
      for (let i = 0; i < SS; i++) if (inside((x + (i + 0.5) / SS) / size, (y + (j + 0.5) / SS) / size)) hits++
    const k = hits / (SS * SS)
    return BG.map((b, n) => Math.round(b + (FG[n] - b) * k))
  })
}

mkdirSync(OUT, { recursive: true })
const icons = [
  ['icon-192.png', 192, 0.62],
  ['icon-512.png', 512, 0.62],
  // Maskable: the mark stays well inside the central 80% safe zone.
  ['maskable-512.png', 512, 0.46],
]
for (const [name, size, h] of icons) {
  writeFileSync(join(OUT, name), drawIcon(size, h))
  console.log(`wrote public/icons/${name}`)
}
