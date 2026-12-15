import { useSession } from '../state/SessionContext'
import { t } from '../i18n/t'

/** Shown on every OS screen while practising. Text, not colour alone. */
export function PracticeBanner() {
  const { practice, endPractice } = useSession()
  if (!practice) return null
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 border-b border-gray-900 bg-gray-100 px-3 py-2 text-sm text-gray-900">
      <strong>{t('practice.label')}</strong>
      <span>{t('practice.text')}</span>
      <button
        type="button"
        onClick={endPractice}
        className="ml-auto min-h-[44px] rounded-lg border border-gray-900 bg-white px-3 font-medium hover:bg-gray-50"
      >
        {t('practice.exit')}
      </button>
    </div>
  )
}
