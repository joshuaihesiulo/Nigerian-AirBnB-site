import { useState } from 'react'
import { postCharge, postDiscount, verifyPayment, reverseEntry } from '../../state/folioActions'
import { t } from '../../i18n/t'
import { ModalSheet } from '../ModalSheet'
import { ManagerPinPrompt } from './ManagerPinPrompt'
import { readAmount } from './amount'
import { useSubmit } from './useSubmit'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'
const choice = (on) =>
  `flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-base text-gray-900 ${
    on ? 'border-gray-900 bg-gray-50 font-semibold' : 'border-gray-300 bg-white'
  }`
const radioClass = 'h-5 w-5 shrink-0 text-primary-500 focus:ring-2 focus:ring-primary-200'

const ERROR_CODES = [
  'badAmount', 'labelRequired', 'reasonRequired', 'approvalRequired', 'cannotReverse', 'badResult', 'badEvidence',
]
const errorText = (err) => t(ERROR_CODES.includes(err?.code) ? `folio.error.${err.code}` : 'folio.error.generic')

/** Shared frame: title, fields, an error alert, the reason the button is disabled, submit and cancel. */
export function SheetForm({ id, title, subtitle, onSubmit, onClose, returnFocus, error, blocked, busy, submitLabel, busyLabel, children }) {
  return (
    <ModalSheet labelledBy={`${id}-title`} onClose={onClose} returnFocus={returnFocus} closeOnBackdrop={false}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!blocked) onSubmit()
        }}
        noValidate
      >
        <h2 id={`${id}-title`} className="text-xl font-semibold text-gray-900">
          {title}
        </h2>
        {subtitle && <p className="mt-1 text-sm text-gray-700">{subtitle}</p>}
        <div className="mt-4 grid gap-4">{children}</div>
        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {error}
          </p>
        )}
        <p id={`${id}-blocked`} className="mt-3 min-h-[1.25rem] text-sm text-gray-700">
          {blocked}
        </p>
        <button
          type="submit"
          disabled={Boolean(blocked) || busy}
          aria-describedby={blocked ? `${id}-blocked` : undefined}
          className="mt-1 min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400"
        >
          {busy ? busyLabel : submitLabel}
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

function AmountField({ id, value, onChange, problem }) {
  return (
    <div>
      <label htmlFor={id} className={label}>
        {t('pay.amount')}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(problem)}
        className={field}
      />
    </div>
  )
}

const PRESETS = ['drinks', 'laundry', 'lateCheckout', 'damage', 'other']

