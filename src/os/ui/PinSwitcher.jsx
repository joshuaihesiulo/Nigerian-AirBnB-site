import { useEffect, useState } from 'react'
import { getDocs } from 'firebase/firestore'
import { staffCol } from '../firebase/refs'
import { useSession } from '../state/SessionContext'
import { t } from '../i18n/t'

const MAX_PIN = 8
const key =
  'min-h-[56px] rounded-lg border border-gray-300 bg-white text-xl font-semibold text-gray-900 hover:bg-gray-50 active:bg-gray-100'

export function PinSwitcher() {
  const { hotelId, switchStaff, signOut } = useSession()
  const [staff, setStaff] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [pin, setPin] = useState('')
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let alive = true
    getDocs(staffCol(hotelId))
      .then((snap) => {
        if (alive) setStaff(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.active !== false))
      })
      .catch(() => alive && setStaff([]))
    return () => {
      alive = false
    }
  }, [hotelId])

  async function submit() {
    const res = await switchStaff(chosen.id, pin)
    setPin('')
    if (res.ok) return
    if (res.reason === 'locked') {
      setMessage(t('pin.locked', { seconds: Math.ceil((res.remainingMs ?? 0) / 1000) }))
    } else {
      setMessage(t('pin.wrong'))
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-4 py-8">
      <h1 className="text-2xl font-semibold text-gray-900">{t('pin.title')}</h1>

      {!chosen && (
        <section className="mt-6 space-y-3" aria-label={t('pin.choose')}>
          <p className="text-sm text-gray-600">{staff === null ? t('pin.loading') : t('pin.choose')}</p>
          {staff?.length === 0 && <p className="text-sm text-gray-700">{t('pin.noStaff')}</p>}
          {staff?.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setChosen(s)
                setMessage(null)
              }}
              className="flex min-h-[56px] w-full items-center justify-between rounded-lg border border-gray-300 bg-white px-4 text-left hover:bg-gray-50"
            >
              <span className="text-base font-medium text-gray-900">{s.name}</span>
              <span className="text-sm text-gray-600">{s.role}</span>
            </button>
          ))}
        </section>
      )}

      {chosen && (
        <section className="mt-6">
          <p className="text-base font-medium text-gray-900">{t('pin.enter', { name: chosen.name })}</p>
          <p className="mt-3 min-h-[28px] text-center text-2xl tracking-widest text-gray-900" aria-live="polite">
            {'•'.repeat(pin.length)}
            <span className="sr-only">{t('pin.entered', { count: pin.length })}</span>
          </p>
          {message && (
            <p role="alert" className="mt-2 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
              {message}
            </p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                aria-label={t('pin.digit', { digit: d })}
                onClick={() => setPin((p) => (p.length < MAX_PIN ? p + d : p))}
                className={key}
              >
                {d}
              </button>
            ))}
            <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} className={`${key} text-sm`}>
              {t('pin.delete')}
            </button>
            <button
              type="button"
              aria-label={t('pin.digit', { digit: '0' })}
              onClick={() => setPin((p) => (p.length < MAX_PIN ? p + '0' : p))}
              className={key}
            >
              0
            </button>
            <button
              type="button"
              disabled={pin.length < 4}
              onClick={submit}
              className="min-h-[56px] rounded-lg bg-primary-500 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50"
            >
              {t('pin.submit')}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setChosen(null)
              setPin('')
              setMessage(null)
            }}
            className="mt-4 min-h-[44px] w-full text-sm font-medium text-gray-700 underline"
          >
            {t('pin.back')}
          </button>
        </section>
      )}

      <button
        type="button"
        onClick={signOut}
        className="mt-8 min-h-[44px] w-full text-sm text-gray-600 underline"
      >
        {t('session.signOut')}
      </button>
    </main>
  )
}
