import { useMemo } from 'react'
import { useSession } from '../state/SessionContext'
import { useMetrics } from '../state/metricsActions'
import { usePaperChecks } from '../state/useChecklist'
import { metricsSummary, staysEntered } from '../domain/metrics'
import { addDays, lagosToday } from '../domain/dates'
import { t } from '../i18n/t'

/** Pilot numbers for the whole hotel over the last 14 days. No names, no ranking. */
export function PilotPage() {
  const { hotelId } = useSession()
  const fromDay = useMemo(() => addDays(lagosToday(), -14), [])
  const { docs, loading, error } = useMetrics(hotelId, fromDay)
  const summary = useMemo(() => metricsSummary(docs), [docs])
  const papers = usePaperChecks(hotelId)
  const stays = useMemo(() => staysEntered(papers.paperChecks, fromDay), [papers.paperChecks, fromDay])

  return (
    <section className="px-4 py-4" aria-labelledby="pilot-title">
      <h1 id="pilot-title" className="text-2xl font-semibold text-gray-900">{t('pilot.title')}</h1>
      <p className="mt-1 text-base text-gray-800">{t('pilot.whole')}</p>
      <p className="text-sm text-gray-700">{t('pilot.window')}</p>

      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{t('pilot.error')}</p>}
      {loading && !error && <p className="mt-4 text-base text-gray-800">{t('pilot.loading')}</p>}
      {!loading && !error && summary.days === 0 && <p className="mt-4 text-base text-gray-800">{t('pilot.empty')}</p>}
      {!loading && !error && summary.days > 0 && (
        <ul className="mt-4 space-y-2 text-base text-gray-900">
          <li>{t('pilot.checkIns', { count: summary.checkIns })}</li>
          <li>
            {summary.avgCheckInSeconds === null
              ? t('pilot.avgCheckInNone')
              : t('pilot.avgCheckIn', { seconds: summary.avgCheckInSeconds })}
          </li>
          <li>{t('pilot.offline', { minutes: summary.offlineMinutes, spells: summary.offlineSpells })}</li>
          <li>{t('pilot.opens', { count: summary.hotelNowOpensPerDay })}</li>
        </ul>
      )}

      {!papers.loading && (
        <p className="mt-4 text-base text-gray-900">
          {stays.percent === null
            ? t('pilot.staysNone')
            : t('pilot.stays', { percent: stays.percent, system: stays.systemGuests, paper: stays.paperGuests })}
        </p>
      )}
    </section>
  )
}
