import { useRef, useState } from 'react'
import { useSession } from '../../state/SessionContext'
import { recordPayment } from '../../state/folioActions'
import { koboToNairaText } from '../../domain/money'
import { t } from '../../i18n/t'
import { ModalSheet } from '../ModalSheet'
import { readAmount } from './amount'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'

const METHODS = ['cash', 'transfer', 'pos', 'other']
// Which settings.paymentAccounts kind belongs to which method.
const ACCOUNT_KIND = { transfer: 'bank', pos: 'pos' }
const ERROR_CODES = ['badAmount', 'badMethod', 'accountRequired']

/**
 * Record a payment on a stay. The sheet closes when recordPayment resolves (queued), never
 * on the server acknowledgement: onSaved gets { id, committed }. Once a save is accepted the
 * guard is never released, so a double-tap cannot post the payment twice.
 */
export function PaymentForm({ ctx, booking, balanceKobo, settings, onSaved, onClose, returnFocus }) {
  const { staff } = useSession()
  const [method, setMethod] = useState('cash')
  const [amountText, setAmountText] = useState(balanceKobo > 0 ? koboToNairaText(balanceKobo) : '')
  const [chosenAccount, setChosenAccount] = useState('')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const sending = useRef(false)

  const kind = ACCOUNT_KIND[method]
  const accounts = kind ? (settings.paymentAccounts ?? []).filter((a) => a.kind === kind) : []
  const accountId = chosenAccount || (accounts.length === 1 ? accounts[0].id : '')

  const { kobo, problem } = readAmount(amountText)
  let blocked = null
  if (problem) blocked = problem
  else if (kind && accounts.length === 0) blocked = t('pay.noAccount')
  else if (kind && !accountId) blocked = t('pay.block.account')

  function chooseMethod(next) {
    setMethod(next)
    setChosenAccount('')
  }

  async function submit(e) {
    e.preventDefault()
    if (blocked || sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await recordPayment(ctx, booking.id, {
        method,
        amountKobo: kobo,
        accountId: kind ? accountId : null,
        reference: kind ? reference.trim() : '',
        note: note.trim(),
      })
      onSaved(result)
    } catch (err) {
      sending.current = false
      setBusy(false)
      setError(t(ERROR_CODES.includes(err?.code) ? `pay.error.${err.code}` : 'pay.error.generic'))
    }
  }

  return (
    <ModalSheet labelledBy="pay-title" onClose={onClose} returnFocus={returnFocus} closeOnBackdrop={false}>
      <form onSubmit={submit} noValidate>
        <h2 id="pay-title" className="text-xl font-semibold text-gray-900">
          {t('pay.title', { ref: booking.ref })}
        </h2>

        <div className="mt-4 grid gap-4">
          <fieldset>
            <legend className={label}>{t('pay.method')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <label
                  key={m}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-base text-gray-900 ${
                    method === m ? 'border-gray-900 bg-gray-50 font-semibold' : 'border-gray-300 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="pay-method"
                    value={m}
                    checked={method === m}
                    onChange={() => chooseMethod(m)}
                    className="h-5 w-5 shrink-0 text-primary-500 focus:ring-2 focus:ring-primary-200"
                  />
                  <span>{t(`pay.method.${m}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="pay-amount" className={label}>
              {t('pay.amount')}
            </label>
            <input
              id="pay-amount"
              inputMode="decimal"
              autoComplete="off"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              aria-invalid={Boolean(problem)}
              aria-describedby={problem ? 'pay-blocked' : undefined}
              className={field}
            />
          </div>

          {method === 'cash' && (
            <p className="text-sm font-medium text-gray-900">{t('pay.cashBy', { name: staff?.name ?? '' })}</p>
          )}

          {kind && (
            <>
              <p className="text-sm text-gray-700">{t('pay.unverifiedHint')}</p>
              <div>
                <label htmlFor="pay-account" className={label}>
                  {t('pay.account')}
                </label>
                <select
                  id="pay-account"
                  value={accountId}
                  onChange={(e) => setChosenAccount(e.target.value)}
                  className={field}
                >
                  <option value="">{t('pay.chooseAccount')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pay-reference" className={label}>
                  {t('pay.reference')}
                </label>
                <input
                  id="pay-reference"
                  autoComplete="off"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className={field}
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="pay-note" className={label}>
              {t('pay.note')}
            </label>
            <input id="pay-note" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} className={field} />
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {error}
          </p>
        )}

        <p id="pay-blocked" className="mt-3 min-h-[1.25rem] text-sm text-gray-700">
          {blocked}
        </p>
        <button
          type="submit"
          disabled={Boolean(blocked) || busy}
          aria-describedby={blocked ? 'pay-blocked' : undefined}
          className="mt-1 min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400"
        >
          {busy ? t('pay.busy') : t('pay.submit')}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-2 min-h-[44px] w-full rounded-lg text-sm font-medium text-gray-700 underline"
        >
          {t('board.cancel')}
        </button>
      </form>
    </ModalSheet>
  )
}
