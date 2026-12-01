import { useId, useState } from 'react'
import { t } from '../../i18n/t'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'

// Name and phone are asked for at the top of the sheet; everything else the hotel
// configures is listed here. Collapsed by default so a busy desk can "Complete later",
// unless the hotel marked one of these fields required: then it stays open.
const ASKED_ELSEWHERE = ['name', 'phone']

export function RegistrationForm({ fields, values, onChange }) {
  const extra = fields.filter((f) => !ASKED_ELSEWHERE.includes(f.key))
  const hasRequired = extra.some((f) => f.required)
  const [expanded, setExpanded] = useState(false)
  const open = hasRequired || expanded
  const panelId = useId()
  if (extra.length === 0) return null

  return (
    <section aria-labelledby={`${panelId}-title`} className="rounded-lg border border-gray-200 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${panelId}-title`} className="text-base font-semibold text-gray-900">
          {t('reg.title')}
        </h3>
        {!hasRequired && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setExpanded(!open)}
            className="min-h-[44px] px-2 text-sm font-medium text-gray-800 underline"
          >
            {open ? t('reg.completeLater') : t('reg.fillNow')}
          </button>
        )}
      </div>
      <div id={panelId} hidden={!open} className="mt-2 grid gap-3">
        {open &&
          extra.map((f) => (
            <div key={f.key}>
              <label htmlFor={`${panelId}-${f.key}`} className="mb-1 block text-sm font-medium text-gray-800">
                {f.label}
                {f.required && <span className="font-normal text-gray-700"> {t('reg.required')}</span>}
              </label>
              <input
                id={`${panelId}-${f.key}`}
                value={values?.[f.key] ?? ''}
                onChange={(e) => onChange(f.key, e.target.value)}
                required={Boolean(f.required)}
                className={field}
              />
            </div>
          ))}
      </div>
    </section>
  )
}
