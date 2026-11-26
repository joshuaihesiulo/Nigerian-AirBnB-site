import { t } from '../i18n/t'

export function RevokedScreen() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-4 py-8" role="alert">
      <h1 className="text-2xl font-semibold text-gray-900">{t('revoked.title')}</h1>
      <p className="mt-3 text-base text-gray-700">{t('revoked.body')}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-6 min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 font-semibold text-white hover:bg-primary-600"
      >
        {t('revoked.reload')}
      </button>
    </main>
  )
}
