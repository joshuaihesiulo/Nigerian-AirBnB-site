import { COPY } from './hostCopy.js'
import ListSection from './ListSection.jsx'

export default function OfflineHonest() {
  return <ListSection copy={COPY.offline} tone="gray" mark="•" />
}
