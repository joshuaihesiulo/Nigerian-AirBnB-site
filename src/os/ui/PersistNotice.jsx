import { useEffect, useState } from 'react'
import { t } from '../i18n/t'
import { requestPersist } from '../state/requestPersist'

/**
 * Asks the browser to keep this device's saved data (OFF-06). If the browser
 * refuses, shows a one-line warning; otherwise renders nothing.
 */
export function PersistNotice() {
  const [refused, setRefused] = useState(false)

  useEffect(() => {
    let live = true
    requestPersist().then((granted) => {
      if (live && granted === false) setRefused(true)
    })
    return () => {
      live = false
    }
  }, [])

  if (!refused) return null
  return (
    <p className="flex items-start gap-2 border-t border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-800">
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="mt-0.5 h-4 w-4 shrink-0 text-primary-700"
      >
        <path
          fillRule="evenodd"
          d="M8.485 2.495a1.75 1.75 0 0 1 3.03 0l6.28 10.875A1.75 1.75 0 0 1 16.28 16H3.72a1.75 1.75 0 0 1-1.515-2.63L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 7.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
          clipRule="evenodd"
        />
      </svg>
      <span className="min-w-0">
        <strong className="font-semibold">{t('persist.label')}</strong> {t('persist.refused')}
      </span>
    </p>
  )
}
