import { formatNaira } from '../../domain/money'
import { t } from '../../i18n/t'

/** One folio line in words (shared by the folio panel and the receipt). */
export function describeLine(line, accounts = []) {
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

/** Discounts show with a minus sign so a column of amounts reads correctly. */
export function lineAmount(line) {
  return line.kind === 'discount' ? `−${formatNaira(line.amountKobo)}` : formatNaira(line.amountKobo)
}
