import { useState } from 'react'
import { useSession } from '../state/SessionContext'
import { t } from '../i18n/t'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'

export function SignIn() {
  const { signIn } = useSession()
  // `npm run demo` passes a demo device login; it is only ever read against the emulators.
  const demo = import.meta.env.VITE_USE_EMULATOR === 'true'
  const [email, setEmail] = useState(demo ? import.meta.env.VITE_DEMO_EMAIL ?? '' : '')
  const [password, setPassword] = useState(demo ? import.meta.env.VITE_DEMO_PASSWORD ?? '' : '')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setFailed(false)
    const res = await signIn(email.trim(), password)
    setBusy(false)
    if (!res.ok) setFailed(true)
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-4 py-8">
      <h1 className="text-2xl font-semibold text-gray-900">{t('signIn.title')}</h1>
      <p className="mt-2 text-sm text-gray-600">{t('signIn.intro')}</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="os-email" className="mb-1 block text-sm font-medium text-gray-800">
            {t('signIn.email')}
          </label>
          <input
            id="os-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="os-password" className="mb-1 block text-sm font-medium text-gray-800">
            {t('signIn.password')}
          </label>
          <input
            id="os-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </div>
        {failed && (
          <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {t('signIn.error')}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:opacity-60"
        >
          {busy ? t('signIn.busy') : t('signIn.submit')}
        </button>
      </form>
    </main>
  )
}
