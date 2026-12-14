import { useMemo, useRef, useState } from 'react'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useStaff } from '../state/useStaff'
import { addStaff, resetStaffPin, setStaffActive } from '../state/staffActions'
import { isManagerRole } from '../domain/roles'
import { STAFF_ROLES, hasDuplicateName, isActive, validatePin } from '../domain/staffRules'
import { t } from '../i18n/t'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'
const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 text-base font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50'
const primary =
  'min-h-[44px] rounded-lg bg-primary-500 px-4 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'
const OWNER_DEVICES = ['owner', 'founder']
// UI rule: only an owner or founder may create, reset or deactivate an owner (see staffActions).
const OWNER_LEVEL = ['owner', 'founder']

function Alert({ children }) {
  return (
    <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
      {children}
    </p>
  )
}

/** Owner and manager screen: add staff with PINs, reset a PIN, deactivate. Owner and founder devices only (rules). */
export function StaffPage() {
  const { hotelId, deviceRole, staff: me, practice } = useSession()
  const allowedStaff = isManagerRole(me?.role)
  const ownerDevice = OWNER_DEVICES.includes(deviceRole)
  const open = allowedStaff && ownerDevice && !practice
  const ownerLevel = OWNER_LEVEL.includes(me?.role)
  const { staff } = useStaff(open ? hotelId : null)

  const [name, setName] = useState('')
  const [role, setRole] = useState('reception')
  const [pin, setPin] = useState('')
  const [error, setError] = useState(null)
  const [note, setNote] = useState(null)
  const [resetFor, setResetFor] = useState(null)
  const [resetPin, setResetPin] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

  const ctx = useMemo(
    () => ({ staffId: me?.id, role: me?.role, deviceId: auth.currentUser?.uid, staffList: staff }),
    [me, staff],
  )

  const heading = (
    <h1 id="staff-title" className="text-2xl font-semibold text-gray-900">{t('staff.title')}</h1>
  )
  if (practice) {
    return (
      <section className="space-y-3 px-4 py-4" aria-labelledby="staff-title">
        {heading}
        <p className="text-sm text-gray-700">{t('staff.practiceBlocked')}</p>
      </section>
    )
  }
  if (!allowedStaff) {
    return (
      <section className="space-y-3 px-4 py-4" aria-labelledby="staff-title">
        {heading}
        <p className="text-sm text-gray-700">{t('staff.notAllowed')}</p>
      </section>
    )
  }
  if (!ownerDevice) {
    return (
      <section className="space-y-3 px-4 py-4" aria-labelledby="staff-title">
        {heading}
        <p className="text-sm text-gray-700">{t('staff.useOwnerDevice')}</p>
      </section>
    )
  }

  // One write at a time: a second tap while one is being prepared is ignored.
  async function run(action, onQueued) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const res = await action()
      onQueued?.()
      setNote(t('sync.savedOnPhone'))
      res.committed.then(
        () => setNote(t('staff.saved')),
        () => {
          setNote(null)
          setError(t('staff.err.save'))
        },
      )
    } catch (e) {
      setNote(null)
      const key = `staff.err.${e?.code}`
      setError(e?.code && t(key) !== key ? t(key) : t('staff.err.save'))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function submitAdd(e) {
    e.preventDefault()
    const v = validatePin(pin)
    if (!v.ok) {
      setError(t(v.reasonKey))
      return
    }
    run(() => addStaff(hotelId, { name, role, pin }, ctx), () => {
      setName('')
      setPin('')
    })
  }

  function submitReset(e, person) {
    e.preventDefault()
    const v = validatePin(resetPin)
    if (!v.ok) {
      setError(t(v.reasonKey))
      return
    }
    run(() => resetStaffPin(hotelId, person.id, resetPin, ctx), () => {
      setResetFor(null)
      setResetPin('')
    })
  }

  const roleChoices = STAFF_ROLES.filter((r) => r !== 'owner' || ownerLevel)
  const duplicate = name.trim() !== '' && hasDuplicateName(staff, name)

  return (
    <section className="space-y-4 px-4 py-4" aria-labelledby="staff-title">
      {heading}
      <p className="text-sm text-gray-700">{t('staff.intro')}</p>
      {error && <Alert>{error}</Alert>}
      <p aria-live="polite" className="min-h-[1.25rem] text-sm text-gray-700">{note}</p>

      {!ownerLevel && <p className="text-sm text-gray-800">{t('staff.ownerOnlyNote')}</p>}

      <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
        {staff.map((s) => {
          const locked = s.role === 'owner' && !ownerLevel
          return (
          <li key={s.id} className="space-y-2 px-4 py-3">
            <p className="text-base font-medium text-gray-900">{s.name}</p>
            <p className="text-sm text-gray-700">
              {t(`staff.role.${s.role}`)} {'·'} {isActive(s) ? t('staff.active') : t('staff.inactive')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn}
                disabled={locked}
                aria-label={t('staff.resetPinFor', { name: s.name })}
                onClick={() => {
                  setResetFor(resetFor === s.id ? null : s.id)
                  setResetPin('')
                  setError(null)
                }}
              >
                {t('staff.resetPin')}
              </button>
              <button
                type="button"
                className={btn}
                disabled={busy || locked || (isActive(s) && s.id === me?.id)}
                aria-label={t(isActive(s) ? 'staff.deactivateFor' : 'staff.reactivateFor', { name: s.name })}
                onClick={() => run(() => setStaffActive(hotelId, s.id, !isActive(s), ctx))}
              >
                {t(isActive(s) ? 'staff.deactivate' : 'staff.reactivate')}
              </button>
            </div>
            {resetFor === s.id && (
              <form onSubmit={(e) => submitReset(e, s)} noValidate className="space-y-2">
                <label htmlFor={`reset-${s.id}`} className={label}>{t('staff.newPinFor', { name: s.name })}</label>
                <input
                  id={`reset-${s.id}`}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={resetPin}
                  onChange={(e) => setResetPin(e.target.value)}
                  className={field}
                />
                <button type="submit" className={primary} disabled={busy}>{t('staff.saveNewPin')}</button>
              </form>
            )}
          </li>
          )
        })}
      </ul>

      <form onSubmit={submitAdd} noValidate className="space-y-3 rounded-xl border border-gray-200 p-4">
        <h2 className="text-lg font-semibold text-gray-900">{t('staff.addTitle')}</h2>
        <div>
          <label htmlFor="staff-name" className={label}>{t('staff.name')}</label>
          <input id="staff-name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
          {duplicate && <p className="mt-1 text-sm text-gray-800">{t('staff.dupName', { name: name.trim() })}</p>}
        </div>
        <div>
          <label htmlFor="staff-role" className={label}>{t('staff.roleLabel')}</label>
          <select id="staff-role" value={role} onChange={(e) => setRole(e.target.value)} className={field}>
            {roleChoices.map((r) => (
              <option key={r} value={r}>{t(`staff.role.${r}`)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="staff-pin" className={label}>{t('staff.pin')}</label>
          <input
            id="staff-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className={field}
          />
          <p className="mt-1 text-sm text-gray-700">{t('staff.pinHelp')}</p>
        </div>
        <button type="submit" className={primary} disabled={busy}>{t('staff.add')}</button>
      </form>
    </section>
  )
}
