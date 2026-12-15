import { t } from '../i18n/t'

// The fee promise (promises.fee) must be confirmed with the lawyer before this page is printed:
// decision D2 (does the fee touch recorded cash and transfers) is still open.
const PROMISE_KEYS = ['promises.one', 'promises.two', 'promises.fee', 'promises.cash', 'promises.replaces', 'promises.shutdown']
const primary =
  'min-h-[44px] rounded-lg bg-gray-900 px-4 text-base font-medium text-white hover:bg-gray-800 print:hidden'

function SignLine({ label }) {
  return (
    <div className="flex-1 min-w-[10rem]">
      <div className="h-12 border-b border-gray-900" aria-hidden="true" />
      <p className="mt-1 text-sm text-gray-900">{label}</p>
    </div>
  )
}

/** The six commitments of TRU-01, printable, with signature and date lines. */
export function PromisesPage() {
  return (
    <section className="px-4 py-4" aria-labelledby="promises-title">
      <h1 id="promises-title" className="text-2xl font-semibold text-gray-900">{t('promises.title')}</h1>
      <p role="note" className="mt-3 rounded-lg border border-gray-900 bg-gray-50 px-3 py-2 text-base font-medium text-gray-900 print:hidden">
        {t('promises.draft')}
      </p>
      <p className="mt-2 text-base text-gray-800">{t('promises.intro')}</p>
      <ol className="mt-4 list-decimal space-y-3 pl-6 text-lg text-gray-900">
        {PROMISE_KEYS.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ol>
      <div className="mt-10 flex flex-wrap gap-6">
        <SignLine label={t('promises.signOwner')} />
        <SignLine label={t('promises.signFounder')} />
        <SignLine label={t('promises.date')} />
      </div>
      <button type="button" onClick={() => window.print()} className={`${primary} mt-8`}>
        {t('promises.print')}
      </button>
    </section>
  )
}
