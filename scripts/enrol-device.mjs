#!/usr/bin/env node
// Usage: node scripts/enrol-device.mjs --hotel <id> --email <e> --role <owner|manager|reception> [--emulator]
import { randomBytes } from 'node:crypto'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { parseArgs, initAdmin } from './_admin.mjs'

const args = parseArgs(process.argv.slice(2))
const ROLES = ['owner', 'manager', 'reception']
if (!args.hotel || !args.email || !ROLES.includes(args.role)) {
  console.error('Usage: enrol-device.mjs --hotel <id> --email <e> --role <owner|manager|reception> [--emulator]')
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
  tempPassword = randomBytes(9).toString('base64url')
  user = await auth.createUser({ email: args.email, password: tempPassword })
}

await db.doc(`hotels/${args.hotel}/devices/${user.uid}`).set(
  { uid: user.uid, role: args.role, enrolledAt: FieldValue.serverTimestamp(), label: args.label || args.email },
  { merge: true },
)

console.log(`Enrolled ${args.email} (uid ${user.uid}) as ${args.role} at hotel ${args.hotel}`)
console.log(tempPassword ? `Temporary password: ${tempPassword}` : 'Existing user: password unchanged.')
