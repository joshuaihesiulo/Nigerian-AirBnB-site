#!/usr/bin/env node
// Usage: node scripts/enrol-device.mjs --hotel <id> --email <e> --role <owner|manager|reception> [--emulator]
import { randomBytes } from 'node:crypto'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { parseArgs, initAdmin } from './_admin.mjs'

const args = parseArgs(process.argv.slice(2))
const ROLES = ['owner', 'manager', 'reception']
if (!args.hotel || !args.email || !ROLES.includes(args.role)) {
  console.error('Usage: enrol-device.mjs --hotel <id> --email <e> --role <owner|manager|reception> [--prefix FD] [--emulator]')
  process.exit(1)
}

initAdmin(!!args.emulator)
const auth = getAuth()
const db = getFirestore()

let user
let tempPassword = null
try {
  user = await auth.getUserByEmail(args.email)
} catch (e) {
  if (e.code !== 'auth/user-not-found') throw e
  // --password lets the one-command demo use a known password. It is only for new users.
  tempPassword = typeof args.password === 'string' ? args.password : randomBytes(9).toString('base64url')
  user = await auth.createUser({ email: args.email, password: tempPassword })
}

const label = args.label || args.email
// Booking refs start with the device prefix: 2 to 4 upper-case letters, unique per hotel.
// Re-enrolling without --prefix keeps the device's existing prefix (its refs must not change).
const existing = await db.doc(`hotels/${args.hotel}/devices/${user.uid}`).get()
const prefix = typeof args.prefix === 'string'
  ? args.prefix
  : existing.exists && existing.data().prefix
    ? existing.data().prefix
    : label.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
if (!/^[A-Z]{2,4}$/.test(prefix)) {
  console.error(`Invalid prefix "${prefix}": use 2 to 4 upper-case letters (--prefix FD).`)
  process.exit(1)
}
const clash = await db.collection(`hotels/${args.hotel}/devices`).where('prefix', '==', prefix).get()
if (clash.docs.some((d) => d.id !== user.uid)) {
  console.error(`Prefix ${prefix} is already used by another device at hotel ${args.hotel}. Pass --prefix with different letters.`)
  process.exit(1)
}

await db.doc(`hotels/${args.hotel}/devices/${user.uid}`).set(
  { uid: user.uid, role: args.role, enrolledAt: FieldValue.serverTimestamp(), label, prefix },
  { merge: true },
)

console.log(`Enrolled ${args.email} (uid ${user.uid}) as ${args.role} at hotel ${args.hotel} (prefix ${prefix})`)
console.log(tempPassword ? `Temporary password: ${tempPassword}` : 'Existing user: password unchanged.')
