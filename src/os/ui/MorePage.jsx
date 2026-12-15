import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession } from '../state/SessionContext'
import { MORE_LINKS } from './moreLinks'
import { ModalSheet } from './ModalSheet'
import { t } from '../i18n/t'

const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 text-base font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50'

export function MorePage() {
  const { staff, practice, startPractice, resetPractice } = useSession()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const openerRef = useRef(null)
  const role = staff?.role
  const links = MORE_LINKS.filter((l) => !l.roles || l.roles.includes(role))

  async function start() {
    if (busy) return
    setBusy(true)
    try {
      await startPractice()
      setConfirming(false)
      navigate('../board')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="px-4 py-4" aria-labelledby="more-title">
      <h1 id="more-title" className="text-2xl font-semibold text-gray-900">{t('more.title')}</h1>
      <ul className="mt-3 divide-y divide-gray-200 rounded-lg border border-gray-200">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={`../${l.to}`} className="flex min-h-[44px] items-center px-4 text-base font-medium text-gray-900 hover:bg-gray-50">
              {t(l.labelKey)}
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6 space-y-2">
        <p className="text-sm text-gray-800">{t('practice.startHelp')}</p>
        {practice ? (
          <button type="button" className={btn} disabled={busy} onClick={async () => { setBusy(true); try { await resetPractice() } finally { setBusy(false) } }}>
            {t('practice.reset')}
          </button>
        ) : (
          <button type="button" ref={openerRef} className={btn} onClick={() => setConfirming(true)}>
            {t('practice.start')}
          </button>
        )}
      </div>

      {confirming && (
        <ModalSheet
          labelledBy="practice-confirm-title"
          onClose={() => setConfirming(false)}
          returnFocus={() => openerRef.current?.isConnected && openerRef.current.focus()}
        >
          <div className="space-y-3 p-4">
            <h2 id="practice-confirm-title" className="text-lg font-semibold text-gray-900">{t('practice.confirmTitle')}</h2>
            <p className="text-base text-gray-800">{t('practice.confirmBody')}</p>
            <div className="flex gap-2">
              <button type="button" className={btn} disabled={busy} onClick={start}>{t('practice.confirmYes')}</button>
              <button type="button" className={btn} onClick={() => setConfirming(false)}>{t('practice.confirmNo')}</button>
            </div>
          </div>
        </ModalSheet>
      )}
    </section>
  )
}
