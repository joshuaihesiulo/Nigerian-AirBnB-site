import { useState } from 'react'
import { useSession } from '../state/SessionContext'
import { readAllForExport, downloadZip } from '../state/exportActions'
import { exportFiles } from '../domain/exportData'
import { isManagerRole } from '../domain/roles'
import { lagosToday } from '../domain/dates'
import { t } from '../i18n/t'

const FILES = ['README.txt', 'rooms.csv', 'guests.csv', 'bookings.csv', 'folio_lines.csv', 'payments.csv', 'audit.csv', 'guest_register.html']

export function ExportPage() {
  const { hotelId, staff } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  if (!isManagerRole(staff?.role)) {
    return <p className="px-4 py-4 text-base text-gray-800">{t('managersOnly')}</p>
  }

  async function run() {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      const data = await readAllForExport(hotelId)
      const files = exportFiles({ ...data, exportedAt: Date.now() })
      downloadZip(files, `hotel-export-${hotelId}-${lagosToday()}.zip`)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="px-4 py-4" aria-labelledby="export-title">
      <h1 id="export-title" className="text-2xl font-semibold text-gray-900">{t('export.title')}</h1>
      <p className="mt-1 text-base text-gray-800">{t('export.intro')}</p>
      <h2 className="mt-4 text-lg font-semibold text-gray-900">{t('export.contents')}</h2>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-base text-gray-900">
        {FILES.map((f) => <li key={f}>{t(`export.file.${f}`)}</li>)}
      </ul>
      <p className="mt-3 text-sm text-gray-800">{t('export.offline')}</p>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{t('export.err')}</p>}
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="mt-4 min-h-[44px] rounded-lg bg-gray-900 px-4 text-base font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? t('export.busy') : t('export.button')}
      </button>
    </section>
  )
}
