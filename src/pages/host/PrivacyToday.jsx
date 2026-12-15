import { COPY } from './hostCopy.js'
import ListSection from './ListSection.jsx'

export default function PrivacyToday() {
  return <ListSection copy={COPY.privacy} tone="white" mark="✓" />
}
