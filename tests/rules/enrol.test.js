// @vitest-environment node
/* global process */
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { initializeApp, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'

process.env.GCLOUD_PROJECT = 'demo-solace'
if (!getApps().length) initializeApp({ projectId: 'demo-solace' })

const run = (script, args) =>
  execFileSync('node', [script, ...args], { env: process.env, encoding: 'utf8' })

describe('enrol-device', () => {
  it('creates the auth user and writes the devices doc with the given role', async () => {
    const out = run('scripts/enrol-device.mjs', [
      '--hotel', 'enrol-h1', '--email', 'desk@example.com', '--role', 'reception', '--emulator',
    ])
    expect(out).toMatch(/Temporary password: \S+/)
    const user = await getAuth().getUserByEmail('desk@example.com')
    const snap = await getFirestore().doc(`hotels/enrol-h1/devices/${user.uid}`).get()
    expect(snap.exists).toBe(true)
    expect(snap.data().role).toBe('reception')
    expect(snap.data().enrolledAt).toBeTruthy()
    expect(snap.data().uid).toBe(user.uid)
  })

  it('is idempotent for an existing email', async () => {
    run('scripts/enrol-device.mjs', ['--hotel', 'enrol-h1', '--email', 'desk@example.com', '--role', 'manager', '--emulator'])
    const user = await getAuth().getUserByEmail('desk@example.com')
    const snap = await getFirestore().doc(`hotels/enrol-h1/devices/${user.uid}`).get()
    expect(snap.data().role).toBe('manager')
  })
})

describe('device prefix', () => {
  const enrol = (email, extra = []) =>
    execFileSync('node', ['scripts/enrol-device.mjs', '--hotel', 'enrol-pfx', '--email', email, '--role', 'reception', '--emulator', ...extra], {
      env: process.env, encoding: 'utf8', stdio: 'pipe',
    })

  it('stores an explicit --prefix and rejects a duplicate in the same hotel', async () => {
    enrol('a@example.com', ['--prefix', 'FD'])
    const user = await getAuth().getUserByEmail('a@example.com')
    const snap = await getFirestore().doc(`hotels/enrol-pfx/devices/${user.uid}`).get()
    expect(snap.data().prefix).toBe('FD')
    expect(() => enrol('b@example.com', ['--prefix', 'FD'])).toThrow()
    expect(() => enrol('c@example.com', ['--prefix', 'f'])).toThrow()
  }, 240000)

  it('keeps the existing prefix when re-enrolled without --prefix', async () => {
    enrol('keep@example.com', ['--prefix', 'KP'])
    execFileSync('node', ['scripts/enrol-device.mjs', '--hotel', 'enrol-pfx', '--email', 'keep@example.com', '--role', 'manager', '--emulator'], {
      env: process.env, encoding: 'utf8', stdio: 'pipe',
    })
    const user = await getAuth().getUserByEmail('keep@example.com')
    const snap = await getFirestore().doc(`hotels/enrol-pfx/devices/${user.uid}`).get()
    expect(snap.data().role).toBe('manager')
    expect(snap.data().prefix).toBe('KP')
  }, 240000)

  it('derives two letters from the label when no --prefix is given', async () => {
    enrol('zed@example.com')
    const user = await getAuth().getUserByEmail('zed@example.com')
    const snap = await getFirestore().doc(`hotels/enrol-pfx/devices/${user.uid}`).get()
    expect(snap.data().prefix).toBe('ZE')
  })
})

describe('seed-demo-hotel', () => {
  it('writes 12 rooms, 2 room types and 3 staff', async () => {
    run('scripts/seed-demo-hotel.mjs', ['--hotel', 'seed-h1', '--emulator'])
    const db = getFirestore()
    expect((await db.collection('hotels/seed-h1/rooms').get()).size).toBe(12)
    expect((await db.collection('hotels/seed-h1/roomTypes').get()).size).toBe(2)
    expect((await db.collection('hotels/seed-h1/staff').get()).size).toBe(3)
    const hotel = (await db.doc('hotels/seed-h1').get()).data()
    expect(hotel.currency).toBe('NGN')
    expect(hotel.settings.checkoutWithBalance).toBe('warn')
    expect(hotel.settings.paymentAccounts.map((a) => a.id)).toEqual(['pos-1', 'bank-1'])
  })
})