export function ChargeSheet({ ctx, booking, onSaved, onClose, returnFocus }) {
  const [preset, setPreset] = useState('')
  const [custom, setCustom] = useState('')
  const [amountText, setAmountText] = useState('')
  const { busy, error, run } = useSubmit(onSaved)

  const { kobo, problem } = readAmount(amountText)
  const text = preset === 'other' ? custom.trim() : preset ? t(`folio.preset.${preset}`) : ''
  let blocked = null
  if (!preset) blocked = t('folio.block.preset')
  else if (!text) blocked = t('folio.block.label')
  else if (problem) blocked = problem

  return (
    <SheetForm
      id="charge"
      title={t('folio.charge.title', { ref: booking.ref })}
      onSubmit={() => run(() => postCharge(ctx, booking.id, { label: text, amountKobo: kobo }), errorText)}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={blocked}
      busy={busy}
      submitLabel={t('folio.charge.submit')}
      busyLabel={t('folio.busy')}
    >
      <fieldset>
        <legend className={label}>{t('folio.charge.for')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <label key={p} className={choice(preset === p)}>
              <input type="radio" name="charge-preset" checked={preset === p} onChange={() => setPreset(p)} className={radioClass} />
              <span>{t(`folio.preset.${p}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {preset === 'other' && (
        <div>
          <label htmlFor="charge-custom" className={label}>
            {t('folio.charge.custom')}
          </label>
          <input id="charge-custom" autoComplete="off" value={custom} onChange={(e) => setCustom(e.target.value)} className={field} />
        </div>
      )}
      <AmountField id="charge-amount" value={amountText} onChange={setAmountText} problem={problem} />
    </SheetForm>
  )
}

/**
 * A discount above settings.discountPinThresholdKobo needs a manager PIN first. The form
 * stays mounted while the prompt is open, so cancelling the prompt returns to what was typed.
 */
export function DiscountSheet({ ctx, booking, settings, onSaved, onClose, returnFocus }) {
  const [amountText, setAmountText] = useState('')
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useSubmit(onSaved)

  const { kobo, problem } = readAmount(amountText)
  const blocked = problem ?? (reason.trim() ? null : t('folio.block.reason'))
  const needsManager = kobo !== null && kobo > (settings.discountPinThresholdKobo ?? 0)

  const post = (approvedBy) =>
    run(() => postDiscount(ctx, booking.id, { amountKobo: kobo, reason: reason.trim(), approvedBy }), errorText)

  if (asking) {
    // Back to the form before posting, so a failed post shows its error where it can be seen.
    const approved = (managerId) => {
      setAsking(false)
      post(managerId)
    }
    return <ManagerPinPrompt onApproved={approved} onClose={() => setAsking(false)} returnFocus={returnFocus} />
  }

  return (
    <SheetForm
      id="discount"
      title={t('folio.discount.title', { ref: booking.ref })}
      onSubmit={() => (needsManager ? setAsking(true) : post(null))}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={blocked}
      busy={busy}
      submitLabel={t('folio.discount.submit')}
      busyLabel={t('folio.busy')}
    >
      <AmountField id="discount-amount" value={amountText} onChange={setAmountText} problem={problem} />
      {needsManager && <p className="text-sm font-medium text-gray-900">{t('folio.discount.needsManager')}</p>}
      <div>
        <label htmlFor="discount-reason" className={label}>
          {t('folio.reason')}
        </label>
        <input id="discount-reason" autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
      </div>
    </SheetForm>
  )
}

const EVIDENCE = ['pos_slip', 'bank_alert', 'other']
const DEFAULT_EVIDENCE = { pos: 'pos_slip', transfer: 'bank_alert' }

/** Verify or reject a reported payment. The evidence (what was checked) is always recorded. */
export function VerifySheet({ ctx, booking, payment, result, onSaved, onClose, returnFocus }) {
  const [evidence, setEvidence] = useState(DEFAULT_EVIDENCE[payment.method] ?? 'other')
  const [note, setNote] = useState('')
  const { busy, error, run } = useSubmit(onSaved)

  return (
    <SheetForm
      id="verify"
      title={t(`folio.verify.title.${result}`)}
      subtitle={t('folio.verify.about', { ref: booking.ref })}
      onSubmit={() => run(() => verifyPayment(ctx, payment.id, booking.id, { result, evidence, note: note.trim() }), errorText)}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={null}
      busy={busy}
      submitLabel={t(`folio.verify.submit.${result}`)}
      busyLabel={t('folio.busy')}
    >
      <fieldset>
        <legend className={label}>{t('folio.verify.evidence')}</legend>
        <div className="grid gap-2">
          {EVIDENCE.map((ev) => (
            <label key={ev} className={choice(evidence === ev)}>
              <input type="radio" name="verify-evidence" checked={evidence === ev} onChange={() => setEvidence(ev)} className={radioClass} />
              <span>{t(`folio.evidence.${ev}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="verify-note" className={label}>
          {t('pay.note')}
        </label>
        <input id="verify-note" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} className={field} />
      </div>
    </SheetForm>
  )
}

/** Posted money is never edited: a reversal entry points at the original, with a reason. */
export function ReverseSheet({ ctx, entry, entries, description, onSaved, onClose, returnFocus }) {
  const [reason, setReason] = useState('')
  const { busy, error, run } = useSubmit(onSaved)
  const blocked = reason.trim() ? null : t('folio.block.reason')

  return (
    <SheetForm
      id="reverse"
      title={t('folio.reverse.title', { label: description })}
      subtitle={t('folio.reverse.hint')}
      onSubmit={() => run(() => reverseEntry(ctx, entry, reason.trim(), entries), errorText)}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={blocked}
      busy={busy}
      submitLabel={t('folio.reverse.submit')}
      busyLabel={t('folio.busy')}
    >
      <div>
        <label htmlFor="reverse-reason" className={label}>
          {t('folio.reason')}
        </label>
        <input id="reverse-reason" autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
      </div>
    </SheetForm>
  )
}
