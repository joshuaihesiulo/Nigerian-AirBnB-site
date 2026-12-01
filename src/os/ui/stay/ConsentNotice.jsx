import { useId } from 'react'
import { t } from '../../i18n/t'

/** Version of the consent notice text. Bump it when `consent.notice` changes meaning. */
export const CONSENT_VERSION = 1

export function ConsentNotice({ checked, onChange }) {
  const noticeId = useId()
  return (
    <div className="rounded-lg border border-gray-300 bg-gray-50 p-3">
      <p id={noticeId} className="text-sm text-gray-800">
        {t('consent.notice')}
      </p>
      <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-3 text-base font-medium text-gray-900">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={noticeId}
          className="h-6 w-6 shrink-0 rounded border-gray-400 text-primary-500 focus:ring-2 focus:ring-primary-200"
        />
        <span>{t('consent.agree')}</span>
      </label>
    </div>
  )
}
