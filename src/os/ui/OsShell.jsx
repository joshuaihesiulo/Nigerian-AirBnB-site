import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { db, auth } from '../firebase/client'
import { SessionProvider, useSession } from '../state/SessionContext'
import { startSyncWatch, resetSyncSession } from '../state/useSyncStatus'
import { useNavCounts } from '../state/useNavCounts'
import { useHeartbeat } from '../state/useHeartbeat'
import { useOfflineMetrics } from '../state/metricsActions'
import { isManagerRole } from '../domain/roles'
import { SyncBar } from './SyncBar'
import { PersistNotice } from './PersistNotice'
import { PracticeBanner } from './PracticeBanner'
import { SignIn } from './SignIn'
import { PinSwitcher } from './PinSwitcher'
import { RevokedScreen } from './RevokedScreen'
import { t } from '../i18n/t'
import OsOpeningScreen from '../../components/OsOpening.jsx'

const navLink = ({ isActive }) =>
  `flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium ${
    isActive ? 'bg-gray-900 text-white' : 'text-gray-800 hover:bg-gray-100'
  }`

function Gate() {
  const session = useSession()
  const { status, staff, hotelId, realHotelId = hotelId, practice = false } = session

  // One sync session per enrolled device and hotel. Locking and unlocking keep it;
  // sign-out, revoke or a hotel change clear the listeners and the last sync time.
  const deviceReady = (status === 'locked' || status === 'ready') && !!hotelId
  useEffect(() => {
    if (!deviceReady) return undefined
    startSyncWatch(db)
    return () => resetSyncSession()
  }, [deviceReady, hotelId])

  // Tell the hotel this device is alive (owner's Hotel Now shows how long ago).
  // Never from the practice sandbox: a practice id has no device doc to update.
  useHeartbeat(realHotelId, status === 'ready' && !practice)
  // Counts spells offline for the pilot numbers (per device, never per person).
  useOfflineMetrics(realHotelId, auth.currentUser?.uid, status === 'ready' && !practice)

  // Hooks first: the counts only listen once a staff member is signed in.
  const counts = useNavCounts(status === 'ready' && staff ? hotelId : null)

  if (status === 'loading') {
    return <OsOpeningScreen label={t('session.loading')} />
  }
  if (status === 'signedOut') return <SignIn />
  if (status === 'revoked') return <RevokedScreen />
  if (status !== 'ready' || !staff) return <PinSwitcher />

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white print:hidden">
        <SyncBar />
        <PersistNotice />
        <PracticeBanner />
        <nav aria-label={t('nav.label')} className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <NavLink to="board" className={navLink}>
            {t('nav.board')}
          </NavLink>
          {isManagerRole(staff.role) && (
            <NavLink to="now" className={navLink}>
              {t('nav.now')}
            </NavLink>
          )}
          <NavLink to="today" className={navLink}>
            {t('nav.today')}
          </NavLink>
          <NavLink to="reserve" className={navLink}>
            {t('nav.reserve')}
          </NavLink>
          <NavLink to="payments" className={navLink}>
            {counts.unverified > 0 ? t('nav.paymentsCount', { count: counts.unverified }) : t('nav.payments')}
          </NavLink>
          <NavLink to="search" className={navLink}>
            {t('nav.search')}
          </NavLink>
          {counts.conflicts > 0 && (
            <NavLink to="conflicts" className={navLink}>
              {t('nav.conflictsCount', { count: counts.conflicts })}
            </NavLink>
          )}
          {isManagerRole(staff.role) && (
            <NavLink to="setup" className={navLink}>
              {t('nav.setup')}
            </NavLink>
          )}
          {isManagerRole(staff.role) && (
            <NavLink to="settings" className={navLink}>
              {t('nav.settings')}
            </NavLink>
          )}
          <NavLink to="more" className={navLink}>
            {t('nav.more')}
          </NavLink>
          <span className="ml-auto truncate px-2 text-sm text-gray-600">{t('nav.signedInAs', { name: staff.name })}</span>
          <button
            type="button"
            onClick={session.lock}
            className="min-h-[44px] rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-900 hover:bg-gray-50"
          >
            {t('session.lock')}
          </button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl">
        <Outlet />
      </main>
    </div>
  )
}

/** The OS layout: session gate first, then sync bar, nav and the child route. */
export function OsShell() {
  return (
    <SessionProvider>
      <Gate />
    </SessionProvider>
  )
}
