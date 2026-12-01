import { useCallback, useRef, useState } from 'react'
import { canReverse, folioSummary } from '../../domain/folio'
import { formatNaira } from '../../domain/money'
import { t } from '../../i18n/t'
import { PaymentForm } from './PaymentForm'
import { ChargeSheet, DiscountSheet, ReverseSheet, VerifySheet } from './FolioSheets'

const smallButton =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-50'
const mainButton =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 hover:bg-gray-50'

// Bookings that can still take money entries. Cancelled and no-show stays have no folio to settle.
const POSTABLE = ['reserved', 'in_house', 'checked_out']

function describe(line, accounts) {
  if (line.kind === 'charge') {
    return line.chargeType === 'room_night' && line.night ? `${line.label} · ${line.night}` : line.label
  }
  if (line.kind === 'discount') return line.reason ? `${t('folio.discountLine')} · ${line.reason}` : t('folio.discountLine')
  if (line.kind === 'payment') {
    const account = accounts.find((a) => a.id === line.accountId)?.label
    return [t(`pay.method.${line.method}`), account, line.reference].filter(Boolean).join(' · ')
  }
  return `${t('folio.reversalOf', { label: line.label ?? '' })}${line.reason ? ` · ${line.reason}` : ''}`
}

function Row({ line, accounts, onReverse, onVerify, onReject }) {
  const description = describe(line, accounts)
  const amount = line.kind === 'discount' ? `−${formatNaira(line.amountKobo)}` : formatNaira(line.amountKobo)
  const status = line.kind === 'payment' ? t(`folio.status.${line.status}`) : line.reversed ? t('folio.status.reversed') : null
  const strike = line.reversed ? 'line-through text-gray-600' : ''
  return (
    <li data-testid={`line-${line.id}`} className="rounded-xl border border-gray-200 bg-white p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className={`min-w-0 break-words text-base font-medium text-gray-900 ${strike}`}>{description}</span>
        <span className={`shrink-0 text-base font-semibold text-gray-900 ${strike}`}>{amount}</span>
      </div>
      {status && <p className="mt-1 text-sm font-semibold text-gray-900">{status}</p>}
      {(onReverse || (line.kind === 'payment' && line.status === 'reported')) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {line.kind === 'payment' && line.status === 'reported' && (
            <>
              <button
                type="button"
                aria-label={t('folio.verifyFor', { amount, method: t(`pay.method.${line.method}`) })}
                onClick={(e) => onVerify(line, e.currentTarget)}
                className={smallButton}
              >
                {t('folio.markVerified')}
              </button>
              <button
                type="button"
                aria-label={t('folio.rejectFor', { amount, method: t(`pay.method.${line.method}`) })}
                onClick={(e) => onReject(line, e.currentTarget)}
                className={smallButton}
              >
                {t('folio.markRejected')}
              </button>
            </>
          )}
          {onReverse && (
            <button
              type="button"
              aria-label={t('folio.reverseFor', { label: description, amount })}
              onClick={(e) => onReverse(line, e.currentTarget)}
              className={smallButton}
            >
              {t('folio.reverse')}
            </button>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * The folio of one stay: every ledger line in order, totals from folioSummary, and the
 * actions on it. Money is append-only here: nothing is edited, a mistake is reversed with
 * a reason. Each sheet closes when its action is queued; onQueued(result, what) lets the
 * page say "Saved on this phone" and later "saved".
 */
export function FolioPanel({ ctx, booking, entries, settings, loading = false, error = null, initialPay = false, onQueued }) {
  const [sheet, setSheet] = useState(initialPay ? { type: 'payment' } : null)
  const openerRef = useRef(null)

  const summary = folioSummary(entries)
  const accounts = settings.paymentAccounts ?? []
  const canPost = POSTABLE.includes(booking.status)

  const returnFocus = useCallback(() => {
    const opener = openerRef.current
    if (opener && opener.isConnected) opener.focus()
  }, [])
  const openSheet = (next, opener) => {
    openerRef.current = opener
    setSheet(next)
  }
  const close = useCallback(() => setSheet(null), [])
  const saved = (what) => (result) => {
    setSheet(null)
    onQueued?.(result, what)
  }

  const raw = (line) => entries.find((e) => e.id === line.id)
  const sheetEntry = sheet && sheet.id ? entries.find((e) => e.id === sheet.id) : null
  const balance = summary.balanceKobo

  return (
    <section aria-labelledby="folio-title" className="mt-6">
      <h2 id="folio-title" className="text-lg font-semibold text-gray-900">
        {t('folio.title')}
      </h2>

      {canPost && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={(e) => openSheet({ type: 'charge' }, e.currentTarget)} className={mainButton}>
            {t('folio.addCharge')}
          </button>
          <button type="button" onClick={(e) => openSheet({ type: 'discount' }, e.currentTarget)} className={mainButton}>
            {t('folio.discount')}
          </button>
          <button type="button" onClick={(e) => openSheet({ type: 'payment' }, e.currentTarget)} className={mainButton}>
            {t('folio.recordPayment')}
          </button>
        </div>
      )}

      {loading && <p className="mt-3 text-sm text-gray-700">{t('folio.loading')}</p>}
      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
          {t('folio.loadError')}
        </p>
      )}

      {!loading && (
        <>
          {summary.lines.length === 0 ? (
            <p className="mt-3 text-sm text-gray-700">{t('folio.empty')}</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {summary.lines.map((line) => (
                <Row
                  key={line.id}
                  line={line}
                  accounts={accounts}
                  onReverse={canReverse(line, entries) ? (l, el) => openSheet({ type: 'reverse', id: l.id }, el) : null}
                  onVerify={(l, el) => openSheet({ type: 'verify', id: l.id, result: 'verified' }, el)}
                  onReject={(l, el) => openSheet({ type: 'verify', id: l.id, result: 'rejected' }, el)}
                />
              ))}
            </ul>
          )}

          <dl className="mt-4 grid gap-1 rounded-xl border border-gray-200 bg-gray-50 p-3 text-base text-gray-900">
            <div className="flex justify-between gap-2">
              <dt>{t('folio.charges')}</dt>
              <dd>{formatNaira(summary.chargesKobo)}</dd>
            </div>
            {summary.discountsKobo > 0 && (
              <div className="flex justify-between gap-2">
                <dt>{t('folio.discounts')}</dt>
                <dd>{`−${formatNaira(summary.discountsKobo)}`}</dd>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <dt>{t('folio.paidVerified')}</dt>
              <dd>{formatNaira(summary.verifiedKobo)}</dd>
            </div>
            {summary.reportedKobo > 0 && (
              <div className="flex justify-between gap-2 font-semibold">
                <dt>{t('folio.notVerified', { amount: formatNaira(summary.reportedKobo) })}</dt>
              </div>
            )}
            {summary.rejectedKobo > 0 && (
              <div className="flex justify-between gap-2">
                <dt>{t('folio.rejectedTotal', { amount: formatNaira(summary.rejectedKobo) })}</dt>
              </div>
            )}
            <div data-testid="folio-balance" className="mt-1 flex justify-between gap-2 border-t border-gray-300 pt-2 text-xl font-semibold">
              <dt>{balance < 0 ? t('folio.credit') : t('folio.balance')}</dt>
              <dd>{formatNaira(Math.abs(balance))}</dd>
            </div>
          </dl>
        </>
      )}

      {sheet?.type === 'charge' && (
        <ChargeSheet ctx={ctx} booking={booking} onSaved={saved(t('stay.what.charge'))} onClose={close} returnFocus={returnFocus} />
      )}
      {sheet?.type === 'discount' && (
        <DiscountSheet
          ctx={ctx}
          booking={booking}
          settings={settings}
          onSaved={saved(t('stay.what.discount'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
      {sheet?.type === 'payment' && (
        <PaymentForm
          ctx={ctx}
          booking={booking}
          balanceKobo={balance}
          settings={settings}
          onSaved={saved(t('stay.what.payment'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
      {sheet?.type === 'verify' && sheetEntry && (
        <VerifySheet
          ctx={ctx}
          booking={booking}
          payment={sheetEntry}
          result={sheet.result}
          onSaved={saved(t(sheet.result === 'verified' ? 'stay.what.verified' : 'stay.what.rejected'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
      {sheet?.type === 'reverse' && sheetEntry && (
        <ReverseSheet
          ctx={ctx}
          entry={raw(sheetEntry)}
          entries={entries}
          description={describe(sheetEntry, accounts)}
          onSaved={saved(t('stay.what.reversed'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
