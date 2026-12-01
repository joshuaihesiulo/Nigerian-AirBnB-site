#!/usr/bin/env node
// Usage: node scripts/seed-demo-hotel.mjs --hotel <id> [--emulator]
import { randomBytes } from 'node:crypto'
import { getFirestore } from 'firebase-admin/firestore'
import { parseArgs, initAdmin } from './_admin.mjs'
import { hashPin } from '../src/os/domain/pin.js'
import { DEFAULT_SETTINGS } from '../src/os/domain/settings.js'

const args = parseArgs(process.argv.slice(2))
if (!args.hotel) {
  console.error('Usage: seed-demo-hotel.mjs --hotel <id> [--emulator]')
  process.exit(1)
}

initAdmin(!!args.emulator)
const db = getFirestore()
const base = `hotels/${args.hotel}`

await db.doc(base).set({
  name: 'Demo Hotel',
  currency: 'NGN',
  checkIn: '14:00',
  checkOut: '12:00',
  settings: {
    ...DEFAULT_SETTINGS,
    paymentAccounts: [
      { id: 'pos-1', label: 'Moniepoint POS', kind: 'pos' },
      { id: 'bank-1', label: 'GTBank transfer', kind: 'bank' },
    ],
  },
})

const types = [
  { id: 'standard', name: 'Standard', rateKobo: 25000 * 100, capacity: 2 },
  { id: 'deluxe', name: 'Deluxe', rateKobo: 40000 * 100, capacity: 3 },
]
for (const { id, ...t } of types) await db.doc(`${base}/roomTypes/${id}`).set(t)

for (let i = 1; i <= 12; i++) {
  const floor = i <= 6 ? 1 : 2
  const number = String(floor * 100 + (i <= 6 ? i : i - 6))
  await db.doc(`${base}/rooms/${number}`).set({
    number,
    floor,
    typeId: i % 3 === 0 ? 'deluxe' : 'standard',
    status: 'vacant_clean',
    updatedAt: new Date(),
    updatedBy: 'seed',
  })
}

const staff = [
  { id: 'owner', name: 'Demo Owner', role: 'owner', pin: '1111' },
  { id: 'manager', name: 'Demo Manager', role: 'manager', pin: '2222' },
  { id: 'reception', name: 'Demo Receptionist', role: 'reception', pin: '3333' },
]
for (const { id, pin, ...s } of staff) {
  const salt = randomBytes(8).toString('hex')
  await db.doc(`${base}/staff/${id}`).set({ ...s, salt, pinHash: await hashPin(pin, salt) })
  console.log(`Demo PIN for ${s.name} (${s.role}): ${pin}`)
}

console.log(`Seeded hotel ${args.hotel}: 2 room types, 12 rooms, 3 staff.`)
