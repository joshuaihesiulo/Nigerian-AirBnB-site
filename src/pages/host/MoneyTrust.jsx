import { COPY } from './hostCopy.js'
import ListSection from './ListSection.jsx'

export default function MoneyTrust() {
  return <ListSection copy={COPY.money} tone="white" mark="✓" />
}
