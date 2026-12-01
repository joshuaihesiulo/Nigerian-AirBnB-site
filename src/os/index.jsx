import { Navigate, Route, Routes } from 'react-router-dom'
import { OsShell } from './ui/OsShell'
import { RoomBoard } from './ui/RoomBoard'
import { SetupRooms } from './ui/SetupRooms'
import { TodayLists } from './ui/stay/TodayLists'
import { ReservationForm } from './ui/stay/ReservationForm'
import { StayPagePlaceholder } from './ui/stay/StayPagePlaceholder'

// Offline cold start: the service worker is registered the first time the OS opens.
if (import.meta.env.PROD) import('./pwa.js').catch(() => {})

/**
 * Route element for `/host/os/*` (mounted by App.jsx in Task 8, lazy-loaded):
 *   <Route path="/host/os/*" element={<OsApp />} />
 * Children: `board` (default), `today`, `reserve`, `stay/:bookingId` and `setup`.
 */
export default function OsApp() {
  return (
    <Routes>
      <Route element={<OsShell />}>
        <Route index element={<Navigate to="board" replace />} />
        <Route path="board" element={<RoomBoard />} />
        <Route path="today" element={<TodayLists />} />
        <Route path="reserve" element={<ReservationForm />} />
        {/* Placeholder until Plan 2 Task 8 adds the real stay page. */}
        <Route path="stay/:bookingId" element={<StayPagePlaceholder />} />
        <Route path="setup" element={<SetupRooms />} />
        <Route path="*" element={<Navigate to="board" replace />} />
      </Route>
    </Routes>
  )
}
