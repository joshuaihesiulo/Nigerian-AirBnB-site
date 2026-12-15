#!/usr/bin/env node
// One command to try Hotel OS locally: `npm run demo`.
// Starts the Firebase emulators, seeds a demo hotel, enrols a demo front-desk device and
// starts the site with that device pre-filled on the sign-in screen. Ctrl+C stops everything.
// Emulators only: nothing here ever touches a real Firebase project.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'

const HOTEL = 'demo'
const EMAIL = 'front@demo.test'
const PASSWORD = 'demo-front-desk-1'
const PORT = 5173
const isWin = process.platform === 'win32'

function ensureJava() {
  if (spawnSync('java', ['-version'], { shell: true, stdio: 'ignore' }).status === 0) return true
  // A new shell may not have Java on PATH even when it is installed (winget Temurin).
  const roots = [process.env['ProgramFiles'] && join(process.env['ProgramFiles'], 'Eclipse Adoptium'), '/usr/lib/jvm'].filter(Boolean)
  for (const root of roots) {
    if (!existsSync(root)) continue
    const jdk = readdirSync(root).find((d) => /jdk-?21|java-21/i.test(d))
    if (!jdk) continue
    process.env.JAVA_HOME = join(root, jdk)
    process.env.PATH = `${join(root, jdk, 'bin')}${isWin ? ';' : ':'}${process.env.PATH}`
    return true
  }
  return false
}

function waitForPort(port, label, timeoutMs = 120000) {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(port, '127.0.0.1')
      socket.once('connect', () => {
        socket.destroy()
        resolve()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - started > timeoutMs) reject(new Error(`${label} did not start within ${timeoutMs / 1000}s`))
        else setTimeout(attempt, 1000)
      })
    }
    attempt()
  })
}

const children = []
function stopAll() {
  for (const c of children) {
    if (c.killed || c.exitCode !== null) continue
    if (isWin) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else c.kill('SIGTERM')
  }
}
process.on('SIGINT', () => {
  stopAll()
  process.exit(0)
})
process.on('exit', stopAll)

function run(cmd, args, env = {}) {
  return spawnSync(cmd, args, { stdio: 'inherit', shell: isWin, env: { ...process.env, ...env } })
}

async function main() {
  if (!ensureJava()) {
    console.error('Java 21 is needed for the Firebase emulators and was not found.')
    console.error('Install it once with:  winget install EclipseAdoptium.Temurin.21.JDK   then run npm run demo again.')
    process.exit(1)
  }

  console.log('Starting the Firebase emulators (first start can take a minute)...')
  const emu = spawn('npx', ['firebase', 'emulators:start', '--only', 'auth,firestore', '--project', 'demo-solace'], {
    stdio: 'ignore',
    shell: isWin,
  })
  children.push(emu)
  emu.on('exit', (code) => {
    if (code) console.error(`The emulators stopped (exit ${code}).`)
  })
  await Promise.all([waitForPort(8080, 'Firestore emulator'), waitForPort(9099, 'Auth emulator')])

  console.log('Seeding the demo hotel...')
  const emuEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }
  if (run('node', ['scripts/seed-demo-hotel.mjs', '--hotel', HOTEL, '--emulator'], emuEnv).status !== 0) process.exit(1)
  if (
    run(
      'node',
      ['scripts/enrol-device.mjs', '--hotel', HOTEL, '--email', EMAIL, '--role', 'owner', '--prefix', 'FD', '--password', PASSWORD, '--emulator'],
      emuEnv,
    ).status !== 0
  )
    process.exit(1)

  console.log('\n==================================================')
  console.log(' Hotel OS demo is ready:  http://localhost:' + PORT + '/host')
  console.log(' The device login is pre-filled. Staff PINs:')
  console.log('   Demo Owner         1111')
  console.log('   Demo Manager       2222')
  console.log('   Demo Receptionist  3333')
  console.log(' After you enter a PIN, wait about 10 seconds.')
  console.log(' Data resets every time you restart. Press Ctrl+C to stop.')
  console.log('==================================================\n')

  const vite = spawn('npx', ['vite', '--port', String(PORT), '--open', '/host'], {
    stdio: 'inherit',
    shell: isWin,
    env: { ...process.env, VITE_USE_EMULATOR: 'true', VITE_DEMO_EMAIL: EMAIL, VITE_DEMO_PASSWORD: PASSWORD },
  })
  children.push(vite)
  vite.on('exit', () => process.exit(0))
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
