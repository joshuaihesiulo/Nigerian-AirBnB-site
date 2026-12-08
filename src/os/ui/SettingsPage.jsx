import { useState } from 'react'
import { useSession } from '../state/SessionContext'
import { auth } from '../firebase/client'
import { useHotel } from '../state/useHotel'
import { saveSettings } from '../state/settingsActions'
import { koboToNairaText, parseNairaInput } from '../domain/money'
import { t } from '../i18n/t'

const field =
  'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200 disabled:bg-gray-100'
const labelClass = 'mb-1 block text-sm font-medium text-gray-800'
const smallButton =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50'

// Name and phone identify the guest; they stay on the form and stay required.
const LOCKED_FIELDS = ['name', 'phone']
const OWNER_DEVICES = ['owner', 'founder']
const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

function SettingsForm({ hotelId, settings, canEdit, staffId }) {
  const [fields, setFields] = useState(settings.registrationFields)
  const [accounts, setAccounts] = useState(settings.paymentAccounts ?? [])
  const [roomReady, setRoomReady] = useState(settings.roomReadyAfterVerified !== false)
  const [checkInBalance, setCheckInBalance] = useState(settings.allowCheckInWithBalance !== false)
  const [checkoutBlock, setCheckoutBlock] = useState(settings.checkoutWithBalance === 'block')
  const [threshold, setThreshold] = useState(koboToNairaText(settings.discountPinThresholdKobo ?? 0))
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  const patch = (list, setList, i, change) => setList(list.map((x, j) => (j === i ? { ...x, ...change } : x)))

  function save(e) {
    e.preventDefault()
    setNotice(null)
    if (fields.some((f) => !f.label.trim())) return setError(t('settings.err.fieldLabel'))
    if (accounts.some((a) => !a.label.trim())) return setError(t('settings.err.accountLabel'))
    const parsed = parseNairaInput(threshold)
    if (!parsed.ok || parsed.kobo < 0) return setError(t('settings.err.threshold'))
    setError(null)
    const { committed } = saveSettings(hotelId, {
      ...settings,
      registrationFields: fields.map((f) => ({ ...f, label: f.label.trim() })),
      paymentAccounts: accounts.map((a) => ({ ...a, label: a.label.trim() })),
      roomReadyAfterVerified: roomReady,
      allowCheckInWithBalance: checkInBalance,
      checkoutWithBalance: checkoutBlock ? 'block' : 'warn',
      discountPinThresholdKobo: parsed.kobo,
    }, { staffId, deviceId: auth.currentUser?.uid }, settings)
    setNotice(t('settings.queued'))
    committed.then(
      () => setNotice(t('settings.saved')),
      () => {
        setNotice(null)
        setError(t('settings.saveFailed'))
      },
    )
  }

  const check = (id, text, on, set) => (
    <label key={id} className="flex min-h-[44px] items-center gap-3 text-base text-gray-900">
      <input
        type="checkbox"
        checked={on}
        disabled={!canEdit}
        onChange={(e) => set(e.target.checked)}
        className="h-5 w-5 shrink-0 text-primary-500 focus:ring-2 focus:ring-primary-200"
      />
      <span>{text}</span>
    </label>
  )

  return (
    <form onSubmit={save} noValidate className="mt-4 grid gap-6">
      <fieldset className="grid gap-3">
        <legend className="text-lg font-semibold text-gray-900">{t('settings.fields')}</legend>
        {fields.map((f, i) => {
          const locked = LOCKED_FIELDS.includes(f.key)
          return (
            <div key={f.key} className="grid gap-2 rounded-xl border border-gray-200 p-3">
              <label htmlFor={`field-label-${i}`} className={labelClass}>
                {t('settings.field.label')}
              </label>
              <input
                id={`field-label-${i}`}
                value={f.label}
                disabled={!canEdit}
                onChange={(e) => patch(fields, setFields, i, { label: e.target.value })}
                className={field}
              />
              {check(`req-${f.key}`, t('settings.field.required'), f.required || locked, (v) => patch(fields, setFields, i, { required: v }))}
              {canEdit && !locked && (
                <button
                  type="button"
                  aria-label={t('settings.field.remove', { label: f.label })}
                  onClick={() => setFields(fields.filter((_, j) => j !== i))}
                  className={smallButton}
                >
                  {t('settings.field.remove', { label: f.label })}
                </button>
              )}
            </div>
          )
        })}
        {canEdit && (
          <button
            type="button"
            onClick={() => setFields([...fields, { key: newId('field'), label: '', required: false }])}
            className={smallButton}
          >
            {t('settings.field.add')}
          </button>
        )}
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="text-lg font-semibold text-gray-900">{t('settings.accounts')}</legend>
        {accounts.map((a, i) => (
          <div key={a.id} className="grid gap-2 rounded-xl border border-gray-200 p-3">
            <label htmlFor={`account-label-${i}`} className={labelClass}>
              {t('settings.account.label')}
            </label>
            <input
              id={`account-label-${i}`}
              value={a.label}
              disabled={!canEdit}
              onChange={(e) => patch(accounts, setAccounts, i, { label: e.target.value })}
              className={field}
            />
            <label htmlFor={`account-kind-${i}`} className={labelClass}>
              {t('settings.account.kind')}
            </label>
            <select
              id={`account-kind-${i}`}
              value={a.kind}
              disabled={!canEdit}
              onChange={(e) => patch(accounts, setAccounts, i, { kind: e.target.value })}
              className={field}
            >
              <option value="bank">{t('settings.account.kind.bank')}</option>
              <option value="pos">{t('settings.account.kind.pos')}</option>
            </select>
            {canEdit && (
              <button
                type="button"
                onClick={() => setAccounts(accounts.filter((_, j) => j !== i))}
                className={smallButton}
              >
                {t('settings.account.remove', { label: a.label || t('settings.account.label') })}
              </button>
            )}
          </div>
        ))}
        {canEdit && (
          <button
            type="button"
            onClick={() => setAccounts([...accounts, { id: newId('acc'), label: '', kind: 'bank' }])}
            className={smallButton}
          >
            {t('settings.account.add')}
          </button>
        )}
      </fieldset>

      <fieldset className="grid gap-1">
        <legend className="text-lg font-semibold text-gray-900">{t('settings.rules')}</legend>
        {check('roomReady', t('settings.rule.roomReady'), roomReady, setRoomReady)}
        {check('checkInBalance', t('settings.rule.checkInBalance'), checkInBalance, setCheckInBalance)}
        {check('checkoutBlock', t('settings.rule.checkoutBlock'), checkoutBlock, setCheckoutBlock)}
        <div className="mt-2">
          <label htmlFor="settings-threshold" className={labelClass}>
            {t('settings.threshold')}
          </label>
          <input
            id="settings-threshold"
            inputMode="decimal"
            autoComplete="off"
            value={threshold}
            disabled={!canEdit}
            onChange={(e) => setThreshold(e.target.value)}
            className={field}
          />
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900">
          {notice}
        </p>
      )}
      {canEdit && (
        <button
          type="submit"
          className="min-h-[44px] rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600"
        >
          {t('settings.save')}
        </button>
      )}
    </form>
  )
}

export function SettingsPage() {
  const { hotelId, deviceRole, staff } = useSession()
  const { settings, loading } = useHotel(hotelId)
  const canEdit = OWNER_DEVICES.includes(deviceRole)

  return (
    <section className="px-4 py-4" aria-labelledby="settings-title">
      <h1 id="settings-title" className="text-2xl font-semibold text-gray-900">
        {t('settings.title')}
      </h1>
      {!canEdit && <p className="mt-2 text-sm text-gray-800">{t('settings.readOnly')}</p>}
      {loading ? <p className="mt-4 text-sm text-gray-700">{t('board.loading')}</p> : <SettingsForm hotelId={hotelId} settings={settings} canEdit={canEdit} staffId={staff?.id} />}
    </section>
  )
}
