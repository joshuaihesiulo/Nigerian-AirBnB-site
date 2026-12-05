import { useEffect, useRef, useState } from 'react'
import { getDocs } from 'firebase/firestore'
import { staffCol } from '../../firebase/refs'
import { useSession } from '../../state/SessionContext'
import { checkStaffPin } from '../../state/pinCheck'
import { isManagerRole } from '../../domain/roles'
import { t } from '../../i18n/t'
import { ModalSheet } from '../ModalSheet'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'

/**
 * Asks a manager, owner or founder for their PIN (discount above the threshold, check-out
 * with a balance when the hotel blocks it). The PIN is checked by checkStaffPin, the same
 * code and the same device lockout counter as the staff switcher. Calls onApproved(managerId)
 * only after a correct PIN; a wrong PIN or a lockout approves nothing.
 */
export function ManagerPinPrompt({ onApproved, onClose, returnFocus, intro }) {
  const { hotelId, realHotelId } = useSession()
  // Staff live only in the real hotel, so practice mode checks real managers' PINs.
  const staffHotelId = realHotelId ?? hotelId
  const [managers, setManagers] = useState(null)
  const [managerId, setManagerId] = useState('')
  const [pin, setPin] = useState('')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  // False once the prompt is closed or unmounted: a late PIN result then approves nothing.
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  function close() {
    if (sending.current) return
    aliveRef.current = false
    onClose?.()
  }

  useEffect(() => {
    let alive = true
    getDocs(staffCol(staffHotelId))
      .then((snap) => {
        if (!alive) return
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => isManagerRole(s.role))
        setManagers(list)
        setManagerId((current) => current || list[0]?.id || '')
      })
      .catch(() => alive && setManagers([]))
    return () => {
      alive = false
    }
  }, [staffHotelId])

  async function submit(e) {
    e.preventDefault()
    // A second tap while the first PIN check runs must not count as another attempt.
    if (sending.current || !managerId || pin.length < 4) return
    sending.current = true
    setBusy(true)
    setMessage(null)
    let text
    try {
      const res = await checkStaffPin(staffHotelId, managerId, pin)
      if (!aliveRef.current) return
      if (res.ok && isManagerRole(res.staff?.role)) {
        sending.current = false
        onApproved(managerId)
        return
      }
      text = res.ok
        ? t('manager.notManager')
        : res.reason === 'locked'
          ? t('pin.locked', { seconds: Math.ceil((res.remainingMs ?? 0) / 1000) })
          : t('pin.wrong')
    } catch {
      if (!aliveRef.current) return
      text = t('pin.wrong')
    }
    sending.current = false
    setPin('')
    setMessage(text)
    setBusy(false)
  }

  return (
    <ModalSheet labelledBy="manager-title" onClose={close} returnFocus={returnFocus} closeOnBackdrop={false}>
      <form onSubmit={submit} noValidate>
        <h2 id="manager-title" className="text-xl font-semibold text-gray-900">
          {t('manager.title')}
        </h2>
        <p className="mt-1 text-sm text-gray-700">{intro ?? t('manager.intro')}</p>

        {managers === null && <p className="mt-4 text-sm text-gray-700">{t('manager.loading')}</p>}
        {managers?.length === 0 && <p className="mt-4 text-sm text-gray-900">{t('manager.none')}</p>}

        {managers?.length > 0 && (
          <div className="mt-4 grid gap-4">
            <div>
              <label htmlFor="manager-who" className={label}>
                {t('manager.who')}
              </label>
              <select id="manager-who" value={managerId} onChange={(e) => setManagerId(e.target.value)} className={field}>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {`${m.name} (${m.role})`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="manager-pin" className={label}>
                {t('manager.pin')}
              </label>
              <input
                id="manager-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                className={field}
              />
            </div>
          </div>
        )}

        {message && (
          <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {message}
          </p>
        )}

        {managers?.length > 0 && (
          <button
            type="submit"
            disabled={busy || pin.length < 4}
            className="mt-4 min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400"
          >
            {busy ? t('manager.busy') : t('manager.approve')}
          </button>
        )}
        <button
          type="button"
          onClick={close}
          disabled={busy}
          className="mt-2 min-h-[44px] w-full rounded-lg text-sm font-medium text-gray-700 underline disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('board.cancel')}
        </button>
      </form>
    </ModalSheet>
  )
}
