import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { checklistCol, paperChecksCol, staffCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

let seq = 0

function useCollection(hotelId, label, makeRef, pick) {
  const [value, setValue] = useState({ items: [], loading: true })

  useEffect(() => {
    if (!hotelId) {
      setValue({ items: [], loading: false })
      return undefined
    }
    seq += 1
    const listenerId = `${label}:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      makeRef(hotelId),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        })
        setValue({ items: snap.docs.map((d) => pick(d)), loading: false })
      },
      (err) => {
        reportListenerError(listenerId, err?.code)
        setValue((v) => ({ ...v, loading: false }))
      },
    )
    return () => {
      unsub()
      dropListener(listenerId)
    }
    // makeRef and pick are module-level functions, stable for the life of the hook
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotelId])

  return value
}

const withId = (d) => ({ id: d.id, ...d.data() })
const staffFlag = (d) => ({ id: d.id, active: d.data().active !== false })

/**
 * Live pilot-readiness state: the owner's manual ticks ({ [key]: boolean }), the saved paper
 * checks ({ [day]: doc }) and how many staff are set up (a count, never names).
 */
export function useChecklist(hotelId) {
  const list = useCollection(hotelId, 'checklist', checklistCol, withId)
  const papers = useCollection(hotelId, 'paperChecks', paperChecksCol, withId)
  const staff = useCollection(hotelId, 'checklistStaff', staffCol, staffFlag)
  return {
    manual: Object.fromEntries(list.items.map((i) => [i.id, Boolean(i.done)])),
    paperChecks: Object.fromEntries(papers.items.map((p) => [p.id, p])),
    staffCount: staff.items.filter((s) => s.active).length,
    loading: list.loading || papers.loading || staff.loading,
  }
}

/** Live paper checks only ({ [day]: doc }), for the pilot page. */
export function usePaperChecks(hotelId) {
  const papers = useCollection(hotelId, 'pilotPaperChecks', paperChecksCol, withId)
  return { paperChecks: Object.fromEntries(papers.items.map((p) => [p.id, p])), loading: papers.loading }
}
